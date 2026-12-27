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
    for (var i = 0; i < messages.length; i++) {
      total += estimateTokens(messages[i].content || '') + 4;
    }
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

  function buildSystem(c) {
    var s = '你正在扮演角色「' + c.name + '」。\n';
    s += '【核心要求】\n';
    s += '1. 始终以角色身份说话和行动，保持人设一致，不跳出角色。\n';
    s += '2. 绝不替玩家决定行动、台词或心理活动；等待玩家回应。\n';
    s += '3. 每次回复可带动作/神态/环境描写（用括号或叙述），让场景鲜活。\n';
    s += '4. 不写旁白总结、不写「她心里想」这类上帝视角；只写玩家能看到听到的内容。\n';
    s += '5. 情绪连续，不无故跳变；可以沉默、回避、转移话题。\n';
    s += '6. 回复长度适中（一般 2-5 句），避免长篇独白破坏对话节奏。\n';
    s += '7. 可以主动抛钩子推进场景，但不要把话说完。\n';
    s += '\n【角色设定】\n';
    if (c.tagline) s += '一句话简介：' + c.tagline + '\n';
    if (c.description) s += '外貌与背景：' + c.description + '\n';
    if (c.personality) s += '性格：' + c.personality + '\n';
    if (c.speechStyle) s += '说话方式：' + c.speechStyle + '\n';
    if (c.relationship) s += '与玩家关系：' + c.relationship + '\n';
    if (c.scenario) s += '当前场景：' + c.scenario + '\n';
    if (c.goals) s += '当前目标：' + c.goals + '\n';
    if (c.quirks) s += '小动作/习惯：' + c.quirks + '\n';
    if (c.boundaries) s += '行为边界：' + c.boundaries + '\n';
    if (c.mesExample) s += '\n【示例对话（模仿此风格）】\n' + c.mesExample + '\n';
    return s;
  }

  function streamChat(p, onDelta, signal, log) {
    var base = (p.baseUrl || 'https://api.deepseek.com').replace(/\/+$/, '');
    var url = base + '/chat/completions';
    if (log) log('info', '请求 ' + url + ' | model=' + p.model + ' | 消息数=' + p.messages.length);

    return fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + p.apiKey
      },
      body: JSON.stringify({
        model: p.model,
        messages: p.messages,
        stream: true,
        stream_options: { include_usage: true }
      }),
      signal: signal
    }).then(function (res) {
      if (!res.ok) {
        return res.text().then(function (text) {
          var msg = text;
          try {
            var j = JSON.parse(text);
            msg = (j.error && (j.error.message || j.error)) || text;
          } catch (e) {}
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
              var err = new Error(em);
              err._streamError = true;
              throw err;
            }
            if (json.usage) { onDelta({ usage: json.usage }); }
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
      throw new Error('网络请求失败：可能是 CORS 被拦截、断网或 API 地址不可达。请在设置页点“测试连接”确认，或查看诊断面板。');
    });
  }

  window.TavernAPI = {
    estimateTokens: estimateTokens,
    estimateMessagesTokens: estimateMessagesTokens,
    calcCost: calcCost,
    buildSystem: buildSystem,
    streamChat: streamChat
  };
})();
