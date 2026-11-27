/*!
 * ac-celebration 结果弹窗
 *
 * 由本插件覆盖的两个模板引入，生效在：
 *   - 评测记录详情页（templates/record_detail_status.html）
 *   - 题目页 / 作业与比赛里的题目页（templates/partials/problem_sidebar.html）——
 *     这条记录通道也会推真正的提交，所以提交后在题目页就能即时弹。
 *
 * 唯一排除的是草稿本的「运行 / 自测」：自测在服务端只是 record.add(..., { input, type:'pretest' })，
 * 判题机拿填的输入跑一遍程序，**没有期望输出可比**，状态恒为 Accepted，
 * 弹庆祝窗等于替用户判了个假「正确」。样例判定交给 theme-azure 的顶栏提示。
 *
 * 弹窗视觉参考 scfstu / 洛谷：
 *   白卡 + 状态色（通过=绿 / 错误=红 / 超时=琥珀）+ 大号英文结论
 *   + 中文副标题 + 统计条（得分/测试点/用时/内存）+ 逐测试点芯片 + 胶囊按钮。
 *
 * 数据从哪来：
 *   - 记录页的 socket 只推 { status, status_html, summary_html }，没有逐点数据，
 *     所以在状态变成最终态之后，回头调一次 /ac-popup/record/:rid（本插件提供的只读接口）拿 testCases；
 *   - 题目页的 socket 推的是整条记录，能直接用；拿不到就同样走接口。
 */
