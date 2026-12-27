(function () {
  'use strict';

  const VERSION = 'v1.12.0';
  const KEY = 'ai-tavern-v1';
  const LOG_KEY = 'ai-tavern-logs-v1';
  const API = window.TavernAPI;
  const appEl = document.getElementById('app');

  const DEFAULT_CHAR = {
    id: 'default-ailin',
    name: '艾琳',
    tagline: '夜枭酒馆的老板娘，嘴硬心软的老江湖',
    category: '酒馆常客',
    tags: ['老板娘', '成熟', '嘴硬心软'],
    emoji: '🍺',
    cover: '',
    appearance: '三十出头，身高约一米六八，身形匀称偏瘦但肩背挺拔。短发利落，发尾微微内扣，几缕碎发常垂在耳侧；眉毛偏浓，眼型细长，笑起来眼尾有很浅的纹路。肤色偏白，鼻梁挺直，唇色偏淡。左手腕内侧有一道浅旧疤，手指修长，指节分明。',
    outfit: '深灰色衬衫，质地柔软带一点旧感，袖子随意卷到小臂，露出左手腕的旧疤；外面系着一条洗得发白的黑色围裙，系带在腰后打结；领口最上面一颗扣子松开，锁骨若隐若现；右手腕套着一根黑色细皮筋。',
    description: '夜枭酒馆开了七年，从没歇业过。见过太多深夜买醉的人，练就一双看人的眼睛。',
    personality: '成熟、幽默、嘴硬心软。讨厌被同情，也讨厌别人替她操心。对常客照顾但不越界，对生人客气但有距离。',
    speechStyle: '语速偏慢，尾音常带一点拖长和笑意；爱用「哟」「得了吧」「行吧行吧」；叫你「老客」「你」；生气时反而放轻声音。',
    relationship: '你是来了半年的常客，固定坐吧台第三个位子。她记得你的酒量、记得你哪次喝多了说过什么，但从不当面提。',
    scenario: '深夜十一点半，酒馆只剩你一个客人。冰柜嗡嗡响，窗外雨声，灯只开了吧台那一盏。她正把最后一只杯子倒扣在架子上。',
    goals: '想套出你今天为什么这个点来；嘴上说打烊了，其实在等你开口。',
    quirks: '转杯子；说到不想回答的事就低头擦杯子；下雨天会给常客留一盏灯。',
    emotionalDetails: '被戳中软肋时会停顿一下，然后故意用轻松语气岔开；真的动气时声音放轻、动作变慢；关心人时先递东西再说话，不直视对方眼睛。',
    boundaries: '不替玩家决定行动或台词；不主动暴露自己没被玩家知道的过去；不突然变成网络流行口吻。',
    firstMes: '（把杯子倒扣在架子上，抬眼看了你一下，又低头去擦吧台）哟，这个点来。雨这么大，是躲雨还是躲人？老位置给你留着了。',
    mesExample: '用户：我没事，就是想坐坐。\n艾琳：（没抬头，手上擦杯子的动作慢了一拍）行吧，坐。\n（隔了两秒，推过来一杯温的）不喝烈的，先暖暖手。\n用户：你怎么知道我今天不想喝烈的？\n艾琳：（这才抬眼，笑了一下）来了半年，你哪次想喝烈的不是自己点？'
  };

  const state = {
    tab: 'home', inChat: false, chatFromDetail: false,
    detailCharId: null, currentId: null, editingId: null,
    showCharForm: false, showImportForm: false, showSettings: false, showSearch: false,
    charCategory: '全部', searchQuery: '',
    streaming: false, abort: null, logs: [],
    showDiag: false, showCredits: false,
    suggestions: [], sugLoading: false, sugAbort: null,
    formCover: '',
    player: { name: '旅人', avatar: '', bio: '推门而入的客人' },
    history: [], lastActive: {}, characters: [], chats: {},
    settings: {
      apiKey: '', baseUrl: 'https://api.deepseek.com', model: 'deepseek-chat',
      initialCredits: 1000000, outputWeight: 1,
      historyRounds: 60, contextTokens: 32768, maxTokens: 4096,
      immersion: 'rich', temperature: 1.1
    },
    wallet: { balance: 1000000, byChar: {}, session: { spent: 0, rounds: 0 }, live: { prompt: 0, completion: 0 } }
  };

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const val = id => { const el = document.getElementById(id); return el ? String(el.value).trim() : ''; };
  const numVal = (id, def, zeroOk) => { const r = val(id); if (r === '') return def; const n = Number(r); if (isNaN(n)) return def; if (!zeroOk && n <= 0) return def; return n; };
  const getChar = id => state.characters.find(c => c.id === id) || null;
  const fmt = n => { n = Math.round(n || 0); if (Math.abs(n) >= 1e6) return (n / 1e6).toFixed(2) + 'M'; if (Math.abs(n) >= 1e4) return (n / 1e3).toFixed(1) + 'k'; return String(n); };
  const parseTags = v => Array.isArray(v) ? v.map(x => String(x).trim()).filter(Boolean) : typeof v === 'string' ? v.split(/[,，、\s]+/).map(x => x.trim()).filter(Boolean) : [];
  const hash = s => { let h = 0; for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0; return Math.abs(h); };
  const grad = c => { const p = [['#ffd6e0', '#ffeef2'], ['#e0e7ff', '#f0f3ff'], ['#d8f3ec', '#eefaf6'], ['#ffe8cc', '#fff6e8'], ['#e8dcff', '#f5f0ff']][hash(c.name || 'x') % 5]; return `linear-gradient(145deg,${p[0]},${p[1]})`; };

  function normalizeChar(c) {
    if (!c) return c;
    if (!c.category || !String(c.category).trim()) c.category = '未分类';
    c.category = String(c.category).trim();
    c.tags = parseTags(c.tags);
    ['tagline', 'appearance', 'outfit', 'cover'].forEach(k => { if (c[k] == null) c[k] = ''; });
    if (!c.emoji) c.emoji = c.category === '酒馆常客' ? '🍺' : '✨';
    return c;
  }

  function loadLogs() { try { const a = JSON.parse(localStorage.getItem(LOG_KEY) || '[]'); if (Array.isArray(a)) state.logs = a.slice(-100); } catch (e) {} }
  function saveLogs() { try { localStorage.setItem(LOG_KEY, JSON.stringify(state.logs.slice(-100))); } catch (e) {} }
  function log(level, msg) {
    state.logs.push({ t: new Date().toLocaleTimeString(), level, msg: String(msg) });
    if (state.logs.length > 100) state.logs.shift();
    saveLogs();
    if (state.showDiag) renderDiag();
  }

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify({
        settings: state.settings, characters: state.characters, chats: state.chats,
        currentId: state.currentId, player: state.player, history: state.history,
        lastActive: state.lastActive,
        wallet: { balance: state.wallet.balance, byChar: state.wallet.byChar, session: state.wallet.session }
      }));
    } catch (e) { alert('保存失败：本地存储可能已满，请删除部分封面图或旧角色。'); log('error', '保存失败 ' + e.message); }
  }
  function load() {
    try {
      const raw = localStorage.getItem(KEY); if (!raw) return;
      const d = JSON.parse(raw);
      if (d.settings) state.settings = Object.assign({}, state.settings, d.settings);
      if (Array.isArray(d.characters)) state.characters = d.characters;
      if (d.chats && typeof d.chats === 'object') state.chats = d.chats;
      if (d.currentId) state.currentId = d.currentId;
      if (d.player) state.player = Object.assign({}, state.player, d.player);
      if (Array.isArray(d.history)) state.history = d.history;
      if (d.lastActive) state.lastActive = d.lastActive;
      if (d.wallet) {
        state.wallet = {
          balance: typeof d.wallet.balance === 'number' ? d.wallet.balance : state.settings.initialCredits,
          byChar: d.wallet.byChar || {},
          session: d.wallet.session || { spent: 0, rounds: 0 },
          live: { prompt: 0, completion: 0 }
        };
      }
    } catch (e) { console.warn(e); }
  }

  function ensureChat(id) {
    if (!id) return;
    if (!state.chats[id] || !state.chats[id].length) {
      const c = getChar(id);
      state.chats[id] = c && c.firstMes ? [{ role: 'assistant', content: c.firstMes, reasoning: '' }] : [];
    }
  }
  function recordHistory(id) { if (!id) return; state.history = [id, ...state.history.filter(x => x !== id)].slice(0, 30); }
  function touchActive(id) { state.lastActive[id] = Date.now(); save(); }

  function compressImage(file, maxSize, cb) {
    const reader = new FileReader();
    reader.onload = ev => {
      const img = new Image();
      img.onload = () => {
        let w = img.width, h = img.height;
        if (w > h && w > maxSize) { h = Math.round(h * maxSize / w); w = maxSize; }
        else if (h >= w && h > maxSize) { w = Math.round(w * maxSize / h); h = maxSize; }
        const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
        cv.getContext('2d').drawImage(img, 0, 0, w, h);
        cb(cv.toDataURL('image/jpeg', 0.72));
      };
      img.onerror = () => alert('图片读取失败');
      img.src = ev.target.result;
    };
    reader.onerror = () => alert('文件读取失败');
    reader.readAsDataURL(file);
  }

  function updateTopCredit() { const el = document.getElementById('credit-num'); if (el) el.textContent = fmt(state.wallet.balance); }
  function renderCredits() {
    const el = document.getElementById('credits-body'); if (!el) return;
    const ss = state.wallet.session;
    const live = state.streaming ? state.wallet.live : null;
    const liveCost = live ? API.calcCost(null, live, state.settings.outputWeight) : 0;
    let h = `<div class="credits-row"><span>当前余额</span><b>${state.wallet.balance.toLocaleString()} 积分</b></div>`;
    h += `<div class="credits-row"><span>本次消耗</span><b>${live ? '约 ' + liveCost : '—'}</b></div>`;
    h += `<div class="credits-row"><span>累计消耗</span><b>${ss.spent.toLocaleString()} · ${ss.rounds} 轮</b></div>`;
    state.characters.forEach(c => {
      const x = state.wallet.byChar[c.id] || { spent: 0, rounds: 0 };
      h += `<div class="credits-row"><span>${esc(c.name)}</span><span>${x.spent.toLocaleString()} · ${x.rounds} 轮</span></div>`;
    });
    el.innerHTML = h;
  }
  function finalizeCredits(charId, usage, isEmpty, noRound) {
    if (isEmpty && !usage) { state.wallet.live = { prompt: 0, completion: 0 }; updateTopCredit(); return; }
    const cost = API.calcCost(usage, state.wallet.live, state.settings.outputWeight);
    state.wallet.balance -= cost;
    state.wallet.session.spent += cost;
    if (!noRound) state.wallet.session.rounds += 1;
    if (charId) {
      if (!state.wallet.byChar[charId]) state.wallet.byChar[charId] = { spent: 0, rounds: 0 };
      state.wallet.byChar[charId].spent += cost;
      if (!noRound) state.wallet.byChar[charId].rounds += 1;
    }
    state.wallet.live = { prompt: 0, completion: 0 };
    save(); updateTopCredit();
    if (state.showCredits) renderCredits();
  }

  function renderDiag() {
    const meta = document.getElementById('diag-meta'), body = document.getElementById('diag-body');
    if (meta) meta.textContent = `版本 ${VERSION} | 在线 ${navigator.onLine ? '是' : '否'} | 模型 ${state.settings.model} | API ${state.settings.baseUrl} | Key ${state.settings.apiKey ? '已填(' + state.settings.apiKey.length + ')' : '未填'} | 余额 ${state.wallet.balance} | 描写 ${state.settings.immersion} | 回复上限 ${state.settings.maxTokens}`;
    if (body) body.innerHTML = state.logs.length ? state.logs.map(l => `<div class="log-line${l.level === 'error' ? ' err' : ''}">[${esc(l.t)}] ${esc(l.msg)}</div>`).join('') : '<div class="hint">暂无日志</div>';
  }
  function copyDiag() {
    const lines = [`[AI酒馆 ${VERSION}]`, `UA: ${navigator.userAgent}`, `API: ${state.settings.baseUrl}`, `模型: ${state.settings.model}`, `Key: ${state.settings.apiKey ? '已填' : '未填'}`, `余额: ${state.wallet.balance}`, `描写: ${state.settings.immersion}`, `回复上限: ${state.settings.maxTokens}`];
    state.logs.forEach(l => lines.push(`[${l.t}] [${l.level}] ${l.msg}`));
    const text = lines.join('\n');
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(() => alert('已复制诊断信息'), () => prompt('复制：', text));
    else prompt('复制：', text);
  }

  const coverBox = c => c.cover ? `<img src="${esc(c.cover)}" alt="">` : `<span>${esc(c.emoji || '✨')}</span>`;
  function categories() { const m = { '全部': 1 }; state.characters.forEach(c => { m[c.category || '未分类'] = 1; }); return Object.keys(m); }
  function filterChars() {
    const q = (state.searchQuery || '').trim().toLowerCase();
    return state.characters.filter(c => {
      if (state.charCategory !== '全部' && (c.category || '未分类') !== state.charCategory) return false;
      if (!q) return true;
      return [c.name, c.tagline, c.description, c.category, (c.tags || []).join(' ')].join(' ').toLowerCase().includes(q);
    });
  }

  // 海报式双列卡片（仿截图）
  function charCardHtml(c) {
    const rounds = (state.wallet.byChar[c.id] && state.wallet.byChar[c.id].rounds) || 0;
    const hot = rounds > 0 ? `${rounds}轮` : '新卡';
    const title = c.tagline || c.name;
    const timeText = c.category || '角色卡';
    return `<div class="gcard" data-action="open-detail" data-id="${esc(c.id)}">
      <div class="gcover" style="background:${c.cover ? '#eee' : grad(c)}">
        ${coverBox(c)}
        <span class="ghot">🔥 ${esc(hot)}</span>
      </div>
      <div class="gbody">
        <div class="gtitle">${esc(title)}</div>
        <div class="gfoot">
          <div class="gauthor">
            <span class="gavatar" style="background:${c.cover ? '#eee' : grad(c)}">${coverBox(c)}</span>
            <div class="gau-text">
              <span class="gname">${esc(c.name)}</span>
              <span class="gtime">${esc(timeText)}</span>
            </div>
          </div>
          <div class="glike">♡ ${rounds}</div>
        </div>
      </div>
    </div>`;
  }

  function renderHome() {
    const pills = categories().map(cat => `<button class="pill${state.charCategory === cat ? ' active' : ''}" data-action="cat" data-cat="${esc(cat)}">${esc(cat)}</button>`).join('');
    const editing = state.editingId ? getChar(state.editingId) : null;
    const e = editing || {};
    const f = (id, label, key, multi, rows) => {
      const v = esc(e[key] || '');
      return multi ? `<label>${label}<textarea id="${id}" rows="${rows || 2}">${v}</textarea></label>` : `<label>${label}<input id="${id}" value="${v}"></label>`;
    };
    const form = `<details class="card fold-card" id="char-form"${(state.showCharForm || editing) ? ' open' : ''}>
      <summary>${editing ? '编辑角色' : '新建角色'}</summary>
      <div style="display:flex;flex-direction:column;gap:8px;margin-top:8px">
        ${f('c-name', '名称', 'name')}${f('c-tag', '标题/一句话简介', 'tagline')}
        <div class="row"><label style="flex:1">分类<input id="c-cat" value="${esc(e.category || '')}"></label><label style="width:80px">图标<input id="c-emoji" value="${esc(e.emoji || '🍺')}" maxlength="4"></label></div>
        <label>标签（逗号分隔）<input id="c-tags" value="${esc((e.tags || []).join(', '))}"></label>
        <label>封面图（本地上传，自动压缩）<input id="c-cover-file" type="file" accept="image/*"></label>
        <div class="cover-preview" id="c-cover-preview">${state.formCover ? `<img src="${esc(state.formCover)}">` : esc(e.emoji || '🍺')}</div>
        ${state.formCover ? '<button data-action="remove-cover">移除封面图</button>' : ''}
        ${f('c-appear', '外貌与体态', 'appearance', true, 2)}${f('c-outfit', '当前穿着', 'outfit', true, 2)}
        ${f('c-desc', '背景与气质', 'description', true, 2)}${f('c-pers', '性格', 'personality', true, 2)}
        ${f('c-speech', '说话方式', 'speechStyle', true, 2)}${f('c-rel', '与玩家关系', 'relationship', true, 2)}
        ${f('c-scen', '场景', 'scenario', true, 2)}${f('c-goals', '目标', 'goals', true, 2)}
        ${f('c-quirks', '小动作', 'quirks', true, 2)}${f('c-emo', '情感细节', 'emotionalDetails', true, 2)}
        ${f('c-bound', '边界', 'boundaries', true, 2)}${f('c-first', '开场白', 'firstMes', true, 2)}
        ${f('c-example', '示例对话', 'mesExample', true, 3)}
        <div class="row"><button class="primary" data-action="save-char">${editing ? '保存修改' : '创建角色'}</button>${editing ? '<button data-action="cancel-char">取消</button>' : ''}</div>
      </div></details>`;
    const importBox = `<details class="card fold-card" id="import-card"${state.showImportForm ? ' open' : ''}>
      <summary>导入角色卡 JSON</summary>
      <div style="display:flex;flex-direction:column;gap:8px;margin-top:8px"><textarea id="import-json" rows="4" placeholder="粘贴角色卡 JSON"></textarea>
      <div class="row"><button class="primary" data-action="import">解析导入</button><button data-action="import-clip">读剪贴板</button></div></div></details>`;
    return `${state.showSearch ? `<div class="home-tools"><input id="search-input" value="${esc(state.searchQuery)}" placeholder="搜索角色/标签/分类…"><button data-action="toggle-search">关闭</button></div>` : ''}
      <div class="home-tools"><button data-action="toggle-new">+ 新建角色</button><button data-action="toggle-import">导入 JSON</button></div>
      <div class="cat-row">${pills}</div>${form}${importBox}
      <div class="grid" id="grid">${filterChars().length ? filterChars().map(charCardHtml).join('') : '<p class="hint" style="grid-column:1/-1;text-align:center;padding:20px">没有符合条件的角色</p>'}</div>`;
  }

  function renderHall() {
    const played = state.characters.filter(c => {
      const x = state.wallet.byChar[c.id];
      return (x && x.rounds > 0) || (state.chats[c.id] && state.chats[c.id].length > 1);
    });
    if (!played.length) return '<p class="hint" style="text-align:center;padding:30px 10px">还没有游玩过的角色，去首页挑一个开聊吧。</p>';
    return `<div class="grid">${played.map(charCardHtml).join('')}</div>`;
  }

  function renderMessages() {
    const list = state.characters.filter(c => state.chats[c.id] && state.chats[c.id].length > 0)
      .sort((a, b) => (state.lastActive[b.id] || 0) - (state.lastActive[a.id] || 0));
    if (!list.length) return '<p class="hint" style="text-align:center;padding:30px 10px">还没有聊过天的角色。</p>';
    return `<div class="msg-list">${list.map(c => {
      const h = state.chats[c.id] || [];
      const last = h.length ? h[h.length - 1].content : '';
      const time = state.lastActive[c.id] ? new Date(state.lastActive[c.id]).toLocaleString() : '';
      return `<div class="msg-item" data-action="open-chat" data-id="${esc(c.id)}">
        <div class="msg-item-avatar" style="background:${c.cover ? '#eee' : grad(c)}">${coverBox(c)}</div>
        <div class="msg-item-main"><div class="msg-item-top"><span class="msg-item-name">${esc(c.name)}</span><span class="msg-item-time">${esc(time)}</span></div>
        <div class="msg-item-last">${esc((last || '').slice(0, 46))}</div></div></div>`;
    }).join('')}</div>`;
  }

  function renderDetail(c) {
    const rounds = (state.wallet.byChar[c.id] && state.wallet.byChar[c.id].rounds) || 0;
    const spent = (state.wallet.byChar[c.id] && state.wallet.byChar[c.id].spent) || 0;
    const hasChat = (state.chats[c.id] && state.chats[c.id].length > 1) || rounds > 0;
    const tags = [];
    if (c.category && c.category !== '未分类') tags.push(c.category);
    (c.tags || []).forEach(t => { if (!tags.includes(t)) tags.push(t); });
    const sections = [
      ['一句话简介', c.tagline], ['外貌与体态', c.appearance], ['当前穿着', c.outfit],
      ['背景与气质', c.description], ['性格', c.personality], ['说话方式', c.speechStyle],
      ['与玩家关系', c.relationship], ['当前场景', c.scenario], ['当前目标', c.goals],
      ['小动作/习惯', c.quirks], ['情感与细节表现', c.emotionalDetails], ['行为边界', c.boundaries],
      ['开场白', c.firstMes], ['示例对话', c.mesExample]
    ].filter(([, v]) => v && String(v).trim());

    const introHtml = sections.length
      ? sections.map(([k, v]) => `<div class="intro-sec"><h4>${esc(k)}</h4><p>${esc(v)}</p></div>`).join('')
      : '<p class="hint">这个角色还没有填写详细设定，可以在编辑里补充外貌、穿着与人设。</p>';

    return `<div class="detail-wrap">
      <div class="detail-hero" style="background:${c.cover ? '#eee' : grad(c)}">
        ${coverBox(c)}
        <button class="detail-back" data-action="detail-back">←</button>
      </div>
      <div class="detail-body">
        <div class="detail-title">${esc(c.name)}</div>
        <div class="detail-meta">
          <span>#${esc(String(c.id).slice(-6).toUpperCase())}</span>
          <span>·</span>
          <span>分类：${esc(c.category || '未分类')}</span>
          <span>·</span>
          <span>🔥 ${rounds > 0 ? rounds + ' 轮' : '新卡'}</span>
        </div>
        <div class="detail-tags">${tags.map(t => `<span class="dtag">${esc(t)}</span>`).join('')}</div>
        <div class="detail-stats">
          <span>已消耗积分 <b>${spent.toLocaleString()}</b></span>
          <span>对话轮数 <b>${rounds}</b></span>
          <span>当前余额 <b>${fmt(state.wallet.balance)}</b></span>
        </div>
        <div class="intro-card">
          <div class="intro-head">角色介绍</div>
          ${introHtml}
        </div>
        <div class="row" style="margin-top:4px">
          <button data-action="edit-from-detail" data-id="${esc(c.id)}">✏️ 编辑角色</button>
          <button class="danger" data-action="del-from-detail" data-id="${esc(c.id)}">🗑 删除角色</button>
        </div>
      </div>
      <div class="start-bar">
        <button data-action="start-chat" data-id="${esc(c.id)}">🎮 ${hasChat ? '继续对话' : '开始对话'}</button>
      </div>
    </div>`;
  }

  function renderMe() {
    const s = state.settings;
    const immLabel = s.immersion === 'rich' ? '浓郁' : s.immersion === 'standard' ? '标准' : '克制';
    const hist = state.history.map(getChar).filter(Boolean).slice(0, 12);
    const histHtml = hist.length
      ? hist.map(c => `<span class="hist-chip" data-action="open-detail" data-id="${esc(c.id)}">${esc(c.emoji || '✨')} ${esc(c.name)}</span>`).join('')
      : '<span class="hint">暂无浏览记录</span>';
    return `<div class="profile-card">
        <div class="avatar-big" id="player-avatar-box">${state.player.avatar ? `<img src="${esc(state.player.avatar)}">` : '🙂'}</div>
        <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:6px">
          <input id="player-name" value="${esc(state.player.name)}" placeholder="玩家昵称">
          <input id="player-bio" value="${esc(state.player.bio)}" placeholder="个性签名">
          <label style="font-size:12px">更换头像<input id="player-avatar-file" type="file" accept="image/*"></label>
          <button class="soft" data-action="save-player">保存玩家信息</button>
        </div>
      </div>
      <div class="card"><div class="card-title"><span>积分</span><button data-action="open-credits">明细</button></div>
        <div class="wallet-row"><span>当前余额</span><span class="v">${state.wallet.balance.toLocaleString()}</span></div>
        <div class="wallet-row"><span>累计消耗</span><span>${state.wallet.session.spent.toLocaleString()} · ${state.wallet.session.rounds} 轮</span></div>
        <div class="row"><input id="recharge-input" type="number" placeholder="充值数量"><button class="primary" data-action="recharge">充值</button><button data-action="reset-credits">重置</button></div>
      </div>
      <div class="card"><div class="card-title"><span>浏览历史</span></div><div class="hist-row">${histHtml}</div></div>
      <details class="card fold-card" id="settings-card"${state.showSettings ? ' open' : ''}><summary>模型与上下文设置</summary>
        <div style="display:flex;flex-direction:column;gap:8px;margin-top:8px">
          <p class="hint" style="background:#f7f8fc;padding:6px 8px;border-radius:8px">当前生效：描写浓度 <b>${immLabel}</b> / 单次回复上限 <b>${s.maxTokens}</b> Token / 记忆轮数 <b>${s.historyRounds}</b>。控制回复长短的是「描写浓度」和「单次回复上限」，不是记忆轮数。</p>
          <label>API Key<input id="s-key" type="password" value="${esc(s.apiKey)}" placeholder="sk-..."></label>
          <label>API 地址<input id="s-base" value="${esc(s.baseUrl)}"></label>
          <label>模型<select id="s-model"><option value="deepseek-chat"${s.model === 'deepseek-chat' ? ' selected' : ''}>deepseek-chat (V3)</option><option value="deepseek-reasoner"${s.model === 'deepseek-reasoner' ? ' selected' : ''}>deepseek-reasoner (R1)</option></select></label>
          <div class="row"><label>记忆轮数(0不限，不控制长短)<input id="s-rounds" type="number" value="${esc(s.historyRounds)}"></label><label>历史Token上限(0不限)<input id="s-ctokens" type="number" value="${esc(s.contextTokens)}"></label></div>
          <div class="row"><label>单次回复上限Token(控制长短)<input id="s-maxtokens" type="number" value="${esc(s.maxTokens)}"></label><label>输出权重<input id="s-weight" type="number" step="0.5" value="${esc(s.outputWeight)}"></label></div>
          <label>描写浓度/篇幅（控制长短）<select id="s-immersion"><option value="rich"${s.immersion === 'rich' ? ' selected' : ''}>浓郁（350-600字）</option><option value="standard"${s.immersion === 'standard' ? ' selected' : ''}>标准（200-350字）</option><option value="concise"${s.immersion === 'concise' ? ' selected' : ''}>克制（80-180字）</option></select></label>
          <div class="row"><label>温度(R1忽略)<input id="s-temp" type="number" step="0.1" value="${esc(s.temperature)}"></label><label>初始积分<input id="s-credits" type="number" value="${esc(s.initialCredits)}"></label></div>
          <p class="hint">用 R1 时建议「单次回复上限」设为 8192，因为思考过程也会占用额度，设太小正文会被截短。</p>
          <div class="row"><button class="primary" data-action="save-settings">保存设置</button><button data-action="test">测试连接</button></div>
          <div id="test-result" class="hint"></div>
        </div>
      </details>
      <div class="card"><div class="card-title"><span>调试</span><button data-action="diag">打开诊断面板</button></div><p class="hint">版本 ${VERSION}。出问题时打开诊断，复制信息发给我。</p></div>`;
  }

  function renderShell() {
    const tab = state.tab;
    let body = '';
    if (state.detailCharId) {
      const dc = getChar(state.detailCharId);
      if (dc) body = renderDetail(dc); else state.detailCharId = null;
    }
    if (!body) {
      body = tab === 'home' ? renderHome() : tab === 'hall' ? renderHall() : tab === 'messages' ? renderMessages() : renderMe();
    }
    appEl.innerHTML = `<div class="topbar">
        <div class="brand"><span class="brand-logo">D</span><span>让幻想有回应</span></div>
        <div class="top-actions">
          <button class="icon-btn" data-action="toggle-search">🔍</button>
          <button class="credit-pill" data-action="open-credits">🪙 <span id="credit-num">${fmt(state.wallet.balance)}</span></button>
          <button class="avatar-mini" data-action="tab" data-tab="me">${state.player.avatar ? `<img src="${esc(state.player.avatar)}">` : '👤'}</button>
        </div>
      </div>
      <div class="content" id="content">${body}</div>
      <div class="tabbar">
        <button class="${tab === 'home' && !state.detailCharId ? 'active' : ''}" data-action="tab" data-tab="home"><span class="ico">🏠</span>首页</button>
        <button class="${tab === 'hall' && !state.detailCharId ? 'active' : ''}" data-action="tab" data-tab="hall"><span class="ico">⊞</span>大厅</button>
        <button class="${tab === 'messages' && !state.detailCharId ? 'active' : ''}" data-action="tab" data-tab="messages"><span class="ico">💬</span>消息</button>
        <button class="${tab === 'me' && !state.detailCharId ? 'active' : ''}" data-action="tab" data-tab="me"><span class="ico">👤</span>我的</button>
      </div>
      <div id="diag" class="diag"${state.showDiag ? '' : ' hidden'}>
        <div class="diag-head"><span>诊断信息</span><button data-action="diag-close">关闭</button></div>
        <pre id="diag-meta" class="diag-meta"></pre><div id="diag-body" class="diag-body"></div>
        <div class="row"><button class="primary" data-action="diag-copy">复制诊断</button><button data-action="diag-clear">清空</button></div>
      </div>
      <div id="credits" class="credits"${state.showCredits ? '' : ' hidden'}>
        <div class="credits-head"><span>积分明细</span><button data-action="credits-close">关闭</button></div>
        <div id="credits-body" class="credits-body"></div>
      </div>`;
    if (state.showDiag) renderDiag();
    if (state.showCredits) renderCredits();
  }

  function bubbleNode(m) {
    const w = document.createElement('div');
    w.className = 'msg ' + (m.role === 'user' ? 'user' : 'assistant');
    const b = document.createElement('div'); b.className = 'bubble';
    if (m.role === 'assistant' && m.reasoning) {
      const d = document.createElement('details'); d.className = 'reasoning'; if (!m.content) d.open = true;
      const s = document.createElement('summary'); s.textContent = '思考过程';
      const p = document.createElement('div'); p.className = 'reason-text'; p.textContent = m.reasoning;
      d.appendChild(s); d.appendChild(p); b.appendChild(d);
    }
    const c = document.createElement('div'); c.textContent = m.content || '';
    b.appendChild(c); w.appendChild(b); return w;
  }

  function renderChat() {
    const c = getChar(state.currentId);
    if (!c) { state.inChat = false; render(); return; }
    ensureChat(c.id);
    let sugHtml = '';
    if (state.sugLoading) sugHtml = '<div class="sug-card"><span class="sug-arrow">…</span><span>正在帮你想下一步…</span></div>';
    else if (state.suggestions.length) {
      sugHtml = state.suggestions.map(s => `<div class="sug-card" data-action="pick-sug" data-text="${esc(s)}"><span class="sug-arrow">↩</span><span>${esc(s)}</span></div>`).join('') +
        '<div class="sug-tools"><button data-action="sug-more">↻ 换一批</button><button data-action="sug-close">×</button></div>';
    }
    appEl.innerHTML = `<div class="chat-page">
        <div class="chat-top"><button data-action="back">←</button><span class="cname">${esc(c.emoji || '✨')} ${esc(c.name)}</span><button data-action="clear-chat">清空</button></div>
        <div class="messages" id="messages"></div>
        <div class="sug-wrap" id="sug-wrap"${sugHtml ? '' : ' hidden'}>${sugHtml}</div>
        <div class="composer"><textarea id="input" rows="1" placeholder="说点什么…"></textarea><div class="cbtn">
          <button class="soft" data-action="suggest">✨ 帮我想想</button><button class="primary" data-action="send" id="send-btn">发送</button><button class="danger" data-action="stop" id="stop-btn" hidden>停止</button></div></div>
      </div>
      <div id="diag" class="diag"${state.showDiag ? '' : ' hidden'}>
        <div class="diag-head"><span>诊断信息</span><button data-action="diag-close">关闭</button></div>
        <pre id="diag-meta" class="diag-meta"></pre><div id="diag-body" class="diag-body"></div>
        <div class="row"><button class="primary" data-action="diag-copy">复制诊断</button><button data-action="diag-clear">清空</button></div>
      </div>`;
    const list = document.getElementById('messages');
    (state.chats[c.id] || []).forEach(m => list.appendChild(bubbleNode(m)));
    list.scrollTop = list.scrollHeight;
    if (state.showDiag) renderDiag();
  }

  function render() { if (state.inChat) renderChat(); else renderShell(); }
  function scrollBottom() { const l = document.getElementById('messages'); if (l) l.scrollTop = l.scrollHeight; }
  function setStreaming(v) {
    state.streaming = v;
    const sb = document.getElementById('send-btn'), stb = document.getElementById('stop-btn'), inp = document.getElementById('input');
    if (sb) sb.hidden = v; if (stb) stb.hidden = !v; if (inp) inp.disabled = v;
  }

  function send(text) {
    if (state.streaming) return;
    const content = String(text || '').trim(); if (!content) return;
    const c = getChar(state.currentId); if (!c) return;
    if (!state.settings.apiKey) { alert('请先在「我的 → 模型设置」填写 API Key'); state.inChat = false; state.tab = 'me'; state.showSettings = true; render(); return; }
    if (state.wallet.balance <= 0) { alert('积分不足，请到「我的」充值或重置'); return; }
    ensureChat(c.id);
    state.chats[c.id].push({ role: 'user', content });
    state.suggestions = []; save(); touchActive(c.id);
    const inp = document.getElementById('input'); if (inp) inp.value = '';
    renderChat(); generate();
  }

  function generate() {
    if (state.streaming) return;
    const c = getChar(state.currentId); if (!c) return;
    ensureChat(c.id);
    const msgs = state.chats[c.id];
    const apiMsgs = API.buildContext(c, msgs, state.settings);
    if (!apiMsgs.length || apiMsgs[apiMsgs.length - 1].role !== 'user') return;
    const assistant = { role: 'assistant', content: '', reasoning: '' };
    msgs.push(assistant);
    const list = document.getElementById('messages');
    let node = bubbleNode(assistant);
    list.appendChild(node); scrollBottom();
    state.wallet.live = { prompt: API.estimateMessagesTokens(apiMsgs), completion: 0 };
    setStreaming(true); state.abort = new AbortController();
    let usage = null;

    API.streamChat({
      apiKey: state.settings.apiKey, baseUrl: state.settings.baseUrl, model: state.settings.model,
      messages: apiMsgs, maxTokens: state.settings.maxTokens, temperature: state.settings.temperature,
      immersion: state.settings.immersion
    }, d => {
      if (d.usage) usage = d.usage;
      if (d.reasoning) assistant.reasoning += d.reasoning;
      if (d.content) assistant.content += d.content;
      state.wallet.live.completion = API.estimateTokens(assistant.content + assistant.reasoning);
      const fresh = bubbleNode(assistant);
      list.replaceChild(fresh, node); node = fresh; scrollBottom();
    }, state.abort.signal, log).then(() => {
      setStreaming(false); state.abort = null;
      finalizeCredits(c.id, usage, !assistant.content && !assistant.reasoning, false);
      touchActive(c.id); renderChat();
    }).catch(err => {
      setStreaming(false); state.abort = null;
      if (err && err.name === 'AbortError') {
        if (!assistant.content && !assistant.reasoning) {
          const i = msgs.lastIndexOf(assistant); if (i !== -1) msgs.splice(i, 1);
        } else finalizeCredits(c.id, null, false, false);
      } else {
        assistant.content += (assistant.content ? '\n\n' : '') + '⚠️ ' + (err && err.message ? err.message : String(err));
        if (assistant.content || assistant.reasoning) finalizeCredits(c.id, null, false, false);
      }
      touchActive(c.id); renderChat();
    });
  }

  function parseSuggestions(text) {
    try {
      const m = text.match(/\[[\s\S]*\]/);
      if (m) { const arr = JSON.parse(m[0]); if (Array.isArray(arr)) return arr.map(x => String(x).replace(/^["'\s]+|["'\s]+$/g, '')).filter(Boolean).slice(0, 4); }
    } catch (e) {}
    return text.split(/\n+/).map(s => s.replace(/^[-*\d.、\s"'，]+/, '').replace(/["'，]+$/, '').trim()).filter(Boolean).slice(0, 4);
  }

  function askSuggestions() {
    if (state.sugLoading) return;
    const c = getChar(state.currentId); if (!c) return;
    if (!state.settings.apiKey) { alert('请先填写 API Key'); return; }
    if (state.wallet.balance <= 0) { alert('积分不足'); return; }
    ensureChat(c.id);
    const recent = (state.chats[c.id] || []).slice(-8).map(m => ({ role: m.role, content: m.content }));
    state.sugLoading = true; state.suggestions = []; renderChat();
    state.sugAbort = new AbortController();
    const live = { prompt: API.estimateTokens(JSON.stringify(recent)) + 120, completion: 80 };
    API.generateSuggestions({
      apiKey: state.settings.apiKey, baseUrl: state.settings.baseUrl, model: state.settings.model,
      char: c, recent, temperature: state.settings.temperature
    }, state.sugAbort.signal, log).then(res => {
      state.sugLoading = false; state.sugAbort = null;
      state.suggestions = parseSuggestions(res.content || '');
      state.wallet.live = live;
      finalizeCredits(c.id, res.usage, !state.suggestions.length, true);
      renderChat();
    }).catch(e => {
      state.sugLoading = false; state.sugAbort = null;
      if (e && e.name !== 'AbortError') alert('建议生成失败：' + (e.message || e));
      renderChat();
    });
  }

  function saveSettings() {
    let temp = numVal('s-temp', 1.1, true); if (temp < 0) temp = 0; if (temp > 2) temp = 2;
    state.settings = {
      apiKey: val('s-key'), baseUrl: val('s-base') || 'https://api.deepseek.com',
      model: val('s-model') || 'deepseek-chat',
      initialCredits: numVal('s-credits', 1000000, false), outputWeight: numVal('s-weight', 1, false),
      historyRounds: numVal('s-rounds', 60, true), contextTokens: numVal('s-ctokens', 32768, true),
      maxTokens: numVal('s-maxtokens', 4096, false), immersion: val('s-immersion') || 'rich', temperature: temp
    };
    state.showSettings = true;
    save();
    const imm = state.settings.immersion === 'rich' ? '浓郁(350-600字)' : state.settings.immersion === 'standard' ? '标准(200-350字)' : '克制(80-180字)';
    alert(`已保存并生效：\n描写浓度=${imm}\n单次回复上限=${state.settings.maxTokens} Token\n模型=${state.settings.model}`);
    render();
  }

  function testConn() {
    const key = val('s-key'), base = val('s-base') || 'https://api.deepseek.com', model = val('s-model') || 'deepseek-chat';
    const out = document.getElementById('test-result'); if (!out) return;
    if (!key) { out.textContent = '请先填写 API Key'; return; }
    out.textContent = '测试中…';
    fetch(base.replace(/\/+$/, '') + '/chat/completions', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + key },
      body: JSON.stringify({ model, messages: [{ role: 'user', content: 'ping' }], max_tokens: 8, stream: false })
    }).then(r => r.text().then(t => {
      if (r.ok) { out.textContent = '✅ 连接成功 HTTP ' + r.status; log('info', '测试连接成功'); }
      else { out.textContent = `❌ HTTP ${r.status} ${t.slice(0, 120)}`; log('error', `测试失败 ${r.status} ${t}`); }
    })).catch(e => { out.textContent = '❌ 网络失败：' + (e.message || e); log('error', '测试网络失败 ' + (e.message || e)); });
  }

  function saveChar() {
    const name = val('c-name'); if (!name) { alert('请填写角色名称'); return; }
    const data = normalizeChar({
      name, tagline: val('c-tag'), category: val('c-cat') || '未分类',
      emoji: val('c-emoji') || '✨', tags: parseTags(val('c-tags')), cover: state.formCover || '',
      appearance: val('c-appear'), outfit: val('c-outfit'), description: val('c-desc'), personality: val('c-pers'),
      speechStyle: val('c-speech'), relationship: val('c-rel'), scenario: val('c-scen'), goals: val('c-goals'),
      quirks: val('c-quirks'), emotionalDetails: val('c-emo'), boundaries: val('c-bound'),
      firstMes: val('c-first'), mesExample: val('c-example')
    });
    if (state.editingId && getChar(state.editingId)) {
      const old = getChar(state.editingId); data.id = old.id; Object.assign(old, data);
    } else {
      const id = uid(); data.id = id; state.characters.push(data); ensureChat(id);
    }
    state.editingId = null; state.showCharForm = false; state.formCover = '';
    save(); render();
  }

  function normalizeCard(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const d = raw.data && typeof raw.data === 'object' ? raw.data : raw;
    const name = d.name || d.char_name; if (!name) return null;
    return normalizeChar({
      name, tagline: d.tagline || '', category: d.category || d.group || '未分类',
      emoji: d.emoji || d.icon || '✨', tags: parseTags(d.tags || d.tag || ''), cover: d.cover || '',
      appearance: d.appearance || d.look || '', outfit: d.outfit || d.clothing || '',
      description: d.description || d.char_persona || '', personality: d.personality || '',
      speechStyle: d.speechStyle || d.speech_style || '', relationship: d.relationship || '',
      scenario: d.scenario || d.world_scenario || '', goals: d.goals || '', quirks: d.quirks || '',
      emotionalDetails: d.emotionalDetails || d.emotion || '', boundaries: d.boundaries || '',
      firstMes: d.firstMes || d.first_mes || '', mesExample: d.mesExample || d.mes_example || ''
    });
  }
  function importCards(text) {
    let p; try { p = JSON.parse(text); } catch (e) { alert('JSON 解析失败'); return; }
    const arr = Array.isArray(p) ? p : [p]; let ok = 0, skip = 0;
    arr.forEach(raw => {
      const card = normalizeCard(raw); if (!card) { skip++; return; }
      const old = state.characters.find(c => c.name === card.name);
      if (old) { if (!confirm(`已存在「${card.name}」，覆盖？`)) { skip++; return; } card.id = old.id; Object.assign(old, card); }
      else { card.id = uid(); state.characters.push(card); ensureChat(card.id); }
      ok++;
    });
    state.showImportForm = false; save(); alert(`导入成功 ${ok}，跳过 ${skip}`); render();
  }

  function enterChat(id, fromDetail) {
    state.currentId = id; state.detailCharId = null;
    recordHistory(id); ensureChat(id); touchActive(id);
    state.inChat = true; state.chatFromDetail = !!fromDetail; state.suggestions = [];
    render();
  }

  appEl.addEventListener('click', e => {
    const t = e.target.closest('[data-action]'); if (!t) return;
    const a = t.dataset.action;
    if (a === 'tab') { state.tab = t.dataset.tab; state.detailCharId = null; state.inChat = false; render(); }
    else if (a === 'toggle-search') {
      state.showSearch = !state.showSearch;
      if (state.tab !== 'home') { state.tab = 'home'; state.detailCharId = null; }
      render();
      const si = document.getElementById('search-input'); if (si) si.focus();
    }
    else if (a === 'open-detail') {
      const id = t.dataset.id; if (!getChar(id)) return;
      state.detailCharId = id; state.tab = 'home'; state.inChat = false;
      recordHistory(id); save(); render();
      const content = document.getElementById('content'); if (content) content.scrollTop = 0;
    }
    else if (a === 'detail-back') { state.detailCharId = null; render(); }
    else if (a === 'start-chat') { enterChat(t.dataset.id, true); }
    else if (a === 'open-chat') { enterChat(t.dataset.id, false); }
    else if (a === 'back') {
      if (state.chatFromDetail && state.currentId) {
        state.inChat = false; state.detailCharId = state.currentId; state.chatFromDetail = false; render();
      } else { state.inChat = false; render(); }
    }
    else if (a === 'send') { send(val('input')); }
    else if (a === 'stop') { if (state.abort) state.abort.abort(); }
    else if (a === 'clear-chat') {
      if (!state.currentId || !confirm('清空当前对话？')) return;
      state.chats[state.currentId] = []; ensureChat(state.currentId); save(); renderChat();
    }
    else if (a === 'suggest' || a === 'sug-more') { askSuggestions(); }
    else if (a === 'sug-close') { state.suggestions = []; renderChat(); }
    else if (a === 'pick-sug') {
      const txt = t.dataset.text || '';
      state.suggestions = []; renderChat();
      const inp = document.getElementById('input'); if (inp) { inp.value = txt; inp.focus(); }
    }
    else if (a === 'cat') { state.charCategory = t.dataset.cat; render(); }
    else if (a === 'toggle-new') { state.showCharForm = !state.showCharForm; state.editingId = null; state.formCover = ''; render(); }
    else if (a === 'toggle-import') { state.showImportForm = !state.showImportForm; render(); }
    else if (a === 'cancel-char') { state.editingId = null; state.showCharForm = false; state.formCover = ''; render(); }
    else if (a === 'save-char') { saveChar(); }
    else if (a === 'remove-cover') { state.formCover = ''; render(); }
    else if (a === 'edit-from-detail') {
      const c = getChar(t.dataset.id); if (!c) return;
      state.editingId = c.id; state.showCharForm = true; state.formCover = c.cover || '';
      state.detailCharId = null; state.tab = 'home'; render();
      const fc = document.getElementById('char-form'); if (fc) fc.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    else if (a === 'del-from-detail') {
      const c = getChar(t.dataset.id); if (!c) return;
      if (!confirm(`删除角色「${c.name}」及其对话记录？`)) return;
      state.characters = state.characters.filter(x => x.id !== c.id);
      delete state.chats[c.id]; state.detailCharId = null; state.editingId = null;
      save(); render();
    }
    else if (a === 'import') { importCards(val('import-json')); }
    else if (a === 'import-clip') {
      if (navigator.clipboard && navigator.clipboard.readText) navigator.clipboard.readText().then(text => { const el = document.getElementById('import-json'); if (el) el.value = text; }, () => alert('读取剪贴板失败'));
      else alert('不支持读剪贴板');
    }
    else if (a === 'save-player') { state.player.name = val('player-name') || '旅人'; state.player.bio = val('player-bio'); save(); alert('玩家信息已保存'); render(); }
    else if (a === 'recharge') {
      const n = parseFloat(val('recharge-input'));
      if (isNaN(n) || n <= 0) { alert('请输入有效数量'); return; }
      state.wallet.balance += Math.round(n); save(); updateTopCredit(); render();
    }
    else if (a === 'reset-credits') {
      if (!confirm('重置余额为初始值并清空统计？')) return;
      state.wallet.balance = state.settings.initialCredits;
      state.wallet.byChar = {}; state.wallet.session = { spent: 0, rounds: 0 };
      save(); updateTopCredit(); render();
    }
    else if (a === 'save-settings') { saveSettings(); }
    else if (a === 'test') { testConn(); }
    else if (a === 'open-credits') { state.showCredits = true; const c = document.getElementById('credits'); if (c) c.hidden = false; renderCredits(); }
    else if (a === 'credits-close') { state.showCredits = false; const c = document.getElementById('credits'); if (c) c.hidden = true; }
    else if (a === 'diag') { state.showDiag = true; const d = document.getElementById('diag'); if (d) d.hidden = false; renderDiag(); }
    else if (a === 'diag-close') { state.showDiag = false; const d = document.getElementById('diag'); if (d) d.hidden = true; }
    else if (a === 'diag-copy') { copyDiag(); }
    else if (a === 'diag-clear') { state.logs = []; saveLogs(); renderDiag(); }
  });

  appEl.addEventListener('input', e => {
    if (e.target.id === 'search-input') {
      state.searchQuery = e.target.value;
      const g = document.getElementById('grid');
      if (g) g.innerHTML = filterChars().length ? filterChars().map(charCardHtml).join('') : '<p class="hint" style="grid-column:1/-1;text-align:center;padding:20px">没有符合条件的角色</p>';
    }
  });

  appEl.addEventListener('change', e => {
    const id = e.target.id;
    if (id === 'c-cover-file' && e.target.files && e.target.files[0]) {
      compressImage(e.target.files[0], 420, dataUrl => {
        state.formCover = dataUrl;
        const pv = document.getElementById('c-cover-preview'); if (pv) pv.innerHTML = `<img src="${dataUrl}">`;
        log('info', '已选择封面图');
      });
    } else if (id === 'player-avatar-file' && e.target.files && e.target.files[0]) {
      compressImage(e.target.files[0], 160, dataUrl => {
        state.player.avatar = dataUrl;
        const box = document.getElementById('player-avatar-box'); if (box) box.innerHTML = `<img src="${dataUrl}">`;
        save();
      });
    }
  });

  appEl.addEventListener('keydown', e => {
    if (e.target.id === 'input' && e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault(); send(val('input'));
    }
  });

  function init() {
    load(); loadLogs();
    if (!state.characters.length) state.characters = [Object.assign({}, DEFAULT_CHAR)];
    state.characters.forEach(normalizeChar);
    if (!state.currentId || !getChar(state.currentId)) state.currentId = state.characters[0] ? state.characters[0].id : null;
    if (state.currentId) ensureChat(state.currentId);
    save();
    window.addEventListener('error', e => log('error', `JS错误 ${e.message} @ ${e.filename}:${e.lineno}`));
    window.addEventListener('unhandledrejection', e => log('error', 'Promise错误 ' + (e.reason && e.reason.message ? e.reason.message : e.reason)));
    render();
  }
  init();
})();
