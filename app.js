(function () {
  'use strict';

  var VERSION = 'v1.7.0';
  var KEY = 'ai-tavern-v1';
  var LOG_KEY = 'ai-tavern-logs-v1';
  var API = window.TavernAPI;
  var appEl = document.getElementById('app');

  var DEFAULT_CHAR = {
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

  var state = {
    view: 'chat',
    settings: {
      apiKey: '',
      baseUrl: 'https://api.deepseek.com',
      model: 'deepseek-chat',
      initialCredits: 1000000,
      outputWeight: 1,
      historyRounds: 60,
      contextTokens: 32768,
      maxTokens: 2048,
      immersion: 'rich',
      temperature: 1.1
    },
    characters: [],
    chats: {},
    currentId: null,
    editingId: null,
    streaming: false,
    abort: null,
    logs: [],
    showDiag: false,
    showCredits: false,
    wallet: {
      balance: 1000000,
      byChar: {},
      session: { spent: 0, rounds: 0 },
      live: { prompt: 0, completion: 0 }
    },
    charCategory: '全部',
    searchQuery: '',
    showCharForm: false,
    showImportForm: false
  };

  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function getChar(id) {
    for (var i = 0; i < state.characters.length; i++) {
      if (state.characters[i].id === id) return state.characters[i];
    }
    return null;
  }
  function val(id) {
    var el = document.getElementById(id);
    return el ? String(el.value).trim() : '';
  }
  function numVal(id, def, allowZero) {
    var raw = val(id);
    if (raw === '') return def;
    var n = Number(raw);
    if (isNaN(n)) return def;
    if (!allowZero && n <= 0) return def;
    return n;
  }
  function fmtCredits(n) {
    n = Math.round(n || 0);
    if (Math.abs(n) >= 1000000) return (n / 1000000).toFixed(2) + 'M';
    if (Math.abs(n) >= 10000) return (n / 1000).toFixed(1) + 'k';
    return String(n);
  }
  function parseTags(v) {
    if (Array.isArray(v)) return v.map(function (x) { return String(x).trim(); }).filter(Boolean);
    if (typeof v === 'string') return v.split(/[,，、\s]+/).map(function (x) { return x.trim(); }).filter(Boolean);
    return [];
  }
  function normalizeCharMeta(c) {
    if (!c) return c;
    if (c.category == null || !String(c.category).trim()) c.category = '未分类';
    c.category = String(c.category).trim();
    c.tags = parseTags(c.tags);
    if (c.appearance == null) c.appearance = '';
    if (c.outfit == null) c.outfit = '';
    if (c.tagline == null) c.tagline = '';
    if (!c.emoji) c.emoji = c.category === '酒馆常客' ? '🍺' : '✨';
    if (c.cover == null) c.cover = '';
    if (!c.updatedAt) c.updatedAt = Date.now();
    return c;
  }
  function hashStr(s) {
    var h = 0;
    for (var i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0;
    return Math.abs(h);
  }
  function coverGradient(c) {
    var palettes = [
      ['#2b3158', '#12162b'],
      ['#4a2b3d', '#1c1018'],
      ['#27453f', '#101f1c'],
      ['#4b3b23', '#1d170d'],
      ['#2f3c57', '#141a26'],
      ['#442c57', '#191024']
    ];
    var p = palettes[hashStr(c.name || 'x') % palettes.length];
    return 'linear-gradient(145deg,' + p[0] + ',' + p[1] + ')';
  }

  function loadLogs() {
    try {
      var raw = localStorage.getItem(LOG_KEY);
      if (!raw) return;
      var arr = JSON.parse(raw);
      if (Array.isArray(arr)) state.logs = arr.slice(-100);
    } catch (e) {}
  }
  function saveLogs() {
    try { localStorage.setItem(LOG_KEY, JSON.stringify(state.logs.slice(-100))); } catch (e) {}
  }
  function log(level, msg) {
    var item = { t: new Date().toLocaleTimeString(), level: level, msg: String(msg) };
    state.logs.push(item);
    if (state.logs.length > 100) state.logs.shift();
    saveLogs();
    var diag = document.getElementById('diag');
    if (diag && !diag.hidden) renderDiag();
  }

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify({
        settings: state.settings,
        characters: state.characters,
        chats: state.chats,
        currentId: state.currentId,
        wallet: {
          balance: state.wallet.balance,
          byChar: state.wallet.byChar,
          session: state.wallet.session
        }
      }));
    } catch (e) { console.warn('保存失败', e); }
  }
  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return;
      var d = JSON.parse(raw);
      if (d.settings) state.settings = Object.assign({}, state.settings, d.settings);
      if (Array.isArray(d.characters)) state.characters = d.characters;
      if (d.chats && typeof d.chats === 'object') state.chats = d.chats;
      if (d.currentId) state.currentId = d.currentId;
      if (d.wallet && typeof d.wallet === 'object') {
        state.wallet = {
          balance: (typeof d.wallet.balance === 'number') ? d.wallet.balance : state.settings.initialCredits,
          byChar: (d.wallet.byChar && typeof d.wallet.byChar === 'object') ? d.wallet.byChar : {},
          session: (d.wallet.session && typeof d.wallet.session === 'object') ? d.wallet.session : { spent: 0, rounds: 0 },
          live: { prompt: 0, completion: 0 }
        };
      }
    } catch (e) { console.warn('读取失败', e); }
  }

  function ensureChat(id) {
    if (!id) return;
    if (!state.chats[id] || state.chats[id].length === 0) {
      var c = getChar(id);
      state.chats[id] = c && c.firstMes ? [{ role: 'assistant', content: c.firstMes, reasoning: '' }] : [];
    }
  }

  function updateCreditButton() {
    var el = document.getElementById('credit-num');
    if (!el) return;
    el.textContent = fmtCredits(state.wallet.balance);
  }
  function renderCreditsBody() {
    var el = document.getElementById('credits-body');
    if (!el) return;
    var ss = state.wallet.session;
    var live = state.streaming ? state.wallet.live : null;
    var liveCost = live ? API.calcCost(null, live, state.settings.outputWeight) : 0;
    var html = '';
    html += '<div class="credits-row"><span class="k">当前余额</span><span class="v">' + state.wallet.balance.toLocaleString('en-US') + ' 积分</span></div>';
    html += '<div class="credits-row"><span class="k">本次消耗</span><span class="v' + (live ? ' credits-live' : '') + '">' + (live ? '约 ' + liveCost : '—') + '</span></div>';
    html += '<div class="credits-row"><span class="k">累计消耗</span><span class="v">' + ss.spent.toLocaleString('en-US') + ' 积分 · ' + ss.rounds + ' 轮</span></div>';
    html += '<div class="credits-sub">按角色统计</div>';
    state.characters.forEach(function (c) {
      var x = state.wallet.byChar[c.id] || { spent: 0, rounds: 0 };
      html += '<div class="credits-char"><span>' + escapeHtml(c.name) + '</span><span>' + x.spent.toLocaleString('en-US') + ' · ' + x.rounds + ' 轮</span></div>';
    });
    el.innerHTML = html;
  }
  function finalizeCredits(charId, usage, isEmpty) {
    if (isEmpty && !usage) {
      state.wallet.live = { prompt: 0, completion: 0 };
      updateCreditButton();
      if (state.showCredits) renderCreditsBody();
      return;
    }
    var cost = API.calcCost(usage, state.wallet.live, state.settings.outputWeight);
    state.wallet.balance -= cost;
    state.wallet.session.spent += cost;
    state.wallet.session.rounds += 1;
    if (!state.wallet.byChar[charId]) state.wallet.byChar[charId] = { spent: 0, rounds: 0 };
    state.wallet.byChar[charId].spent += cost;
    state.wallet.byChar[charId].rounds += 1;
    state.wallet.live = { prompt: 0, completion: 0 };
    save();
    updateCreditButton();
    if (state.showCredits) renderCreditsBody();
  }

  function renderDiag() {
    var meta = document.getElementById('diag-meta');
    var body = document.getElementById('diag-body');
    if (meta) {
      meta.textContent =
        '版本: ' + VERSION +
        ' | 在线: ' + (navigator.onLine ? '是' : '否') +
        ' | 模型: ' + state.settings.model +
        ' | API: ' + state.settings.baseUrl +
        ' | Key: ' + (state.settings.apiKey ? '已填(' + state.settings.apiKey.length + '字符)' : '未填') +
        ' | 余额: ' + state.wallet.balance +
        ' | 上下文: 轮' + state.settings.historyRounds + '/Token' + state.settings.contextTokens +
        ' | 描写: ' + state.settings.immersion;
    }
    if (body) {
      if (!state.logs.length) { body.innerHTML = '<div class="hint">暂无日志</div>'; return; }
      body.innerHTML = state.logs.map(function (l) {
        return '<div class="log-line' + (l.level === 'error' ? ' err' : '') + '">' +
          '<span class="log-t">' + escapeHtml(l.t) + '</span> ' +
          '<span class="log-l">' + escapeHtml(l.level) + '</span> ' +
          escapeHtml(l.msg) + '</div>';
      }).join('');
      body.scrollTop = body.scrollHeight;
    }
  }
  function copyDiag() {
    var lines = [];
    lines.push('[AI酒馆诊断信息]');
    lines.push('版本: ' + VERSION);
    lines.push('时间: ' + new Date().toISOString());
    lines.push('UA: ' + navigator.userAgent);
    lines.push('在线: ' + (navigator.onLine ? '是' : '否'));
    lines.push('API地址: ' + state.settings.baseUrl);
    lines.push('模型: ' + state.settings.model);
    lines.push('API Key: ' + (state.settings.apiKey ? '已填写(' + state.settings.apiKey.length + '字符)' : '未填写'));
    lines.push('上下文设置: 轮数=' + state.settings.historyRounds + ' Token=' + state.settings.contextTokens + ' 回复上限=' + state.settings.maxTokens + ' 描写=' + state.settings.immersion + ' 温度=' + state.settings.temperature);
    lines.push('余额: ' + state.wallet.balance + ' | 累计消耗: ' + state.wallet.session.spent + ' | 轮次: ' + state.wallet.session.rounds);
    lines.push('--- 日志 ---');
    state.logs.forEach(function (l) { lines.push('[' + l.t + '] [' + l.level + '] ' + l.msg); });
    var text = lines.join('\n');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { alert('已复制到剪贴板，请粘贴发给我'); })
      .catch(function () { window.prompt('复制以下诊断信息：', text); });
    } else {
      window.prompt('复制以下诊断信息：', text);
    }
  }

  function render() {
    var v = state.view;
    appEl.innerHTML =
      '<header>' +
        '<span class="title">🍺 AI 酒馆<span class="ver">' + VERSION + '</span></span>' +
        '<button data-action="nav" data-view="chat" class="' + (v === 'chat' ? 'active' : '') + '">对话</button>' +
        '<button data-action="nav" data-view="chars" class="' + (v === 'chars' ? 'active' : '') + '">角色</button>' +
        '<button data-action="nav" data-view="settings" class="' + (v === 'settings' ? 'active' : '') + '">设置</button>' +
        '<button data-action="credits">🪙 <span id="credit-num">' + fmtCredits(state.wallet.balance) + '</span></button>' +
        '<button data-action="diag">诊断</button>' +
      '</header>' +
      '<main id="main"></main>' +
      '<div id="diag" class="diag"' + (state.showDiag ? '' : ' hidden') + '>' +
        '<div class="diag-head"><span>诊断信息</span><button data-action="diag-close">关闭</button></div>' +
        '<pre id="diag-meta" class="diag-meta"></pre>' +
        '<div id="diag-body" class="diag-body"></div>' +
        '<div class="row">' +
          '<button class="primary" data-action="diag-copy">复制诊断信息</button>' +
          '<button data-action="diag-clear">清空日志</button>' +
        '</div>' +
      '</div>' +
      '<div id="credits" class="credits"' + (state.showCredits ? '' : ' hidden') + '>' +
        '<div class="credits-head"><span>积分</span><button data-action="credits-close">关闭</button></div>' +
        '<div id="credits-body" class="credits-body"></div>' +
        '<div class="row">' +
          '<input id="credit-recharge" type="number" placeholder="充值数量" style="flex:2;width:auto">' +
          '<button class="primary" data-action="credits-recharge">充值</button>' +
        '</div>' +
        '<div class="row"><button data-action="credits-reset">重置为初始值</button></div>' +
      '</div>';

    var main = document.getElementById('main');
    if (v === 'chat') { main.innerHTML = renderChatView(); renderChatMessages(); }
    else if (v === 'chars') { main.innerHTML = renderCharsView(); }
    else { main.innerHTML = renderSettingsView(); }

    if (state.showDiag) renderDiag();
    if (state.showCredits) renderCreditsBody();
    updateCreditButton();
  }

  function renderChatView() {
    var groups = {};
    state.characters.forEach(function (c) {
      var cat = c.category || '未分类';
      if (!groups[cat]) groups[cat] = [];
      groups[cat].push(c);
    });
    var options = '';
    Object.keys(groups).forEach(function (cat) {
      options += '<optgroup label="' + escapeHtml(cat) + '">';
      groups[cat].forEach(function (c) {
        options += '<option value="' + escapeHtml(c.id) + '"' + (c.id === state.currentId ? ' selected' : '') + '>' +
          escapeHtml((c.emoji || '✨') + ' ' + c.name) + '</option>';
      });
      options += '</optgroup>';
    });

    return '<div class="chat-view">' +
      '<div class="toolbar">' +
        '<select id="char-select">' + (options || '<option value="">（无角色）</option>') + '</select>' +
        '<button data-action="regen">重新生成</button>' +
        '<button data-action="clear">清空</button>' +
      '</div>' +
      '<div class="messages" id="messages"></div>' +
      '<div class="composer">' +
        '<textarea id="input" rows="2" placeholder="说点什么…"></textarea>' +
        '<button data-action="send" class="primary">发送</button>' +
        '<button data-action="stop" class="danger" style="display:none">停止</button>' +
      '</div>' +
    '</div>';
  }

  function bubbleNode(msg) {
    var wrap = document.createElement('div');
    wrap.className = 'msg ' + (msg.role === 'user' ? 'user' : 'assistant');
    var bubble = document.createElement('div');
    bubble.className = 'bubble';
    if (msg.role === 'assistant' && msg.reasoning) {
      var det = document.createElement('details');
      det.className = 'reasoning';
      if (!msg.content) det.open = true;
      var sum = document.createElement('summary');
      sum.textContent = '思考过程';
      var pre = document.createElement('div');
      pre.className = 'reason-text';
      pre.textContent = msg.reasoning;
      det.appendChild(sum);
      det.appendChild(pre);
      bubble.appendChild(det);
    }
    var c = document.createElement('div');
    c.className = 'content';
    c.textContent = msg.content || '';
    bubble.appendChild(c);
    wrap.appendChild(bubble);
    return wrap;
  }

  function renderChatMessages() {
    var list = document.getElementById('messages');
    if (!list) return;
    var msgs = state.chats[state.currentId] || [];
    list.innerHTML = '';
    msgs.forEach(function (m) { list.appendChild(bubbleNode(m)); });
    list.scrollTop = list.scrollHeight;
  }

  function getCategories() {
    var set = { '全部': true };
    state.characters.forEach(function (c) {
      set[c.category || '未分类'] = true;
    });
    return Object.keys(set);
  }

  function filteredChars() {
    var q = (state.searchQuery || '').trim().toLowerCase();
    return state.characters.filter(function (c) {
      if (state.charCategory !== '全部' && (c.category || '未分类') !== state.charCategory) return false;
      if (!q) return true;
      var hay = [c.name, c.tagline, c.description, c.category, (c.tags || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) !== -1;
    });
  }

  function coverHtml(c) {
    if (c.cover) {
      return '<img src="' + escapeHtml(c.cover) + '" alt="" onerror="this.style.display=\'none\'">';
    }
    return '<span class="char-cover-emoji">' + escapeHtml(c.emoji || '✨') + '</span>';
  }

  function renderCharCards() {
    var chars = filteredChars();
    if (!chars.length) {
      return '<div class="hint" style="grid-column:1/-1;padding:18px 4px;text-align:center">这个分类下还没有角色</div>';
    }
    return chars.map(function (c) {
      var rounds = (state.wallet.byChar[c.id] && state.wallet.byChar[c.id].rounds) || 0;
      var hotText = rounds > 0 ? ('🔥 ' + rounds + ' 轮') : '✨ 新卡';
      var tagsHtml = '';
      if (c.category && c.category !== '未分类') {
        tagsHtml += '<span class="tag cat">' + escapeHtml(c.category) + '</span>';
      }
      (c.tags || []).slice(0, 2).forEach(function (t) {
        tagsHtml += '<span class="tag">' + escapeHtml(t) + '</span>';
      });
      return '<div class="char-card" data-action="chat-char" data-id="' + escapeHtml(c.id) + '">' +
        '<div class="char-cover" style="background:' + coverGradient(c) + '">' +
          coverHtml(c) +
          '<span class="char-hot">' + hotText + '</span>' +
        '</div>' +
        '<div class="char-body">' +
          '<div class="char-title">' + escapeHtml(c.name) + '</div>' +
          '<div class="char-tagline">' + escapeHtml(c.tagline || c.description || '（暂无简介）') + '</div>' +
          '<div class="char-tags">' + tagsHtml + '</div>' +
          '<div class="char-foot">' +
            '<span><span class="char-avatar">' + escapeHtml(c.emoji || '✨') + '</span> ' +
              (c.relationship ? escapeHtml(c.relationship.slice(0, 8)) : '角色') + '</span>' +
            '<span class="char-ops">' +
              '<button data-action="edit-char" data-id="' + escapeHtml(c.id) + '">改</button>' +
              '<button class="danger" data-action="del-char" data-id="' + escapeHtml(c.id) + '">删</button>' +
            '</span>' +
          '</div>' +
        '</div>' +
      '</div>';
    }).join('');
  }

  function renderCharsView() {
    var cats = getCategories();
    var pills = cats.map(function (cat) {
      return '<button class="cat-pill' + (state.charCategory === cat ? ' active' : '') + '" data-action="cat-select" data-cat="' + escapeHtml(cat) + '">' + escapeHtml(cat) + '</button>';
    }).join('');

    var editing = state.editingId ? getChar(state.editingId) : null;
    var e = editing || {};
    function f(id, label, key, multiline, rows) {
      var v = escapeHtml(e[key] || '');
      if (multiline) return '<label>' + label + '<textarea id="' + id + '" rows="' + (rows || 2) + '">' + v + '</textarea></label>';
      return '<label>' + label + '<input id="' + id + '" value="' + v + '"></label>';
    }
    var tagsStr = Array.isArray(e.tags) ? e.tags.join(', ') : (e.tags || '');

    var formCard = '<details class="card fold-card" id="char-form-card"' + ((state.showCharForm || editing) ? ' open' : '') + '>' +
      '<summary>' + (editing ? '编辑角色' : '新建角色') + '</summary>' +
      '<div style="display:flex;flex-direction:column;gap:8px;margin-top:8px">' +
        f('c-name', '名称', 'name') +
        f('c-tag', '一句话简介', 'tagline') +
        '<div class="row">' +
          '<label style="flex:1">分类<input id="c-cat" value="' + escapeHtml(e.category || '') + '" placeholder="如：酒馆常客/都市/奇幻" list="cat-list"></label>' +
          '<label style="width:90px">图标<input id="c-emoji" value="' + escapeHtml(e.emoji || '🍺') + '" maxlength="4"></label>' +
        '</div>' +
        '<datalist id="cat-list">' + cats.filter(function (x) { return x !== '全部'; }).map(function (x) { return '<option value="' + escapeHtml(x) + '">'; }).join('') + '</datalist>' +
        '<label>标签（逗号分隔）<input id="c-tags" value="' + escapeHtml(tagsStr) + '" placeholder="老板娘, 成熟, 嘴硬心软"></label>' +
        '<label>封面图片 URL（可选，留空用渐变图标）<input id="c-cover" value="' + escapeHtml(e.cover || '') + '" placeholder="https://..."></label>' +
        f('c-appear', '外貌与体态', 'appearance', true, 2) +
        f('c-outfit', '当前穿着', 'outfit', true, 2) +
        f('c-desc', '背景与气质', 'description', true, 2) +
        f('c-pers', '性格', 'personality', true, 2) +
        f('c-speech', '说话方式', 'speechStyle', true, 2) +
        f('c-rel', '与玩家关系', 'relationship', true, 2) +
        f('c-scen', '场景', 'scenario', true, 2) +
        f('c-goals', '当前目标', 'goals', true, 2) +
        f('c-quirks', '小动作/习惯', 'quirks', true, 2) +
        f('c-emo', '情感与细节表现', 'emotionalDetails', true, 2) +
        f('c-bound', '行为边界', 'boundaries', true, 2) +
        f('c-first', '开场白', 'firstMes', true, 2) +
        f('c-example', '示例对话', 'mesExample', true, 3) +
        '<div class="row">' +
          '<button class="primary" data-action="save-char">' + (editing ? '保存修改' : '创建角色') + '</button>' +
          (editing ? '<button data-action="cancel-char">取消</button>' : '') +
        '</div>' +
      '</div>' +
    '</details>';

    var importCard = '<details class="card fold-card" id="import-card"' + (state.showImportForm ? ' open' : '') + '>' +
      '<summary>导入角色卡（JSON）</summary>' +
      '<div style="display:flex;flex-direction:column;gap:8px;margin-top:8px">' +
        '<textarea id="import-json" rows="4" placeholder="粘贴角色卡 JSON（单张或数组）"></textarea>' +
        '<div class="row">' +
          '<button class="primary" data-action="import">解析并导入</button>' +
          '<button data-action="import-clip">读剪贴板</button>' +
        '</div>' +
        '<p class="hint">支持 category / tags / emoji / cover 字段；旧卡自动归入「未分类」。</p>' +
      '</div>' +
    '</details>';

    return '<div class="panel">' +
      '<div class="gallery-bar">' +
        '<div class="cat-scroll">' + pills + '</div>' +
        '<div class="gallery-actions">' +
          '<input id="search-input" value="' + escapeHtml(state.searchQuery) + '" placeholder="搜索角色/标签/分类…">' +
          '<button data-action="toggle-new">+ 新建</button>' +
          '<button data-action="toggle-import">导入</button>' +
        '</div>' +
      '</div>' +
      formCard +
      importCard +
      '<div class="char-grid" id="char-grid">' + renderCharCards() + '</div>' +
    '</div>';
  }

  function renderSettingsView() {
    var s = state.settings;
    return '<div class="panel"><div class="card">' +
      '<div class="card-head">DeepSeek 设置</div>' +
      '<label>API Key<input id="s-key" type="password" value="' + escapeHtml(s.apiKey) + '" placeholder="sk-..."></label>' +
      '<label>API 地址<input id="s-base" value="' + escapeHtml(s.baseUrl) + '"></label>' +
      '<label>模型<select id="s-model">' +
        '<option value="deepseek-chat"' + (s.model === 'deepseek-chat' ? ' selected' : '') + '>deepseek-chat（V3，日常对话）</option>' +
        '<option value="deepseek-reasoner"' + (s.model === 'deepseek-reasoner' ? ' selected' : '') + '>deepseek-reasoner（R1，带思考过程）</option>' +
      '</select></label>' +
      '<label>上下文记忆轮数（0=不限）<input id="s-rounds" type="number" value="' + escapeHtml(s.historyRounds) + '"></label>' +
      '<label>上下文 Token 上限（0=不限）<input id="s-ctokens" type="number" value="' + escapeHtml(s.contextTokens) + '"></label>' +
      '<label>单次回复最大 Token<input id="s-maxtokens" type="number" value="' + escapeHtml(s.maxTokens) + '"></label>' +
      '<label>描写浓度<select id="s-immersion">' +
        '<option value="rich"' + (s.immersion === 'rich' ? ' selected' : '') + '>浓郁（沉浸细腻，默认）</option>' +
        '<option value="standard"' + (s.immersion === 'standard' ? ' selected' : '') + '>标准（均衡）</option>' +
        '<option value="concise"' + (s.immersion === 'concise' ? ' selected' : '') + '>克制（紧凑）</option>' +
      '</select></label>' +
      '<label>回复温度（R1 自动忽略）<input id="s-temp" type="number" step="0.1" value="' + escapeHtml(s.temperature) + '"></label>' +
      '<label>初始积分<input id="s-credits" type="number" value="' + escapeHtml(s.initialCredits) + '"></label>' +
      '<label>输出权重（1=输入输出同价）<input id="s-weight" type="number" step="0.5" value="' + escapeHtml(s.outputWeight) + '"></label>' +
      '<div class="row">' +
        '<button class="primary" data-action="save-settings">保存设置</button>' +
        '<button data-action="test">测试连接</button>' +
      '</div>' +
      '<div id="test-result" class="meta"></div>' +
      '<p class="hint">Key 只保存在本机浏览器 localStorage，仅用于向你填写的 API 地址发请求。</p>' +
    '</div></div>';
  }

  function testConnection() {
    var apiKey = val('s-key');
    var baseUrl = val('s-base') || 'https://api.deepseek.com';
    var model = val('s-model') || 'deepseek-chat';
    var out = document.getElementById('test-result');
    if (!out) return;
    if (!apiKey) { out.textContent = '请先填写 API Key'; return; }
    out.textContent = '测试中…';
    var url = baseUrl.replace(/\/+$/, '') + '/chat/completions';
    log('info', '测试连接 ' + url + ' | model=' + model);
    fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + apiKey },
      body: JSON.stringify({ model: model, messages: [{ role: 'user', content: 'ping' }], max_tokens: 8, stream: false })
    }).then(function (res) {
      return res.text().then(function (text) {
        if (res.ok) {
          out.textContent = '✅ 连接成功（HTTP ' + res.status + '）';
          log('info', '测试连接成功 HTTP ' + res.status);
        } else {
          var msg = text;
          try { var j = JSON.parse(text); msg = (j.error && (j.error.message || j.error)) || text; } catch (e) {}
          out.textContent = '❌ HTTP ' + res.status + '：' + msg;
          log('error', '测试连接失败 HTTP ' + res.status + ' ' + msg);
        }
      });
    }).catch(function (e) {
      out.textContent = '❌ 网络失败：' + (e && e.message ? e.message : e) + '（可能是 CORS、断网或地址错误）';
      log('error', '测试连接网络失败: ' + (e && e.message ? e.message : e));
    });
  }

  function setStreaming(v) {
    state.streaming = v;
    var sendBtn = document.querySelector('[data-action="send"]');
    var stopBtn = document.querySelector('[data-action="stop"]');
    var input = document.getElementById('input');
    if (sendBtn) sendBtn.style.display = v ? 'none' : '';
    if (stopBtn) stopBtn.style.display = v ? '' : 'none';
    if (input) input.disabled = v;
  }

  function send(text) {
    if (state.streaming) return;
    var content = String(text || '').trim();
    if (!content) return;
    var char = getChar(state.currentId);
    if (!char) { alert('请先选择或创建一个角色'); return; }
    if (!state.settings.apiKey) { alert('请先在设置页填写 API Key'); state.view = 'settings'; render(); return; }
    if (state.wallet.balance <= 0) { alert('积分不足，请点击顶部 🪙 充值或重置'); return; }
    ensureChat(char.id);
    state.chats[char.id].push({ role: 'user', content: content });
    save();
    renderChatMessages();
    var input = document.getElementById('input');
    if (input) input.value = '';
    generate();
  }

  function generate() {
    if (state.streaming) return;
    var char = getChar(state.currentId);
    if (!char) return;
    ensureChat(char.id);
    var msgs = state.chats[char.id];
    var apiMessages = API.buildContext(char, msgs, state.settings);
    if (!apiMessages.length || apiMessages[apiMessages.length - 1].role !== 'user') return;

    var assistant = { role: 'assistant', content: '', reasoning: '' };
    msgs.push(assistant);
    var list = document.getElementById('messages');
    var node = bubbleNode(assistant);
    list.appendChild(node);
    list.scrollTop = list.scrollHeight;

    state.wallet.live = { prompt: API.estimateMessagesTokens(apiMessages), completion: 0 };
    setStreaming(true);
    state.abort = new AbortController();
    var lastUsage = null;

    API.streamChat({
      apiKey: state.settings.apiKey,
      baseUrl: state.settings.baseUrl,
      model: state.settings.model,
      messages: apiMessages,
      maxTokens: state.settings.maxTokens,
      temperature: state.settings.temperature
    }, function (d) {
      if (d.usage) lastUsage = d.usage;
      if (d.reasoning) assistant.reasoning += d.reasoning;
      if (d.content) assistant.content += d.content;
      state.wallet.live.completion = API.estimateTokens(assistant.content + assistant.reasoning);
      updateCreditButton();
      if (state.showCredits) renderCreditsBody();
      var fresh = bubbleNode(assistant);
      list.replaceChild(fresh, node);
      node = fresh;
      list.scrollTop = list.scrollHeight;
    }, state.abort.signal, log).then(function () {
      setStreaming(false);
      state.abort = null;
      finalizeCredits(char.id, lastUsage, !assistant.content && !assistant.reasoning);
      renderChatMessages();
      save();
    }).catch(function (err) {
      setStreaming(false);
      state.abort = null;
      if (err && err.name === 'AbortError') {
        if (!assistant.content && !assistant.reasoning) {
          var idx = msgs.lastIndexOf(assistant);
          if (idx !== -1) msgs.splice(idx, 1);
        } else {
          finalizeCredits(char.id, null, false);
        }
      } else {
        assistant.content += (assistant.content ? '\n\n' : '') + '⚠️ ' + (err && err.message ? err.message : String(err));
        if (assistant.content || assistant.reasoning) finalizeCredits(char.id, null, false);
      }
      renderChatMessages();
      save();
    });
  }

  function regen() {
    if (state.streaming) return;
    var char = getChar(state.currentId);
    if (!char) return;
    ensureChat(char.id);
    var msgs = state.chats[char.id];
    if (!msgs.length) return;
    if (msgs[msgs.length - 1].role === 'assistant') msgs.pop();
    if (!msgs.length || msgs[msgs.length - 1].role !== 'user') {
      ensureChat(char.id);
      renderChatMessages();
      return;
    }
    save();
    renderChatMessages();
    generate();
  }

  function clearChat() {
    if (!state.currentId) return;
    if (!confirm('清空当前角色的对话记录？')) return;
    state.chats[state.currentId] = [];
    ensureChat(state.currentId);
    save();
    renderChatMessages();
  }

  function saveSettings() {
    var temp = numVal('s-temp', 1.1, true);
    if (temp < 0) temp = 0;
    if (temp > 2) temp = 2;
    state.settings = {
      apiKey: val('s-key'),
      baseUrl: val('s-base') || 'https://api.deepseek.com',
      model: val('s-model') || 'deepseek-chat',
      initialCredits: numVal('s-credits', 1000000, false),
      outputWeight: numVal('s-weight', 1, false),
      historyRounds: numVal('s-rounds', 60, true),
      contextTokens: numVal('s-ctokens', 32768, true),
      maxTokens: numVal('s-maxtokens', 2048, false),
      immersion: val('s-immersion') || 'rich',
      temperature: temp
    };
    save();
    alert('已保存');
  }

  function saveChar() {
    var name = val('c-name');
    if (!name) { alert('请填写角色名称'); return; }
    var data = normalizeCharMeta({
      name: name,
      tagline: val('c-tag'),
      category: val('c-cat') || '未分类',
      emoji: val('c-emoji') || '✨',
      tags: parseTags(val('c-tags')),
      cover: val('c-cover'),
      appearance: val('c-appear'),
      outfit: val('c-outfit'),
      description: val('c-desc'),
      personality: val('c-pers'),
      speechStyle: val('c-speech'),
      relationship: val('c-rel'),
      scenario: val('c-scen'),
      goals: val('c-goals'),
      quirks: val('c-quirks'),
      emotionalDetails: val('c-emo'),
      boundaries: val('c-bound'),
      firstMes: val('c-first'),
      mesExample: val('c-example'),
      updatedAt: Date.now()
    });
    if (state.editingId && getChar(state.editingId)) {
      var old = getChar(state.editingId);
      data.id = old.id;
      Object.assign(old, data);
    } else {
      var id = uid();
      data.id = id;
      state.characters.push(data);
      if (!state.currentId) state.currentId = id;
      ensureChat(id);
    }
    state.editingId = null;
    state.showCharForm = false;
    save();
    render();
  }

  function delChar(id) {
    var c = getChar(id);
    if (!c) return;
    if (!confirm('删除角色「' + c.name + '」及其对话记录？')) return;
    state.characters = state.characters.filter(function (x) { return x.id !== id; });
    delete state.chats[id];
    if (state.currentId === id) {
      state.currentId = state.characters.length ? state.characters[0].id : null;
      if (state.currentId) ensureChat(state.currentId);
    }
    if (state.editingId === id) state.editingId = null;
    save();
    render();
  }

  function normalizeCard(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var d = raw;
    if (raw.data && typeof raw.data === 'object') d = raw.data;
    var name = d.name || d.char_name || '';
    if (!name) return null;
    return normalizeCharMeta({
      name: name,
      tagline: d.tagline || '',
      category: d.category || d.group || d.group_name || '未分类',
      emoji: d.emoji || d.icon || '✨',
      tags: parseTags(d.tags || d.tag || ''),
      cover: d.cover || d.avatar || d.image || '',
      appearance: d.appearance || d.look || d.physical || '',
      outfit: d.outfit || d.clothing || d.clothes || d.currentOutfit || '',
      description: d.description || d.char_persona || '',
      personality: d.personality || '',
      speechStyle: d.speechStyle || d.speech_style || '',
      relationship: d.relationship || '',
      scenario: d.scenario || d.world_scenario || '',
      goals: d.goals || '',
      quirks: d.quirks || '',
      emotionalDetails: d.emotionalDetails || d.emotional_details || d.emotion || '',
      boundaries: d.boundaries || '',
      firstMes: d.firstMes || d.first_mes || d.greeting || '',
      mesExample: d.mesExample || d.mes_example || '',
      updatedAt: Date.now()
    });
  }
  function importCards(text) {
    var parsed;
    try { parsed = JSON.parse(text); } catch (e) { alert('JSON 解析失败：' + e.message); return; }
    var arr = Array.isArray(parsed) ? parsed : [parsed];
    var imported = 0, skipped = 0;
    arr.forEach(function (raw) {
      var card = normalizeCard(raw);
      if (!card) { skipped++; return; }
      var existing = null;
      for (var i = 0; i < state.characters.length; i++) {
        if (state.characters[i].name === card.name) { existing = state.characters[i]; break; }
      }
      if (existing) {
        if (!confirm('已存在同名角色「' + card.name + '」，覆盖吗？')) { skipped++; return; }
        card.id = existing.id;
        Object.assign(existing, card);
      } else {
        card.id = uid();
        state.characters.push(card);
        ensureChat(card.id);
        if (!state.currentId) state.currentId = card.id;
      }
      imported++;
    });
    save();
    state.showImportForm = false;
    alert('导入完成：成功 ' + imported + '，跳过 ' + skipped);
    render();
  }

  function syncCharGrid() {
    var grid = document.getElementById('char-grid');
    if (grid) grid.innerHTML = renderCharCards();
  }

  appEl.addEventListener('click', function (e) {
    var t = e.target.closest('[data-action]');
    if (!t) return;
    var a = t.dataset.action;

    if (a === 'nav') { state.view = t.dataset.view; render(); }
    else if (a === 'send') { send(val('input')); }
    else if (a === 'stop') { if (state.abort) state.abort.abort(); }
    else if (a === 'regen') { regen(); }
    else if (a === 'clear') { clearChat(); }
    else if (a === 'save-settings') { saveSettings(); }
    else if (a === 'test') { testConnection(); }
    else if (a === 'save-char') { saveChar(); }
    else if (a === 'edit-char') {
      e.stopPropagation();
      state.editingId = t.dataset.id;
      state.showCharForm = true;
      render();
    }
    else if (a === 'cancel-char') {
      state.editingId = null;
      state.showCharForm = false;
      render();
    }
    else if (a === 'del-char') {
      e.stopPropagation();
      delChar(t.dataset.id);
    }
    else if (a === 'chat-char') {
      state.currentId = t.dataset.id;
      ensureChat(state.currentId);
      save();
      state.view = 'chat';
      render();
    }
    else if (a === 'cat-select') {
      state.charCategory = t.dataset.cat;
      render();
    }
    else if (a === 'toggle-new') {
      state.showCharForm = !state.showCharForm;
      state.editingId = null;
      render();
      var fc = document.getElementById('char-form-card');
      if (fc && state.showCharForm) fc.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    else if (a === 'toggle-import') {
      state.showImportForm = !state.showImportForm;
      render();
      var ic = document.getElementById('import-card');
      if (ic && state.showImportForm) ic.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    else if (a === 'diag') {
      state.showDiag = !state.showDiag;
      var d = document.getElementById('diag');
      if (d) { d.hidden = !state.showDiag; if (state.showDiag) renderDiag(); }
    }
    else if (a === 'diag-close') { state.showDiag = false; var d2 = document.getElementById('diag'); if (d2) d2.hidden = true; }
    else if (a === 'diag-copy') { copyDiag(); }
    else if (a === 'diag-clear') { state.logs = []; saveLogs(); renderDiag(); }
    else if (a === 'credits') {
      state.showCredits = true;
      var c = document.getElementById('credits');
      if (c) { c.hidden = false; renderCreditsBody(); }
    }
    else if (a === 'credits-close') {
      state.showCredits = false;
      var c2 = document.getElementById('credits');
      if (c2) c2.hidden = true;
    }
    else if (a === 'credits-recharge') {
      var amt = parseFloat(val('credit-recharge'));
      if (isNaN(amt) || amt <= 0) { alert('请输入有效数量'); return; }
      state.wallet.balance += Math.round(amt);
      save();
      updateCreditButton();
      renderCreditsBody();
      var inp = document.getElementById('credit-recharge');
      if (inp) inp.value = '';
    }
    else if (a === 'credits-reset') {
      if (!confirm('重置余额为初始值并清空统计？')) return;
      state.wallet.balance = state.settings.initialCredits;
      state.wallet.byChar = {};
      state.wallet.session = { spent: 0, rounds: 0 };
      state.wallet.live = { prompt: 0, completion: 0 };
      save();
      updateCreditButton();
      renderCreditsBody();
    }
    else if (a === 'import') { importCards(val('import-json')); }
    else if (a === 'import-clip') {
      if (navigator.clipboard && navigator.clipboard.readText) {
        navigator.clipboard.readText().then(function (text) {
          var ta = document.getElementById('import-json');
          if (ta) ta.value = text;
        }).catch(function () { alert('读取剪贴板失败，请手动粘贴到文本框'); });
      } else {
        alert('当前浏览器不支持自动读剪贴板，请手动粘贴');
      }
    }
  });

  appEl.addEventListener('input', function (e) {
    if (e.target.id === 'search-input') {
      state.searchQuery = e.target.value;
      syncCharGrid();
    }
  });

  appEl.addEventListener('change', function (e) {
    if (e.target.id === 'char-select') {
      state.currentId = e.target.value || null;
      if (state.currentId) ensureChat(state.currentId);
      save();
      render();
    }
  });

  appEl.addEventListener('keydown', function (e) {
    if (e.target.id === 'input' && e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      send(val('input'));
    }
  });

  function init() {
    load();
    loadLogs();
    if (!state.characters.length) {
      state.characters = [Object.assign({}, DEFAULT_CHAR)];
    }
    state.characters.forEach(function (c) {
      normalizeCharMeta(c);
      if (c.id === 'default-ailin' && !c.appearance && !c.outfit) {
        c.appearance = DEFAULT_CHAR.appearance;
        c.outfit = DEFAULT_CHAR.outfit;
        c.category = DEFAULT_CHAR.category;
        c.tags = DEFAULT_CHAR.tags.slice();
        c.emoji = DEFAULT_CHAR.emoji;
      }
    });
    if (!state.currentId || !getChar(state.currentId)) {
      state.currentId = state.characters[0].id;
    }
    ensureChat(state.currentId);
    save();

    window.addEventListener('error', function (e) {
      log('error', 'JS错误: ' + (e.message || '未知') + ' @ ' + (e.filename || '') + ':' + (e.lineno || ''));
    });
    window.addEventListener('unhandledrejection', function (e) {
      var r = e.reason;
      log('error', '未处理Promise: ' + (r && r.message ? r.message : String(r)));
    });

    render();
  }
  init();
})();