(function () {
  'use strict';

  // 模板里可能被重复插入（记录页 socket 更新时会整体替换 #status），这里保证只装一次
  if (window.__acPopupInstalled) return;

  // 注意：layout/html5.html 里是 `window.UiContext = '<json 字符串>'`，
  // 也就是说它是个字符串而不是对象，必须自己 parse 一次。
  function readCtx(raw) {
    if (!raw) return {};
    if (typeof raw === 'object') return raw;
    try { return JSON.parse(raw) || {}; } catch (e) { return {}; }
  }
  var UI = readCtx(window.UiContext);
  var USER = readCtx(window.UserContext);
  var DURATION = Number(UI.acImgDuration) > 0 ? Number(UI.acImgDuration) : 3500;
  var IMG_URL = UI.acImgUrl || '/ac-congrats.webp';
  var SHOW_IN_CONTEST = UI.showInContest !== false;
  var ZERO_CONTEST = '000000000000000000000000';
  /** 页面打开时，「刚刚评测完」的判定窗口（毫秒）：超过这个时间的旧记录不再补弹 */
  var FRESH_MS = 3 * 60 * 1000;
  var CHECK_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"'
    + ' stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 12.5l5 5 10-11"/></svg>';

  /** 单个测试点的图标 */
  var CASE_EMOJI = {
    1: '👍', // Accepted
    2: '🐸', // Wrong Answer
    3: '⏰', // Time Limit Exceeded
    4: '🧠', // Memory Limit Exceeded
    5: '📢', // Output Limit Exceeded
    6: '💥', // Runtime Error
    7: '🔧', // Compile Error
    8: '⚠️', // System Error
    9: '🚫', // Canceled
    10: '❓', // Etc
    11: '😈', // Hacked
    20: '⏳',
    21: '⏳',
    22: '⏳',
    30: '💤', // Ignored
    31: '📐', // Format Error
    32: '😈',
    33: '🙈',
  };
  var CASE_NAME = {
    1: '答案正确', 2: '答案错误', 3: '运行超时', 4: '超出内存', 5: '输出超限',
    6: '运行时错误', 7: '编译错误', 8: '系统错误', 9: '已取消', 10: '未知错误',
    11: '数据被攻击', 20: '评测中', 21: '编译中', 22: '等待拉取',
    30: '已忽略', 31: '格式错误', 32: 'Hack 成功', 33: 'Hack 失败',
  };
  /** 测试点格子里的短码（AC / WA / TLE …），和主流 OJ 一致 */
  var CASE_SHORT = {
    1: 'AC', 2: 'WA', 3: 'TLE', 4: 'MLE', 5: 'OLE', 6: 'RE', 7: 'CE', 8: 'SE',
    9: 'CAN', 10: 'UKE', 11: 'HK', 30: 'IGN', 31: 'FE', 32: 'HK+', 33: 'HK-',
  };
  /** 整体结论的英文名（与洛谷一致，用大写开头） */
  var STATUS_EN = {
    0: 'Waiting', 1: 'Accepted', 2: 'Wrong Answer', 3: 'Time Exceeded',
    4: 'Memory Exceeded', 5: 'Output Exceeded', 6: 'Runtime Error',
    7: 'Compile Error', 8: 'System Error', 9: 'Cancelled', 10: 'Unknown Error',
    11: 'Hacked', 20: 'Running', 21: 'Compiling', 22: 'Fetched',
    30: 'Ignored', 31: 'Format Error', 32: 'Hack Successful', 33: 'Hack Unsuccessful',
  };
  var STATUS_TONE = {
    1: 'ok', 2: 'err', 3: 'warn', 4: 'warn', 5: 'warn', 6: 'err', 7: 'err',
    8: 'err', 9: 'muted', 10: 'err', 11: 'err', 30: 'muted', 31: 'muted',
    32: 'ok', 33: 'err',
  };
  var STATUS_HINT = {
    1: '全部测试点通过', 2: '答案与标准输出不一致', 3: '程序运行超过了时间限制',
    4: '程序使用的内存超过了限制', 5: '输出内容超过了限制', 6: '程序运行时发生错误',
    7: '代码编译失败，请检查语法', 8: '评测系统内部错误，请稍后重试', 9: '评测已取消',
    10: '未知的评测结果', 11: '数据被攻击', 30: '该记录已被忽略', 31: '输出格式不符合要求',
    32: 'Hack 成功', 33: 'Hack 失败', 20: '正在评测，请稍候', 21: '正在编译，请稍候',
    22: '等待拉取评测数据',
  };

  var MASK = null;
  var HIDE_TIMER = null;
  var DEADLINE = 0;
  var REMAIN = DURATION;

  function emojiOf(status) { return CASE_EMOJI[status] || '❓'; }
  function nameOf(status) { return CASE_NAME[status] || ('状态 ' + status); }
  function toneOf(status) { return STATUS_TONE[status] || 'muted'; }
  function enOf(status) { return STATUS_EN[status] || 'Judge Result'; }
  /** 是不是最终态（0 等待 / 20 评测中 / 21 编译中 / 22 等待拉取 都不算） */
  function isFinal(status) {
    return typeof status === 'number' && status !== 0 && status !== 20 && status !== 21 && status !== 22;
  }
  function contestBlocked(rdoc) {
    if (!rdoc || !rdoc.contest) return false;
    var c = String(rdoc.contest);
    if (c === ZERO_CONTEST) return false;
    return !SHOW_IN_CONTEST;
  }
  function isMine(rdoc) {
    if (!rdoc) return false;
    var me = USER._id;
    if (me === undefined || me === null) return true; // 拿不到用户信息就不拦
    return Number(rdoc.uid) === Number(me);
  }

  /** 12.34 ms / 1.23 s */
  function fmtTime(ms) {
    var t = Number(ms);
    if (!isFinite(t) || t <= 0) return '';
    if (t >= 1000) return (t / 1000).toFixed(2) + ' s';
    return Math.round(t) + ' ms';
  }
  /** Hydro 里 memory 的单位是 KiB */
  function fmtMem(kib) {
    var n = Number(kib);
    if (!isFinite(n) || n <= 0) return '';
    if (n >= 1024 * 1024) return (n / 1024 / 1024).toFixed(2) + ' GiB';
    if (n >= 1024) return (n / 1024).toFixed(2) + ' MiB';
    return Math.round(n) + ' KiB';
  }
  /** 测试点格子里的紧凑写法：2ms / 3.32MB（和 scfstu 一致） */
  function fmtMsShort(ms) {
    var t = Number(ms);
    if (!isFinite(t) || t <= 0) return '';
    return t >= 1000 ? (t / 1000).toFixed(2) + 's' : Math.round(t) + 'ms';
  }
  function fmtMemShort(kib) {
    var n = Number(kib);
    if (!isFinite(n) || n <= 0) return '';
    return n >= 1024 ? (n / 1024).toFixed(2) + 'MB' : Math.round(n) + 'KB';
  }
  function recordUrl(rid, domainId) {
    var id = encodeURIComponent(rid);
    return domainId && domainId !== 'system' ? '/d/' + encodeURIComponent(domainId) + '/record/' + id : '/record/' + id;
  }

  // ------------------------------------------------------------------ 弹窗

  function ensureDom() {
    if (MASK && document.body.contains(MASK)) return MASK;
    MASK = document.createElement('div');
    MASK.className = 'acp-mask';
    MASK.innerHTML = ''
      + '<div class="acp-card" role="dialog" aria-modal="true" aria-labelledby="acp-title">'
      + '  <button type="button" class="acp-x" aria-label="关闭">&times;</button>'
      + '  <div class="acp-hero">'
      + '    <div class="acp-visual"></div>'
      + '    <div class="acp-badge"></div>'
      + '    <h2 class="acp-title" id="acp-title"></h2>'
      + '    <p class="acp-sub"></p>'
      + '  </div>'
      + '  <div class="acp-stats"></div>'
      + '  <div class="acp-cases"></div>'
      + '  <div class="acp-actions"></div>'
      + '  <div class="acp-timer"><i></i></div>'
      + '</div>';
    MASK.addEventListener('click', function (e) {
      var t = e.target;
      if (t === MASK || (t && t.classList && (t.classList.contains('acp-close') || t.classList.contains('acp-x')))) hide();
    });
    var card = MASK.querySelector('.acp-card');
    card.addEventListener('mouseenter', pause);
    card.addEventListener('mouseleave', resume);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && MASK.classList.contains('is-on')) hide();
    });
    document.body.appendChild(MASK);
    return MASK;
  }

  function hide() {
    if (HIDE_TIMER) { clearTimeout(HIDE_TIMER); HIDE_TIMER = null; }
    if (MASK) MASK.classList.remove('is-on', 'is-paused');
  }

  function armTimer(ms) {
    if (HIDE_TIMER) clearTimeout(HIDE_TIMER);
    REMAIN = ms;
    DEADLINE = Date.now() + ms;
    HIDE_TIMER = setTimeout(hide, ms);
  }
  function pause() {
    if (!MASK || !MASK.classList.contains('is-on') || !HIDE_TIMER) return;
    clearTimeout(HIDE_TIMER);
    HIDE_TIMER = null;
    REMAIN = Math.max(600, DEADLINE - Date.now());
    MASK.classList.add('is-paused');
  }
  function resume() {
    if (!MASK || !MASK.classList.contains('is-on') || !MASK.classList.contains('is-paused')) return;
    MASK.classList.remove('is-paused');
    armTimer(REMAIN);
  }

  function statCell(value, label) {
    var el = document.createElement('div');
    el.className = 'acp-stat';
    var b = document.createElement('b');
    b.textContent = value;
    var s = document.createElement('span');
    s.textContent = label;
    el.appendChild(b);
    el.appendChild(s);
    return el;
  }

  function setBadge(badge, status) {
    badge.className = 'acp-badge' + (status === 1 ? '' : ' acp-badge--emoji');
    badge.innerHTML = status === 1 ? CHECK_SVG : emojiOf(status);
  }

  function setVisual(visual, status) {
    visual.innerHTML = '';
    if (status !== 1 || !IMG_URL) return;
    var img = document.createElement('img');
    img.className = 'acp-img';
    img.alt = 'AC';
    img.src = IMG_URL;
    img.onerror = function () {
      if (img.parentNode) img.parentNode.removeChild(img);
    };
    visual.appendChild(img);
  }

  function render(data) {
    var box = ensureDom();
    var status = Number(data.status);
    var cases = Array.isArray(data.testCases) ? data.testCases : [];
    var pass = cases.filter(function (c) { return Number(c.status) === 1; }).length;
    var total = cases.length;

    var maxTime = 0;
    var maxMem = 0;
    cases.forEach(function (c) {
      var t = Number(c.time) || 0;
      var m = Number(c.memory) || 0;
      if (t > maxTime) maxTime = t;
      if (m > maxMem) maxMem = m;
    });

    var card = box.querySelector('.acp-card');
    card.setAttribute('data-tone', toneOf(status));

    // 大图 / 大图标
    setVisual(box.querySelector('.acp-visual'), status);
    setBadge(box.querySelector('.acp-badge'), status);

    // 标题与小结
    var allPass = total > 0 && pass === total;
    box.querySelector('.acp-title').textContent = enOf(status);
    var sub = allPass
      ? total + ' 个测试点全部通过'
      : (total > 0 ? '通过 ' + pass + ' / ' + total + ' 个测试点' : (STATUS_HINT[status] || ''));
    if (!allPass && total > 0 && STATUS_HINT[status]) sub += ' · ' + STATUS_HINT[status];
    box.querySelector('.acp-sub').textContent = sub;

    // 统计条
    var stats = box.querySelector('.acp-stats');
    stats.innerHTML = '';
    var hasScore = typeof data.score === 'number' && (total > 0 || data.score > 0);
    if (hasScore) stats.appendChild(statCell(String(data.score || 0), '得分'));
    if (total > 0) stats.appendChild(statCell(pass + ' / ' + total, '测试点'));
    if (maxTime > 0) stats.appendChild(statCell(fmtTime(maxTime), '最大用时'));
    if (maxMem > 0) stats.appendChild(statCell(fmtMem(maxMem), '最大内存'));

    // 逐个测试点
    var casesBox = box.querySelector('.acp-cases');
    casesBox.innerHTML = '';
    if (total > 0) {
      var head = document.createElement('div');
      head.className = 'acp-cases__title';
      head.innerHTML = '<span>测试点</span><em>通过 ' + pass + ' / ' + total + '</em>';
      casesBox.appendChild(head);

      var row = document.createElement('div');
      row.className = 'acp-cases__row';
      cases.forEach(function (c, i) {
        var st = Number(c.status);
        var idx = c.id != null ? Number(c.id) + 1 : i + 1;
        var span = document.createElement('span');
        span.className = 'acp-case' + (st === 1 ? '' : ' is-fail');

        var no = document.createElement('em');
        no.className = 'acp-case__no';
        no.textContent = '#' + idx;

        var verdict = document.createElement('b');
        verdict.className = 'acp-case__verdict';
        verdict.textContent = CASE_SHORT[st] || '?';

        var meta = document.createElement('span');
        meta.className = 'acp-case__meta';
        var parts = [fmtMsShort(c.time), fmtMemShort(c.memory)].filter(function (x) { return x; });
        meta.textContent = parts.length ? parts.join('/') : '--';

        span.appendChild(no);
        span.appendChild(verdict);
        span.appendChild(meta);

        if (st !== 1) {
          var err = document.createElement('span');
          err.className = 'acp-case__err';
          err.textContent = c.message ? String(c.message).split('\n')[0] : '答案错误';
          span.appendChild(err);
        }

        var tip = ['#' + idx, nameOf(st)];
        if (c.message) tip.push(String(c.message).split('\n')[0]);
        span.title = tip.join(' · ');
        row.appendChild(span);
      });
      casesBox.appendChild(row);
    }

    // 按钮：记录页上「查看评测详情」= 关掉弹窗；题目页上「查看记录」= 跳到记录
    var actions = box.querySelector('.acp-actions');
    actions.innerHTML = '';
    var rid = data._id ? String(data._id) : '';
    var samePage = !!(rid && UI.rdoc && String(UI.rdoc._id) === rid);
    if (samePage) {
      var okBtn = document.createElement('button');
      okBtn.type = 'button';
      okBtn.className = 'acp-btn acp-btn--primary';
      okBtn.textContent = '查看评测详情';
      okBtn.addEventListener('click', hide);
      actions.appendChild(okBtn);
    } else {
      if (rid) {
        var link = document.createElement('a');
        link.className = 'acp-btn acp-btn--primary';
        link.href = recordUrl(rid, data.domainId);
        link.textContent = '查看记录';
        actions.appendChild(link);
      }
      var closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'acp-btn acp-btn--ghost';
      closeBtn.textContent = '关闭';
      closeBtn.addEventListener('click', hide);
      actions.appendChild(closeBtn);
    }

    // 倒计时条重新开始（先清掉上一次的动画，再设时长，顺序不能反：animation 简写会重置 duration）
    var bar = box.querySelector('.acp-timer i');
    bar.style.animation = 'none';
    void bar.offsetWidth;
    bar.style.animation = '';
    bar.style.animationDuration = DURATION + 'ms';

    return box;
  }

  function show(data) {
    var box = render(data);
    box.classList.add('is-on');
    box.classList.remove('is-paused');
    armTimer(DURATION);
  }

  // -------------------------------------------------------------- 取数 / socket

  /** 取一条记录的 { status, score, testCases } */
  function fetchRecord(rid) {
    return fetch('/ac-popup/record/' + encodeURIComponent(rid) + '?t=' + Date.now(), {
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    }).then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; });
  }

  function openSocket(path) {
    if (typeof WebSocket !== 'function' || !path) return null;
    try {
      // ui-default 自己也是这么拼的：ws_prefix 通常是 '/'，相对地址由浏览器按当前协议解析
      return new WebSocket(String(UI.ws_prefix || '/') + String(path));
    } catch (e) {
      return null;
    }
  }

  function popupFor(rdoc, rid, status) {
    return fetchRecord(rid).then(function (data) {
      if (!data) data = { _id: rid, status: status, testCases: (rdoc && rdoc.testCases) || [], score: rdoc && rdoc.score };
      if (contestBlocked(data)) return;
      show(data);
    });
  }

  /** 评测记录详情页：socket 推 { status, status_html, summary_html } */
  function wireRecordPage() {
    maybeShowOnLoad();
    if (!UI.socketUrl) return;
    var rdoc = UI.rdoc || null;
    var rid = (rdoc && rdoc._id) ? String(rdoc._id) : null;
    if (!rid) {
      var m = /(?:^|[?&])rid=([^&]+)/.exec(String(UI.socketUrl));
      rid = m ? decodeURIComponent(m[1]) : null;
    }
    if (!rid) return;
    if (!isMine(rdoc)) return;

    var sock = openSocket(UI.socketUrl);
    if (!sock) return;
    var prev = (rdoc && typeof rdoc.status === 'number') ? rdoc.status : null;
    sock.onmessage = function (ev) {
      var msg = null;
      try { msg = JSON.parse(ev.data); } catch (e) { return; }
      if (!msg || typeof msg.status !== 'number') return;
      var st = msg.status;
      if (prev !== null && st === prev) return;
      prev = st;
      if (!isFinal(st)) return;
      if (contestBlocked(rdoc)) return;
      popupFor(rdoc, rid, st);
    };
  }

  /**
   * 打开页面时如果这条记录「刚刚」才评测完，也弹一次。
   *
   * 为什么需要：本站的评测很快（提交到出结果常常不到两秒），而交完卷页面是直接跳到
   * 记录详情页的，等页面渲染出来时状态早就是最终态了 —— 只靠 socket 等「状态变化」
   * 几乎永远等不到。所以这里补一条：judgeAt 在最近 FRESH_MS 以内、并且这条记录在本机
   * 还没弹过，就补弹一次（用 localStorage 按 rid 记，重开页面不会重复弹）。
   */
  function maybeShowOnLoad() {
    var rdoc = UI.rdoc;
    if (!rdoc || typeof rdoc.status !== 'number') return;
    if (!isFinal(rdoc.status)) return;
    if (!isMine(rdoc) || contestBlocked(rdoc)) return;
    var at = rdoc.judgeAt ? Date.parse(rdoc.judgeAt) : 0;
    if (!at || (Date.now() - at) > FRESH_MS) return;
    var rid = String(rdoc._id || '');
    if (!rid) return;
    var key = 'acp.shown.' + rid;
    try {
      if (window.localStorage.getItem(key)) return;
      window.localStorage.setItem(key, '1');
      // 顺手清掉很久以前的记录，别把 localStorage 撑满
      for (var i = window.localStorage.length - 1; i >= 0; i--) {
        var k = window.localStorage.key(i);
        if (k && k.indexOf('acp.shown.') === 0 && k !== key) window.localStorage.removeItem(k);
      }
    } catch (e) { /* 隐私模式写不进去就每次都弹，也能接受 */ }
    show({ _id: rid, status: rdoc.status, score: rdoc.score, testCases: rdoc.testCases || [], domainId: rdoc.domainId });
  }

  /**
   * 题目页（含草稿本）：这条 socket 推的是本题的所有最终记录 ——
   * 既有「运行/自测」，也有真正的「提交」。
   * 自测不能弹（判题机没有期望输出可比，状态恒 Accepted，弹出来就是假判对，
   * 样例判定交给 theme-azure 顶栏），只有真正的提交才弹。
   */
  function wireProblemPage() {
    if (!UI.pretestConnUrl) return;
    var sock = openSocket(UI.pretestConnUrl);
    if (!sock) return;
    var prevStatus = {};
    sock.onmessage = function (ev) {
      if (ev.data === 'ping') return;
      var msg = null;
      try { msg = JSON.parse(ev.data); } catch (e) { return; }
      var rdoc = msg && (msg.rdoc || msg);
      if (!rdoc || !rdoc._id || typeof rdoc.status !== 'number') return;
      var rid = String(rdoc._id);
      var st = rdoc.status;
      var prev = prevStatus[rid];
      prevStatus[rid] = st;
      if (prev === st) return;
      if (!isFinal(st)) return;
      if (contestBlocked(rdoc)) return;
      if (!isMine(rdoc)) return;
      if (rid === pretestRid()) return;
      popupFor(rdoc, rid, st);
    };
  }

  /** 草稿本 store 里当前那次自测的 rid；拿不到就当不是自测 */
  function pretestRid() {
    try {
      var state = window.store && window.store.getState && window.store.getState();
      var rid = state && state.pretest && state.pretest.rid;
      return rid ? String(rid) : '';
    } catch (e) { return ''; }
  }

  function boot() {
    try { wireRecordPage(); } catch (e) { /* ignore */ }
    try { wireProblemPage(); } catch (e) { /* ignore */ }
  }

  window.__acPopupInstalled = true;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  /* 排查用的小工具：可在控制台手动弹一次，看看图标映射对不对 */
  window.__acPopup = {
    show: show,
    hide: hide,
    fetchRecord: fetchRecord,
    emojiMap: CASE_EMOJI,
    nameMap: CASE_NAME,
    statusEn: STATUS_EN,
  };
}());
