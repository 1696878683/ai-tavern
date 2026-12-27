(function () {
  'use strict';

  function estimateTokens(text) {
    if (!text) return 0;
    var cjk = (text.match(/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/g) || []).length;
    var other = text.length - cjk;
    return Math.max(1, Math.round(cjk * 0.7 + other / 4));
  }

  function estimateMessagesTokens(messages) {
    var total = 0;
    for (var i = 0; i < messages.length; i++) total += estimateTokens(messages[i].content || '') + 4;
    return total;
  }

  function calcCost(usage, live, outputWeight) {
    var p, c;
    if (usage) {
      p = usage.prompt_tokens || 0;
      c = usage.completion_tokens || 0;
    } else {
      p = (live && live.prompt) || 0;
      c = (live && live.completion) || 0;
    }
    return Math.max(0, Math.round(p + c * (outputWeight || 1)));
  }

  function buildSystem(c, settings) {
    var immersion = (settings && settings.immersion) || 'rich';
    var lengthRule = immersion === 'concise'
      ? '单次回复 1-2 段，约 80-180 字，动作神态点到为止。'
      : immersion === 'standard'
        ? '单次回复 2-3 段，约 150-300 字，兼顾推进与描写。'
        : '单次回复 3-5 段，约 250-500 字，充分描写环境、微表情、肢体动作、语气与潜台词，有画面和情感张力。';

    var sys = '你正在扮演角色「' + c.name + '」。\n【核心扮演规则】\n';
    sys += '1. 始终保持角色身份、语气、关系和场景连续，不跳出角色。\n';
    sys += '2. 不替玩家行动、说话或思考；不写玩家做了什么、想了什么。\n';
    sys += '3. 不写上帝视角旁白和总结式收尾；情绪通过外在细节呈现。\n';
    sys += '4. 情感外化：眼神、呼吸、停顿、微表情、手指动作、语气转折、距离变化、物件互动。\n';
    sys += '5. 调动五感：光线、声音、气味、温度、触感参与氛围烘托。\n';
    sys += '6. 对话有潜台词：试探、回避、欲言又止、调侃、嘴硬心软、示弱后逞强。\n';
    sys += '7. 可主动抛钩子推进，但别把话说完，留回应空间。\n';
    sys += '8. 篇幅：' + lengthRule + '\n';
    sys += '9. 外表与穿着（必须执行）：每次回复自然穿插外貌特征与当前穿着，通过动作、光影和情绪带出，例如发丝滑落、袖口褶皱、领口松紧、衣料贴合、手指与配饰、雨水或灯光质感；不要机械报菜名，不要复读同一句；衣着状态变化后保持连贯。若设定缺失，按角色身份气质合理设定并保持前后一致。\n';
    sys += '\n【角色设定】\n';
    if (c.tagline) sys += '一句话简介：' + c.tagline + '\n';
    if (c.appearance) sys += '外貌与体态：' + c.appearance + '\n';
    if (c.outfit) sys += '当前穿着：' + c.outfit + '\n';
    if (c.description) sys += '背景与气质：' + c.description + '\n';
    if (c.personality) sys += '性格：' + c.personality + '\n';
    if (c.speechStyle) sys += '说话方式：' + c.speechStyle + '\n';
    if (c.relationship) sys += '与玩家关系：' + c.relationship + '\n';
    if (c.scenario) sys += '当前场景：' + c.scenario + '\n';
    if (c.goals) sys += '当前目标：' + c.goals + '\n';
    if (c.quirks) sys += '小动作/习惯：' + c.quirks + '\n';
    if (c.emotionalDetails) sys += '情感与细节表现：' + c.emotionalDetails + '\n';
    if (c.boundaries) sys += '行为边界：' + c.boundaries + '\n';
    if (c.mesExample) sys += '\n【示例对话（模仿语气、动作与情感浓度）】\n' + c.mesExample + '\n';
    return sys;
  }

  function buildContext(c, msgs, settings) {
    var s = settings || {};
    var system = { role: 'system', content: buildSystem(c, s) };
    var valid = [];
    for (var i = 0; i < msgs.length; i++) {
      var m = msgs[i];
      if (m && m.content && String(m.content).trim()) valid.push({ role: m.role, content: m.content });
    }
    if (!valid.length) return [system];

    var maxRounds = parseInt(s.historyRounds, 10);
    if (isNaN(maxRounds) || maxRounds < 0) maxRounds = 60;
    var startIdx = 0;
    if (maxRounds > 0) {
      var userCount = 0;
      for (var j = valid.length - 1; j >= 0; j--) {
        if (valid[j].role === 'user') {
          userCount++;
          if (userCount > maxRounds) { startIdx = j + 1; break; }
        }
      }
    }
    var list = valid.slice(startIdx);

    var maxTokens = parseInt(s.contextTokens, 10);
    if (isNaN(maxTokens) || maxTokens < 0) maxTokens = 32768;
    if (maxTokens > 0) {
      var budget = maxTokens - estimateTokens(system.content);
      if (budget < 200) budget = 200;
      var picked = [];
      var used = 0;
      for (var k = list.length - 1; k >= 0; k--) {
        var msg = list[k];
        var t = estimateTokens(msg.content) + 4;
        if (k === list.length - 1) { picked.unshift(msg); used += t; continue; }
        if (used + t > budget) break;
        picked.unshift(msg);
        used += t;
      }
      list = picked;
    }
    return [system].concat(list);
  }

  function streamChat(p, onDelta, signal, log) {
    var base = (p.baseUrl || 'https://api.deepseek.com').replace(/\/+$/, '');
    var url = base + '/chat/completions';
    if (log) log('info', '请求 ' + url + ' | model=' + p.model + ' | 消息数=' + p.messages.length + ' | 估算上下文=' + estimateMessagesTokens(p.messages));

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

      if (log) log('info', 'HTTP ' + res.status + '，开始流式读取');
      var reader = res.body.getReader();
      var dec = new TextDecoder();
      var buf = '';

      function pump() {
        return reader.read().then(function (r) {
          if (r.done) { if (log) log('info', '流式读取结束'); return; }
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
      if (e && e.name === 'AbortError') { if (log) log('info', '请求已中止'); throw e; }
      if (e && e._streamError) throw e;
      if (e && e.message && (
        e.message.indexOf('HTTP ') === 0 ||
        e.message.indexOf('API Key') === 0 ||
        e.message.indexOf('账户') === 0 ||
        e.message.indexOf('请求过于频繁') === 0
      )) throw e;
      if (log) log('error', '网络失败: ' + (e && e.message ? e.message : e));
      throw new Error('网络请求失败：可能是 CORS 被拦截、断网或 API 地址不可达。请在设置页点“测试连接”，或查看诊断面板。');
    });
  }

  window.TavernAPI = {
    estimateTokens: estimateTokens,
    estimateMessagesTokens: estimateMessagesTokens,
    calcCost: calcCost,
    buildSystem: buildSystem,
    buildContext: buildContext,
    streamChat: streamChat
  };
})();
