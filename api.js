(function () {
  'use strict';

  const estimateTokens = t => {
    if (!t) return 0;
    const cjk = (t.match(/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/g) || []).length;
    return Math.max(1, Math.round(cjk * 0.7 + (t.length - cjk) / 4));
  };
  const estimateMessagesTokens = ms => ms.reduce((n, m) => n + estimateTokens(m.content || '') + 4, 0);
  const calcCost = (usage, live, w) => {
    let p, c;
    if (usage) { p = usage.prompt_tokens || 0; c = usage.completion_tokens || 0; }
    else { p = (live && live.prompt) || 0; c = (live && live.completion) || 0; }
    return Math.max(0, Math.round(p + c * (w || 1)));
  };

  const DEFAULT_POST_NOTE = '[System Note: 现在请继续扮演 {{char}}。紧密承接 {{user}} 的上一句话和当前场景，自然推进剧情。绝对不要代替 {{user}} 说话或行动（禁止抢话），保持 {{char}} 的性格一致性，回复字数保持在 300-600 字左右。]';

  function renderNote(tpl, charName, userName) {
    return String(tpl || DEFAULT_POST_NOTE)
      .replace(/\{\{char\}\}/g, charName || '角色')
      .replace(/\{\{user\}\}/g, userName || '玩家');
  }

  function buildSystem(c, settings) {
    const imm = (settings && settings.immersion) || 'rich';
    const len = imm === 'concise' ? '1-2 段，约 80-180 字，节奏紧凑' :
      imm === 'standard' ? '2-3 段，约 200-350 字' :
      '3-5 段，约 300-600 字，细节密度高，但允许自然短句和留白，禁止为凑字数写废话';

    let s = `你正在扮演角色「${c.name}」。\n`;
    s += `【最高优先级：去AI化与口语规则】\n`;
    s += `1. 严禁使用：仿佛、似乎、不禁、一丝、一抹、勾起弧度、眼中闪过、空气凝固、时间静止、缓缓、深邃、意味不明、低笑一声、不由自主、微微。\n`;
    s += `2. 禁止作文三段式；禁止结尾总结、感慨、说教。\n`;
    s += `3. 台词像真人：允许停顿、省略、半截话、短句、语气词（嗯、啧、行吧、算了、少来）。\n`;
    s += `4. 情绪不直说，用具体小动作外化：手指停住、声音放轻、视线移开、杯子推远、袖口蹭到台面、呼吸乱了一拍。\n`;
    s += `5. 写具体物件与感官（水渍、雨声、灯影、衣料褶皱、钥匙轻响），少堆抽象形容词。\n`;
    s += `6. 绝不替玩家行动、说话或思考。\n`;
    s += `7. 不写上帝视角旁白；可试探、回避、嘴硬心软、示弱后逞强，留回应空间。\n`;
    s += `8. 推理模型：思考只在内部，正文完全保持角色口吻，禁止分析腔或跳出角色。\n`;
    s += `9. 每次回复自然穿插外貌与当前穿着，随动作和光影带出，不报菜名、不复读；状态变化后保持连贯。\n`;
    s += `10. 篇幅：${len}。\n`;
    s += `\n【角色设定】\n`;
    if (c.tagline) s += `简介：${c.tagline}\n`;
    if (c.appearance) s += `外貌体态：${c.appearance}\n`;
    if (c.outfit) s += `当前穿着：${c.outfit}\n`;
    if (c.description) s += `背景气质：${c.description}\n`;
    if (c.personality) s += `性格：${c.personality}\n`;
    if (c.speechStyle) s += `说话方式：${c.speechStyle}\n`;
    if (c.relationship) s += `与玩家关系：${c.relationship}\n`;
    if (c.scenario) s += `场景：${c.scenario}\n`;
    if (c.goals) s += `目标：${c.goals}\n`;
    if (c.quirks) s += `小动作：${c.quirks}\n`;
    if (c.emotionalDetails) s += `情感细节：${c.emotionalDetails}\n`;
    if (c.boundaries) s += `边界：${c.boundaries}\n`;

    const fallbackAnchor = [c.scenario, c.outfit ? '穿着：' + c.outfit : ''].filter(Boolean).join('；');
    const anchor = c.stateAnchor && String(c.stateAnchor).trim() ? c.stateAnchor : fallbackAnchor;
    if (anchor) s += `【当前状态锚点（必须延续）】\n${anchor}\n`;

    if (c.styleSample && String(c.styleSample).trim()) {
      s += `\n【文风与镜头感范例（模仿节奏与细节密度，不照抄）】\n${c.styleSample}\n`;
    } else {
      s += `\n【文风兜底】按上述去AI化规则：动作具体、光影真实、对话口语化、情绪外化。\n`;
    }
    if (c.mesExample && String(c.mesExample).trim()) s += `\n【对话示例】\n${c.mesExample}\n`;
    return s;
  }

  function buildContext(c, msgs, settings, playerName) {
    const s = settings || {};
    const system = { role: 'system', content: buildSystem(c, s) };
    const valid = msgs.filter(m => m && m.content && String(m.content).trim()).map(m => ({ role: m.role, content: m.content }));
    if (!valid.length) return [system];

    let rounds = parseInt(s.historyRounds, 10);
    if (isNaN(rounds) || rounds < 0) rounds = 60;
    let start = 0;
    if (rounds > 0) {
      let uc = 0;
      for (let j = valid.length - 1; j >= 0; j--) {
        if (valid[j].role === 'user') {
          uc++;
          if (uc > rounds) { start = j + 1; break; }
        }
      }
    }
    let list = valid.slice(start);

    const postNote = { role: 'system', content: renderNote(s.postHistoryInstruction || DEFAULT_POST_NOTE, c.name, playerName) };
    const noteTokens = estimateTokens(postNote.content) + 4;

    let maxT = parseInt(s.contextTokens, 10);
    if (isNaN(maxT) || maxT < 0) maxT = 32768;
    if (maxT > 0) {
      const budget = Math.max(200, maxT - estimateTokens(system.content) - noteTokens);
      const picked = [];
      let used = 0;
      for (let k = list.length - 1; k >= 0; k--) {
        const t = estimateTokens(list[k].content) + 4;
        if (k === list.length - 1) { picked.unshift(list[k]); used += t; continue; }
        if (used + t > budget) break;
        picked.unshift(list[k]); used += t;
      }
      list = picked;
    }
    return [system].concat(list, [postNote]);
  }

  function handleErr(res, text, log) {
    let msg = text;
    try { const j = JSON.parse(text); msg = (j.error && (j.error.message || j.error)) || text; } catch (e) {}
    if (res.status === 401) msg = 'API Key 无效（401）：' + msg;
    else if (res.status === 402) msg = '账户余额不足（402）：' + msg;
    else if (res.status === 429) msg = '请求过于频繁（429）：' + msg;
    else msg = `HTTP ${res.status}：${msg}`;
    if (log) log('error', msg);
    return new Error(msg);
  }

  function streamChat(p, onDelta, signal, log) {
    const url = (p.baseUrl || 'https://api.deepseek.com').replace(/\/+$/, '') + '/chat/completions';
    let effMax = p.maxTokens || 2000;
    if (String(p.model).includes('reasoner') && effMax < 4096) effMax = 4096;
    if (log) log('info', `请求 ${url} | ${p.model} | 消息 ${p.messages.length} | max_tokens=${effMax} | temp=${p.temperature}`);
    const body = {
      model: p.model, messages: p.messages, stream: true,
      stream_options: { include_usage: true }, max_tokens: effMax
    };
    if (!String(p.model).includes('reasoner')) {
      if (p.temperature != null) body.temperature = p.temperature;
      if (p.frequencyPenalty != null) body.frequency_penalty = p.frequencyPenalty;
      if (p.presencePenalty != null) body.presence_penalty = p.presencePenalty;
    }
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + p.apiKey },
      body: JSON.stringify(body),
      signal
    }).then(res => {
      if (!res.ok) return res.text().then(t => { throw handleErr(res, t, log); });
      const reader = res.body.getReader(), dec = new TextDecoder();
      let buf = '';
      const pump = () => reader.read().then(r => {
        if (r.done) return;
        buf += dec.decode(r.value, { stream: true });
        let idx;
        while ((idx = buf.indexOf('\n')) !== -1) {
          const line = buf.slice(0, idx).trim(); buf = buf.slice(idx + 1);
          if (!line.startsWith('data:')) continue;
          const data = line.slice(5).trim();
          if (!data || data === '[DONE]') { if (data === '[DONE]') return; continue; }
          let json; try { json = JSON.parse(data); } catch (e) { continue; }
          if (json.error) {
            const em = json.error.message || JSON.stringify(json.error);
            if (log) log('error', '流内错误: ' + em);
            const err = new Error(em); err._streamError = true; throw err;
          }
          if (json.usage) onDelta({ usage: json.usage });
          const ch = json.choices && json.choices[0];
          if (!ch) continue;
          const d = ch.delta || {};
          if (d.reasoning_content) onDelta({ reasoning: d.reasoning_content });
          if (d.content) onDelta({ content: d.content });
        }
        return pump();
      });
      return pump();
    }).catch(e => {
      if (e && (e.name === 'AbortError' || e._streamError)) throw e;
      if (e && e.message && /^(HTTP |API Key|账户余额|请求过于频繁)/.test(e.message)) throw e;
      if (log) log('error', '网络失败: ' + (e && e.message ? e.message : e));
      throw new Error('网络请求失败：可能是 CORS、断网或地址错误。请在设置里点测试连接。');
    });
  }

  function generateSuggestions(p, signal, log) {
    const url = (p.baseUrl || 'https://api.deepseek.com').replace(/\/+$/, '') + '/chat/completions';
    const sys = '你是互动小说玩家代笔。站在玩家第一人称视角，生成4条可直接发送的短回复或括号动作。每条4-22字，口语化、有人味；风格分别偏向：直球试探、退让安抚、嘴硬调侃、推进反问。禁止书面连接词和解释。只输出JSON数组。';
    const msgs = [{ role: 'system', content: sys }];
    if (p.char) msgs.push({ role: 'system', content: `角色：${p.char.name}\n${p.char.tagline || ''}\n${p.char.scenario || ''}\n${p.char.relationship || ''}\n${p.char.stateAnchor || ''}` });
    (p.recent || []).forEach(m => msgs.push({ role: m.role, content: m.content }));
    msgs.push({ role: 'user', content: '给出4条玩家下一步的短回复/动作，只输出JSON数组。' });
    const body = { model: p.model, messages: msgs, stream: false, max_tokens: 260 };
    if (!String(p.model).includes('reasoner') && p.temperature != null) body.temperature = Math.min(1.25, p.temperature);
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + p.apiKey },
      body: JSON.stringify(body), signal
    }).then(res => res.text().then(text => {
      if (!res.ok) throw handleErr(res, text, log);
      let json; try { json = JSON.parse(text); } catch (e) { throw new Error('返回无法解析'); }
      const content = json.choices && json.choices[0] && json.choices[0].message ? (json.choices[0].message.content || '') : '';
      return { content, usage: json.usage || null };
    })).catch(e => {
      if (e && e.name === 'AbortError') throw e;
      if (log) log('error', '建议失败: ' + (e && e.message ? e.message : e));
      throw e;
    });
  }

  // 场景事实图生成：返回结构化 JSON
  function generateFactCard(p, signal, log) {
    const url = (p.baseUrl || 'https://api.deepseek.com').replace(/\/+$/, '') + '/chat/completions';
    const sys = '你是互动小说场景状态记录器。根据角色设定与最近对话，提取当前场景事实并只输出一个JSON对象，不要markdown代码块、不要解释。字段：{"time":"时间","location":"地点","weather":"天气/氛围","outfit":"角色当前穿着状态（含衣物褶皱/湿润/领口等变化）","mood":"角色当前情绪与状态","relation":"与玩家当前关系/距离","props":"关键道具或环境细节","summary":"一句话场景摘要","icon":"一个贴合场景的emoji"}。每个字段简短具体（10-25字）。';
    const msgs = [{ role: 'system', content: sys }];
    if (p.char) {
      msgs.push({
        role: 'system',
        content: `角色：${p.char.name}\n外貌：${p.char.appearance || ''}\n初始穿着：${p.char.outfit || ''}\n初始场景：${p.char.scenario || ''}\n关系：${p.char.relationship || ''}\n旧锚点：${p.char.stateAnchor || '无'}\n旧事实卡：${p.char.sceneCard ? JSON.stringify(p.char.sceneCard) : '无'}`
      });
    }
    (p.recent || []).slice(-12).forEach(m => msgs.push({ role: m.role, content: m.content }));
    msgs.push({ role: 'user', content: '请输出当前场景事实JSON对象。' });
    if (log) log('info', '生成场景事实图 ' + url);
    const body = { model: p.model, messages: msgs, stream: false, max_tokens: 320 };
    if (!String(p.model).includes('reasoner')) body.temperature = 0.5;
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + p.apiKey },
      body: JSON.stringify(body), signal
    }).then(res => res.text().then(text => {
      if (!res.ok) throw handleErr(res, text, log);
      let json; try { json = JSON.parse(text); } catch (e) { return { card: null, usage: null }; }
      const content = json.choices && json.choices[0] && json.choices[0].message ? (json.choices[0].message.content || '') : '';
      let card = parseCardJson(content);
      return { card, content, usage: json.usage || null };
    })).catch(e => {
      if (e && e.name === 'AbortError') throw e;
      if (log) log('error', '事实图失败: ' + (e && e.message ? e.message : e));
      return { card: null, usage: null };
    });
  }

  function parseCardJson(text) {
    if (!text) return null;
    let s = String(text).trim();
    s = s.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/```$/i, '').trim();
    const m = s.match(/\{[\s\S]*\}/);
    if (!m) return null;
    try {
      const o = JSON.parse(m[0]);
      return {
        time: o.time || '',
        location: o.location || '',
        weather: o.weather || '',
        outfit: o.outfit || '',
        mood: o.mood || '',
        relation: o.relation || '',
        props: o.props || '',
        summary: o.summary || '',
        icon: o.icon || '🎭',
        updatedAt: Date.now()
      };
    } catch (e) { return null; }
  }

  // 兼容旧锚点生成（主要用事实图替代）
  function generateAnchor(p, signal, log) {
    return generateFactCard(p, signal, log).then(r => {
      if (!r.card) return null;
      const c = r.card;
      return { content: `[${c.time}/${c.location}] [${c.outfit}] [${c.mood}/${c.relation}] [${c.props}]`, usage: r.usage };
    });
  }

  window.TavernAPI = {
    estimateTokens, estimateMessagesTokens, calcCost, buildSystem, buildContext,
    streamChat, generateSuggestions, generateFactCard, generateAnchor,
    DEFAULT_POST_NOTE, renderNote, parseCardJson
  };
})();
