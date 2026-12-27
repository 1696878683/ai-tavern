(function () {
  'use strict';

  function estimateTokens(text) {
    if (!text) return 0;
    var cjk = (text.match(/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/g) || []).length;
    return Math.max(1, Math.round(cjk * 0.7 + (text.length - cjk) / 4));
  }
  function estimateMessagesTokens(msgs) {
    var t = 0;
    for (var i = 0; i < msgs.length; i++) t += estimateTokens(msgs[i].content || '') + 4;
    return t;
  }
  function calcCost(usage, live, outputWeight) {
    var p, c;
    if (usage) { p = usage.prompt_tokens || 0; c = usage.completion_tokens || 0; }
    else { p = (live && live.prompt) || 0; c = (live && live.completion) || 0; }
    return Math.max(0, Math.round(p + c * (outputWeight || 1)));
  }

  function buildSystem(c, settings) {
    var immersion = (settings && settings.immersion) || 'rich';
    var len = immersion === 'concise' ? '1-2 段，约 80-180 字' :
      immersion === 'standard' ? '2-3 段，约 150-300 字' :
      '3-5 段，约 250-500 字，充分描写环境、微表情、肢体动作、语气与潜台词';
    var s = '你正在扮演角色「' + c.name + '」。\n【核心规则】\n';
    s += '1. 保持角色身份、语气、关系和场景连续，不跳出角色。\n';
    s += '2. 不替玩家行动、说话或思考。\n';
    s += '3. 不写上帝视角旁白和总结式收尾；情绪通过外在细节呈现。\n';
    s += '4. 情感外化：眼神、呼吸、停顿、微表情、手指动作、语气转折、距离变化、物件互动。\n';
    s += '5. 调动五感：光线、声音、气味、温度、触感。\n';
    s += '6. 对话有潜台词：试探、回避、欲言又止、调侃、嘴硬心软、示弱后逞强。\n';
    s += '7. 可主动抛钩子推进，但留回应空间。\n';
    s += '8. 篇幅：' + len + '。\n';
    s += '9. 外表与穿着：每次回复自然穿插外貌特征与当前穿着，通过动作、光影和情绪带出（发丝、袖口、领口、衣料、配饰等），不报菜名、不复读；衣着状态变化后保持连贯；若设定缺失则按身份气质合理设定并保持一致。\n';
    s += '\n【角色设定】\n';
    if (c.tagline) s += '简介：' + c.tagline + '\n';
    if (c.appearance) s += '外貌体态：' + c.appearance + '\n';
    if (c.outfit) s += '当前穿着：' + c.outfit + '\n';
    if (c.description) s += '背景气质：' + c.description + '\n';
    if (c.personality) s += '性格：' + c.personality + '\n';
    if (c.speechStyle) s += '说话方式：' + c.speechStyle + '\n';
    if (c.relationship) s += '与玩家关系：' + c.relationship + '\n';
    if (c.scenario) s += '场景：' + c.scenario + '\n';
    if (c.goals) s += '目标：' + c.goals + '\n';
    if (c.quirks) s += '小动作：' + c.quirks + '\n';
    if (c.emotionalDetails) s += '情感细节：' + c.emotionalDetails + '\n';
    if (c.boundaries) s += '边界：' + c.boundaries + '\n';
    if (c.mesExample) s += '\n【示例对话】\n' + c.mesExample + '\n';
    return s;
  }

  function buildContext(c, msgs, settings) {
    var s = settings || {};
    var system = { role: 'system', content: buildSystem(c, s) };
    var valid = [];
    for (var i = 0; i < msgs.length; i++) {
      if (msgs[i] && msgs[i].content && String(msgs[i].content).trim()) {
        valid.push({ role: msgs[i].role, content: msgs[i].content });
      }
    }
    if (!valid.length) return [system];

    var rounds = parseInt(s.historyRounds, 10);
    if (isNaN(rounds) || rounds < 0) rounds = 60;
    var start = 0;
    if (rounds > 0) {
      var uc = 0;
      for (var j = valid.length - 1; j >= 0; j--) {
        if (valid[j].role === 'user') {
          uc++;
          if (uc > rounds) { start = j + 1; break; }
        }
      }
    }
    var list = valid.slice(start);
    var maxT = parseInt(s.contextTokens, 10);
    if (isNaN(maxT) || maxT < 0) maxT = 32768;
    if (maxT > 0) {
      var budget = Math.max(200, maxT - estimateTokens(system.content));
      var picked = [], used = 0;
      for (var k = list.length - 1; k >= 0; k--) {
        var t = estimateTokens(list[k].content) + 4;
        if (k === list.length - 1) { picked.unshift(list[k]); used += t; continue; }
        if (used + t > budget) break;
        picked.unshift(list[k]); used += t;
      }
      list = picked;
    }
    return [system].concat(list);
  }

  function streamChat(p, onDelta, signal, log) {
    var url = (p.baseUrl || 'https://api.deepseek.com').replace(/\/+$/, '') + '/chat/completions';
    if (log) log('info', '请求 ' + url + ' | ' + p.model + ' | 消息数 ' + p.messages.length);
    var body = { model: p.model, messages: p.messages, stream: true, stream_options: { include_usage: true } };
    if (p.maxTokens) body.max_tokens = p.maxTokens;
    if (p.temperature != null && String(p.model).indexOf('reasoner') === -1) body.temperature = p.temperature;

    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + p.apiKey },
      body: JSON.stringify(body),
      signal: signal
    }).then(function (res) {
      if (!res.ok) {
        return res.text().then(function (text) {
          var msg = text;
          try { var j = JSON.parse(text); msg = (j.error && (j.error.message || j.error)) || text; } catch (e) {}
          if (res.status === 401) msg = 'API Key 无效（401）：' + msg;
          else if (res.status === 402) msg = '账户余额不足（402）：' + msg;
          else if (res.status === 429) msg = '请求过于频繁（429）：' + msg;
          else msg = 'HTTP ' + res.status + '：' + msg;
          if (log) log('error', msg);
          throw new Error(msg);
        });
      }
      var reader = res.body.getReader(), dec = new TextDecoder(), buf = '';
      function pump() {
        return reader.read().then(function (r) {
          if (r.done) return;
          buf += dec.decode(r.value, { stream: true });
          var idx;
          while ((idx = buf.indexOf('\n')) !== -1) {
            var line = buf.slice(0, idx).trim();
            buf = buf.slice(idx + 1);
            if (!line || line.indexOf('data:') !== 0) continue;
            var data = line.slice(5).trim();
            if (!data) continue;
            if (data === '[DONE]') return;
            var json;
            try { json = JSON.parse(data); } catch (e) { continue; }
            if (json.error) {
              var em = json.error.message || JSON.stringify(json.error);
              if (log) log('error', '流内错误: ' + em);
              var err = new Error(em); err._streamError = true; throw err;
            }
            if (json.usage) onDelta({ usage: json.usage });
            var ch = json.choices && json.choices[0];
            if (!ch) continue;
            var d = ch.delta || {};
            if (d.reasoning_content) onDelta({ reasoning: d.reasoning_content });
            if (d.content) onDelta({ content: d.content });
          }
          return pump();
        });
      }
      return pump();
    }).catch(function (e) {
      if (e && e.name === 'AbortError') throw e;
      if (e && e._streamError) throw e;
      if (e && e.message && (e.message.indexOf('HTTP ') === 0 || e.message.indexOf('API Key') === 0 || e.message.indexOf('账户') === 0 || e.message.indexOf('请求过于频繁') === 0)) throw e;
      if (log) log('error', '网络失败: ' + (e && e.message ? e.message : e));
      throw new Error('网络请求失败：可能是 CORS、断网或地址错误。请在设置里点测试连接。');
    });
  }

  function generateSuggestions(p, signal, log) {
    var url = (p.baseUrl || 'https://api.deepseek.com').replace(/\/+$/, '') + '/chat/completions';
    var sys = '你是一个互动小说辅助助手。根据角色设定和最近对话，站在玩家第一人称视角，生成 4 条接下来可以发送的回复或行动建议。要求：每条简短自然（8-30字），风格各异（如试探、安抚、强势、回避、推进剧情），贴合当前气氛。只输出 JSON 数组，例如 ["...","..."], 不要输出其他内容。';
    var msgs = [{ role: 'system', content: sys }];
    if (p.char) {
      msgs.push({ role: 'system', content: '当前角色：' + p.char.name + '\n' + (p.char.tagline || '') + '\n' + (p.char.scenario || '') + '\n' + (p.char.relationship || '') });
    }
    (p.recent || []).forEach(function (m) { msgs.push({ role: m.role, content: m.content }); });
    msgs.push({ role: 'user', content: '请给出 4 条玩家下一步的回复建议，只输出 JSON 数组。' });

    if (log) log('info', '生成建议 ' + url + ' | ' + p.model);
    var body = { model: p.model, messages: msgs, stream: false, max_tokens: 300 };
    if (p.temperature != null && String(p.model).indexOf('reasoner') === -1) body.temperature = Math.min(1.2, p.temperature);

    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + p.apiKey },
      body: JSON.stringify(body),
      signal: signal
    }).then(function (res) {
      return res.text().then(function (text) {
        if (!res.ok) {
          var msg = text;
          try { var j = JSON.parse(text); msg = (j.error && (j.error.message || j.error)) || text; } catch (e) {}
          if (res.status === 401) msg = 'API Key 无效（401）：' + msg;
          else if (res.status === 402) msg = '账户余额不足（402）：' + msg;
          else if (res.status === 429) msg = '请求过于频繁（429）：' + msg;
          if (log) log('error', msg);
          throw new Error(msg);
        }
        var json;
        try { json = JSON.parse(text); } catch (e) { throw new Error('返回内容无法解析'); }
        var content = json.choices && json.choices[0] && json.choices[0].message ? (json.choices[0].message.content || '') : '';
        return { content: content, usage: json.usage || null };
      });
    }).catch(function (e) {
      if (e && e.name === 'AbortError') throw e;
      if (log) log('error', '建议生成失败: ' + (e && e.message ? e.message : e));
      throw e;
    });
  }

  window.TavernAPI = {
    estimateTokens: estimateTokens,
    estimateMessagesTokens: estimateMessagesTokens,
    calcCost: calcCost,
    buildSystem: buildSystem,
    buildContext: buildContext,
    streamChat: streamChat,
    generateSuggestions: generateSuggestions
  };
})();
