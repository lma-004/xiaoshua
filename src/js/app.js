/* app.js —— 界面与交互主逻辑 */
(function () {
  'use strict';

  const C = window.Core;
  const U = window.UI;
  const esc = U.esc;

  const app = {
    info: null,
    bank: { questions: [], files: [], errors: [], bankDir: '' },
    questions: [],          // 当前场景的题目池（界面各处只用这个）
    scene: 'kaoyan',        // 当前场景 id
    qmap: new Map(),
    state: null,
    route: 'home',
    practice: null,
    exam: null,
    report: null,
    timer: null,
    ai: { config: null, hasKey: false },
    setup: { subjects: [], chapters: [], count: 20, order: 'random', scope: 'all', year: '' },
    bankText: '',
    packWizard: { step: 0 },
    bootError: null
  };

  const NAV = [
    { group: '学习' },
    { key: 'home', label: '首页', ico: '⌂' },
    { key: 'review', label: '今日复习', ico: '↻', badge: () => C.computeStats(app.state, app.questions).reviewTotal },
    { key: 'practice', label: '章节练习', ico: '✎' },
    { key: 'exam', label: '模拟考试', ico: '⏱' },
    { key: 'wrong', label: '错题本', ico: '✗', badge: () => Object.keys(app.state.wrong || {}).length },
    { key: 'fav', label: '收藏', ico: '★', badge: () => Object.keys(app.state.fav || {}).length },
    { key: 'search', label: '全局搜索', ico: '⌕' },
    { group: '数据与设置' },
    { key: 'stats', label: '学习统计', ico: '▤' },
    { key: 'bank', label: '题库管理', ico: '▦' },
    { key: 'settings', label: '设置', ico: '⚙' }
  ];

  /* ================= 启动 ================= */

  async function init() {
    bindEvents();
    try {
      if (!Store.available) throw new Error('请在 Electron 窗口中运行（npm start），不要直接用浏览器打开 index.html');
      app.info = await Store.info();
      app.state = await Store.loadState();
      await reloadBank();
      await loadAiConfig();
      await loadAiUsage();
    } catch (e) {
      app.bootError = e.message;
      app.state = C.ensureState({});
    }
    renderNav();
    go('home');
    if (window.Ai) {
      Ai.mount({ getContext: aiContext, openSettings: () => go('settings') });
      Ai.setVisible(false);
    }
  }

  async function loadAiConfig() {
    try {
      const r = await Store.aiGetConfig();
      app.ai = { config: (r && r.config) || null, hasKey: !!(r && r.hasKey) };
    } catch (e) {
      app.ai = { config: null, hasKey: false };
    }
  }

  /** AI 用量账本（今日 / 累计的 token 与花费） */
  async function loadAiUsage() {
    if (!Store.aiUsageGet) { app.aiUsage = null; return; }
    try {
      const r = await Store.aiUsageGet();
      app.aiUsage = (r && r.ok) ? r : null;
    } catch (e) {
      app.aiUsage = null;
    }
  }

  /** 给 AI 小助手的上下文：当前这道题 + 我选了什么 + 是否已判定 */
  function aiContext() {
    if (app.route === 'practice' && app.practice && !app.practice.finished) {
      const q = curQ();
      if (!q) return null;
      const a = app.practice.answers[q.id] || {};
      return { question: q, picked: a.choice || [], judged: app.practice.judged[q.id] || null };
    }
    if (app.route === 'exam' && app.exam) {
      const item = app.exam.items[app.exam.idx];
      const q = item && app.qmap.get(item.qid);
      if (!q) return null;
      const a = app.exam.answers[q.id] || {};
      return { question: q, picked: a.choice || [], judged: null };
    }
    return null;
  }

  async function reloadBank() {
    const r = await Store.loadBank();
    app.bank = r;
    app.qmap = new Map(r.questions.map(q => [q.id, q]));
    applyScene();
  }

  /* ================= 批次 9：考试场景 ================= */

  /** 当前场景定义 */
  function scene() { return C.sceneById(app.scene); }
  /** 当前场景的科目（自定义场景取题库实际科目） */
  function sceneSubjects() { return C.sceneSubjects(app.scene, app.questions); }
  /** 重新按当前场景筛题 */
  function applyScene() {
    app.scene = (app.state && app.state.scene) || 'kaoyan';
    app.questions = C.filterByScene(app.bank.questions, app.scene);
  }
  /** 切换场景：只改 state + 重筛题，不动学习记录 */
  function setScene(id) {
    if (!C.SCENE_MAP[id]) return;
    app.state.scene = id;
    Store.saveState(app.state);
    applyScene();
    app.practice = null;
    app.exam = null;
    if (app.route === 'practice' || app.route === 'exam') app.route = 'home';
    render();
    U.toast('已切换到「' + C.sceneById(id).name + '」，' + app.questions.length + ' 道题');
  }
  function readyScenes() {
    const list = (app.state && app.state.settings && app.state.settings.scenes) || ['kaoyan'];
    return list.map(id => C.SCENE_MAP[id]).filter(Boolean);
  }
  /** 侧栏顶部的场景切换器（1 个场景时不显示） */
  function sceneSwitcher() {
    const list = readyScenes();
    if (list.length < 2) return '';
    return '<div class="scene-switch" id="sceneSwitch">' + list.map(s =>
      '<button class="scene-pill' + (s.id === app.scene ? ' on' : '') + '" data-act="scene-set" data-scene="' + s.id + '" title="' + esc(s.tag) + '">' +
      esc(s.short) + '</button>').join('') + '</div>';
  }
  function sceneBrand() {
    const s = scene();
    const names = C.sceneSubjects(app.scene, app.questions).map(x => x.name);
    let sub;
    if (!names.length) sub = s.tag;
    else if (names.length > 3) sub = names.slice(0, 2).join(' · ') + ' 等 ' + names.length + ' 科';
    else sub = names.join(' · ');
    return { logo: s.logo || s.short, title: s.name, sub: sub };
  }

  function renderNav() {
    const nav = document.getElementById('nav');
    nav.innerHTML = NAV.map(n => {
      if (n.group) return '<div class="nav-label">' + esc(n.group) + '</div>';
      const active = app.route === n.key ||
        (n.key === 'practice' && app.route === 'practiceDone') ||
        (n.key === 'exam' && (app.route === 'examReport' || app.route === 'examGrade'));
      const badge = n.badge ? n.badge() : 0;
      return '<button class="nav-item' + (active ? ' active' : '') + '" data-act="nav" data-route="' + n.key + '">' +
        '<span class="ico">' + n.ico + '</span><span>' + esc(n.label) + '</span>' +
        (badge ? '<span class="badge">' + badge + '</span>' : '') + '</button>';
    }).join('');
    const foot = document.getElementById('sidebarFoot');
    foot.textContent = app.questions.length + ' 道题 · v' + ((app.info && app.info.version) || '1.0.0');
    // 品牌区与场景切换随场景变
    const b = sceneBrand();
    const logo = document.getElementById('brandLogo');
    const title = document.getElementById('brandTitle');
    const sub = document.getElementById('brandSub');
    if (logo) logo.textContent = b.logo;
    if (title) title.textContent = b.title;
    if (sub) sub.textContent = b.sub;
    const slot = document.getElementById('sceneSlot');
    if (slot) slot.innerHTML = sceneSwitcher();
    document.title = b.title + ' · 刷题';
  }

  /* ================= 路由 ================= */

  const TITLES = {
    home: ['首页', ''], review: ['今日复习', '按盒子模型排程：逾期优先'], practice: ['章节练习', ''], practiceDone: ['练习小结', ''],
    exam: ['模拟考试', ''], examGrade: ['主观题自评', '客观题已自动判分'],
    examReport: ['考试成绩', ''], wrong: ['错题本', ''], fav: ['收藏夹', ''],
    stats: ['学习统计', ''], bank: ['题库管理', ''], settings: ['设置', ''],
    search: ['全局搜索', '题干 / 选项 / 解析 / 标签，Ctrl+K 随时调出']
  };

  function go(route) {
    app.route = route;
    render();
  }

  function render() {
    const onboard = !app.bootError && !(app.state && app.state.settings && app.state.settings.sceneOnboarded);
    const [title, sub] = onboard
      ? ['选择你的考试', '第一次使用：先定场景，题库和组卷结构都跟着场景走']
      : (TITLES[app.route] || ['', '']);
    document.getElementById('pageTitle').textContent = title;
    document.getElementById('pageSub').textContent = sub;
    const view = document.getElementById('view');
    const topRight = document.getElementById('topRight');
    const prevScroll = (document.querySelector('.content') || view).scrollTop;
    const sameRoute = app._lastRoute === app.route;
    app._lastRoute = app.route;

    if (app.bootError) {
      view.innerHTML = '<div class="card"><div class="card-title">启动失败</div><p class="muted">' + esc(app.bootError) + '</p></div>';
      return;
    }
    if (onboard) {
      view.innerHTML = viewOnboard();
      topRight.innerHTML = '';
      renderNav();
      return;
    }

    let html = '', right = '';
    switch (app.route) {
      case 'home': html = viewHome(); right = topRightHtml(); break;
      case 'review': html = viewReview(); break;
      case 'practice': html = app.practice ? viewPractice() : viewPracticeSetup(); break;
      case 'practiceDone': html = viewPracticeDone(); break;
      case 'exam': html = app.exam ? viewExam() : viewExamSetup(); break;
      case 'examGrade': html = viewExamGrade(); break;
      case 'examReport': html = viewExamReport(); break;
      case 'wrong': html = viewWrong(); break;
      case 'fav': html = viewFav(); break;
      case 'stats': html = viewStats(); break;
      case 'bank': html = viewBank(); break;
      case 'search': html = viewSearch(); break;
      case 'settings': html = viewSettings(); right = topRightHtml(); break;
    }
    view.innerHTML = html;
    topRight.innerHTML = right;
    // 真正的滚动容器是 .content（#view 自身不滚），两处都设，兼容后续改结构
    const scroller = document.querySelector('.content');
    // 答题页翻题回到顶部；其他页面重绘（如自评、筛选）保持原滚动位置
    const nextTop = (app.route === 'practice' || app.route === 'exam') ? 0 : (sameRoute ? prevScroll : 0);
    view.scrollTop = nextTop;
    if (scroller) scroller.scrollTop = nextTop;
    renderNav();
    if (window.Ai) {
      Ai.setVisible(app.route === 'practice' || app.route === 'exam');
      if (Ai.isOpen()) Ai.render();
    }
    if (app.route === 'search') {
      const si = document.getElementById('searchInput');
      if (si) si.focus();
    }
  }

  function topRightHtml() {
    const st = C.computeStats(app.state, app.questions);
    return '<span class="tag">今日 ' + st.todayCount + '/' + st.goal + '</span>' +
      '<span class="tag tag-amber">连续 ' + st.streak + ' 天</span>';
  }

  /* ================= 首页 ================= */

  function viewHome() {
    const st = C.computeStats(app.state, app.questions);
    const empty = app.questions.length === 0;
    const goalPct = Math.min(100, st.goal ? st.todayCount / st.goal * 100 : 0);

    const hero =
      '<div class="hero">' +
        '<div class="grow">' +
          '<h2>' + greeting() + '，今天刷了 ' + st.todayCount + ' 题</h2>' +
          '<p>目标 ' + st.goal + ' 题 · 已完成 ' + Math.round(goalPct) + '% · 连续学习 ' + st.streak + ' 天 · 题库共 ' + st.totalQuestions + ' 题</p>' +
          '<div class="progress" style="margin-top:12px;background:rgba(255,255,255,.22);height:6px"><i style="width:' + goalPct + '%;background:#fff"></i></div>' +
        '</div>' +
        '<div class="right">' +
          '<button class="btn btn-solid" data-act="nav" data-route="practice">开始练习</button>' +
          '<button class="btn btn-white" data-act="nav" data-route="exam">模拟考试</button>' +
        '</div>' +
      '</div>';

    const stats =
      '<div class="grid grid-4 mt16">' +
        statCard('累计作答', st.attempts, '次', '覆盖 ' + st.answeredUnique + ' 道题') +
        statCard('平均正确率', st.attempts ? U.pct(st.accuracy, 1) : '—', '', '答对 ' + st.correct + ' 次') +
        statCard('题库覆盖', U.pct(st.coverRate, 0), '', '未做 ' + Math.max(0, st.totalQuestions - st.answeredUnique) + ' 题') +
        statCard('错题待攻克', st.wrongCount, '题', '已掌握 ' + st.mastered[2] + ' 题') +
      '</div>';

    const quick =
      '<div class="grid grid-2 mt16">' +
        '<div class="card">' +
          '<div class="card-title">快捷开始</div>' +
          '<div class="card-desc">按科目进入章节练习</div>' +
          '<div class="quick">' +
            sceneSubjects().map(s => {
              const cnt = app.questions.filter(q => q.subject === s.name).length;
              const meta = C.subjectMeta(s.name);
              return '<div class="quick-item" data-act="quick-subject" data-subject="' + esc(s.name) + '">' +
                '<div class="qi-title">' + esc(s.name) + '</div>' +
                '<div class="qi-desc">' + cnt + ' 题' + (meta.score ? ' · 真题 ' + meta.score + ' 分' : '') + '</div></div>';
            }).join('') +
          '</div>' +
        '</div>' +
        '<div class="card">' +
          '<div class="card-title">各科掌握情况</div>' +
          '<div class="card-desc">按已作答题目统计正确率</div>' +
          st.bySubject.map(s => {
            const acc = s.attempts ? s.correct / s.attempts : 0;
            return '<div class="subj-bar">' +
              '<div class="nm">' + esc(s.name) + '</div>' +
              '<div class="pbar"><div class="progress"><i style="width:' + (acc * 100).toFixed(1) + '%"></i></div></div>' +
              '<div class="pc">' + (s.attempts ? U.pct(acc, 0) + ' · ' + s.answered + '题' : '未开始') + '</div>' +
            '</div>';
          }).join('') +
        '</div>' +
      '</div>';

    const trend =
      '<div class="card mt16">' +
        '<div class="card-head"><div><div class="card-title">最近 14 天刷题量</div>' +
        '<div class="card-desc mb0">柱状图看不出趋势时，折线更直观</div></div>' +
        '<div class="right"><span class="tag">合计 ' + st.last14.reduce((a, b) => a + b.count, 0) + ' 题</span></div></div>' +
        U.lineChart(st.last14.map(d => ({ label: d.date.slice(5), value: d.count })), { unit: '题' }) +
      '</div>';

    const emptyTip = empty
      ? '<div class="card mt16" style="border-color:#c6d8ff;background:#f7faff">' +
          '<div class="card-title">题库还是空的</div>' +
          '<p class="muted" style="margin:6px 0 12px">当前是“空框架”状态：界面、判分、错题本、考试、统计都已就绪，把题目导入进来即可正式刷题。' +
          '支持 JSON / CSV（Excel 另存为 CSV 即可）。</p>' +
          '<button class="btn btn-primary" data-act="nav" data-route="bank">去导入题库</button>' +
        '</div>'
      : '';

    return hero + quoteCard() + stats + reviewBanner() + emptyTip + quick + trend + recentExamCard();
  }

  /** 首页「今天该复习」通告条 */
  function reviewBanner() {
    const st = C.computeStats(app.state, app.questions);
    const q = C.reviewQueue(app.state, app.questions);
    if (!st.reviewTotal) {
      return '<div class="card mt16" style="padding:12px 18px"><div class="row">' +
        '<span class="muted small">今天没有到期的复习，按自己的节奏继续往下刷。</span>' +
        '<div class="right"><button class="btn btn-sm" data-act="nav" data-route="review">看复习计划</button></div>' +
      '</div></div>';
    }
    return '<div class="card mt16" style="border-left:3px solid var(--primary)">' +
      '<div class="row">' +
        '<div class="grow">' +
          '<div class="card-title" style="margin:0">今天该复习 ' + st.reviewTotal + ' 题' +
            (st.checkDue ? '<span class="tag tag-green" style="margin-left:8px">含抽查 ' + st.checkDue + '</span>' : '') + '</div>' +
          '<div class="card-desc mb0">逾期 ' + st.overdue + ' 题 · 今天到期 ' + st.dueToday + ' 题' +
            (q.week.length ? ' · 本周还有 ' + q.week.length + ' 题' : '') + '</div>' +
        '</div>' +
        '<button class="btn btn-sm" data-act="nav" data-route="review">复习计划</button>' +
        '<button class="btn btn-primary" data-act="start-review">开始复习</button>' +
      '</div>' +
    '</div>';
  }

  /* ===== 每日一句：数据在 js/quotes.js（365 条，英文 + 中文） ===== */
  function quoteOfDay() {
    const list = (window.QUOTES_365 || []).filter(q => q && q[0] && q[1]);
    const d = new Date();
    const dayIndex = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
    if (!list.length) return null;
    const q = list[((dayIndex % list.length) + list.length) % list.length];
    return { en: q[0], zh: q[1], date: (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日' };
  }

  function quoteCard() {
    const q = quoteOfDay();
    if (!q) return '';
    return '<div class="card quote mt16">' +
      '<div class="quote-mark">“</div>' +
      '<div class="quote-body">' +
        '<div class="quote-en">' + esc(q.en) + '</div>' +
        '<div class="quote-zh">' + esc(q.zh) + '</div>' +
        '<div class="quote-meta">' + q.date + ' · 每日一句</div>' +
      '</div>' +
    '</div>';
  }

  function greeting() {
    const h = new Date().getHours();
    if (h < 6) return '凌晨了';
    if (h < 11) return '早上好';
    if (h < 14) return '中午好';
    if (h < 18) return '下午好';
    return '晚上好';
  }

  function statCard(label, value, unit, foot) {
    return '<div class="stat"><div class="stat-label">' + esc(label) + '</div>' +
      '<div class="stat-value">' + esc(value) + (unit ? '<small>' + esc(unit) + '</small>' : '') + '</div>' +
      '<div class="stat-foot">' + esc(foot) + '</div></div>';
  }

  function recentExamCard() {
    const exams = app.state.exams.filter(e => e.finishedAt).slice(-3).reverse();
    if (!exams.length) return '';
    return '<div class="card mt16"><div class="card-head"><div class="card-title">最近考试</div>' +
      '<div class="right"><button class="btn btn-sm" data-act="nav" data-route="stats">全部记录</button></div></div>' +
      '<div class="list">' + exams.map(e =>
        '<div class="list-row"><div class="grow"><div class="t">' + e.totalScore + ' / ' + e.maxScore + ' 分</div>' +
        '<div class="m">' + U.dateTime(e.finishedAt) + ' · 用时 ' + U.humanDuration(e.usedSec) + '</div></div>' +
        '<span class="tag ' + (e.totalScore / e.maxScore >= 0.7 ? 'tag-green' : 'tag-amber') + '">' +
        Math.round(e.totalScore / e.maxScore * 100) + '%</span></div>').join('') + '</div></div>';
  }

  /* ================= 今日复习（批次 1） ================= */

  function reviewRow(item, kind) {
    const q = item.q;
    const p = app.state.progress[q.id] || {};
    const days = item.days;
    let dueTag = '';
    if (kind === 'overdue') dueTag = '<span class="tag tag-red">逾期 ' + Math.abs(days) + ' 天</span>';
    else if (kind === 'today') dueTag = '<span class="tag tag-amber">今天到期</span>';
    else dueTag = '<span class="tag">' + String(item.due).slice(5) + '</span>';
    const reason = item.reason ? '<span class="tag">' + esc(C.REASON_LABEL[item.reason] || item.reason) + '</span>' : '';
    const layer = item.check ? '<span class="tag tag-green">抽查</span>' : '<span class="tag">第 ' + (item.mastery + 1) + ' 层</span>';
    return '<div class="list-row">' +
      '<span class="tag tag-subject">' + esc(q.subject) + '</span>' +
      '<div class="grow"><div class="t">' + esc(q.stem.slice(0, 64)) + (q.stem.length > 64 ? '…' : '') + '</div>' +
      '<div class="m">' + esc(q.chapter) + ' · 累计作答 ' + (p.attempts || 0) + ' 次 · 错 ' + item.wrongCount + ' 次</div></div>' +
      reason + layer + dueTag +
      '<button class="btn btn-sm" data-act="review-one" data-qid="' + q.id + '">复习</button>' +
    '</div>';
  }

  function weekDots(list) {
    const days = [];
    for (let i = 0; i < 7; i++) {
      const d = C.dateStr(null, i);
      const n = list.filter(x => x.due === d).length;
      days.push({ date: d, n: n });
    }
    const max = Math.max(1, ...days.map(d => d.n));
    return '<div class="week-dots">' + days.map((d, i) =>
      '<div class="wd"><div class="wd-bar"><i style="height:' + Math.round(d.n / max * 100) + '%"></i></div>' +
      '<div class="wd-n">' + (d.n || '') + '</div>' +
      '<div class="wd-l">' + (i === 0 ? '今天' : d.date.slice(5)) + '</div></div>').join('') + '</div>';
  }

  function viewReview() {
    const st = C.computeStats(app.state, app.questions);
    const q = C.reviewQueue(app.state, app.questions);
    const all = q.items.concat(q.week);

    if (!q.total && !q.week.length) {
      return '<div class="card"><div class="empty"><span class="big">✓</span>' +
        '今天没有要复习的题' +
        '<div class="small mt8">做错的题会在 1 / 2 / 4 / 7 / 15 / 30 天后自动回到这里；答对就往后顺延一层。</div>' +
        '<div class="mt16"><button class="btn btn-primary" data-act="nav" data-route="practice">去练新题</button></div>' +
      '</div></div>';
    }

    const head = '<div class="card">' +
      '<div class="card-head"><div>' +
        '<div class="card-title">今天该复习 <span style="font-size:26px;letter-spacing:-.5px">' + q.total + '</span> 题</div>' +
        '<div class="card-desc mb0">逾期 ' + q.overdue.length + ' 题 · 今天到期 ' + q.today.length + ' 题' +
          (q.checkCount ? ' · 其中已掌握抽查 ' + q.checkCount + ' 题' : '') + '</div>' +
      '</div><div class="right">' +
        (q.overdue.length ? '<button class="btn" data-act="start-review" data-scope="overdue">只做逾期的 ' + q.overdue.length + ' 题</button>' : '') +
        (q.total
          ? '<button class="btn btn-primary" data-act="start-review">全部开始（' + q.total + ' 题）</button>'
          : '<button class="btn" disabled>今天没有到期</button>') +
      '</div></div>' +
      '<div class="grid grid-3 mt12">' +
        statCard('逾期', q.overdue.length, '题', '越早补越省力') +
        statCard('今天到期', q.today.length, '题', '按间隔到了') +
        statCard('本周待复习', q.week.length, '题', '7 天内到期') +
      '</div>' +
      '<div class="mt16"><div class="muted small mb0">未来 7 天</div>' + weekDots(all) + '</div>' +
    '</div>';

    const overdueBlock = q.overdue.length
      ? '<div class="card mt16"><div class="card-title">逾期 ' + q.overdue.length + ' 题</div>' +
        '<div class="card-desc">按到期日从早到晚</div><div class="list">' +
        q.overdue.map(x => reviewRow(x, 'overdue')).join('') + '</div></div>'
      : '';

    const todayBlock = q.today.length
      ? '<div class="card mt16"><div class="card-title">今天到期 ' + q.today.length + ' 题</div>' +
        '<div class="card-desc">先做逾期，再做今天；答对升一层，答错回到第 1 层</div><div class="list">' +
        q.today.map(x => reviewRow(x, 'today')).join('') + '</div></div>'
      : '';

    const weekBlock = q.week.length
      ? '<div class="card mt16"><div class="card-title">本周稍后 ' + q.week.length + ' 题</div>' +
        '<div class="card-desc">还没到期，可以提前做</div><div class="list">' +
        q.week.slice(0, 12).map(x => reviewRow(x, 'week')).join('') +
        (q.week.length > 12 ? '<div class="muted small mt12">还有 ' + (q.week.length - 12) + ' 题…</div>' : '') +
        '</div></div>'
      : '';

    return head + overdueBlock + todayBlock + weekBlock;
  }

  /* ================= 练习：设置 ================= */

  function chaptersOf(subjects) {
    const set = new Set();
    app.questions.forEach(q => {
      if (!subjects.length || subjects.includes(q.subject)) set.add(q.subject + '|' + q.chapter);
    });
    return Array.from(set).sort();
  }

  function viewPracticeSetup() {
    const s = app.setup;
    const chapList = chaptersOf(s.subjects);
    const pool = practicePool();
    const byType = {};
    pool.forEach(q => { byType[q.type] = (byType[q.type] || 0) + 1; });

    return '<div class="card">' +
      '<div class="card-title">选择题库范围</div>' +
      '<div class="card-desc">' + esc(scene().name) + '：' + esc(scene().subjects.map(x => x.name).join('、') || '按题库实际科目') + '</div>' +

      '<div class="field"><label>科目（不选＝全部）</label><div class="chips">' +
        sceneSubjects().map(sub => {
          const cnt = app.questions.filter(q => q.subject === sub.name).length;
          const on = s.subjects.includes(sub.name);
          return '<div class="chip' + (on ? ' on' : '') + '" data-act="toggle-subject" data-subject="' + esc(sub.name) + '">' +
            esc(sub.name) + ' · ' + cnt + '</div>';
        }).join('') +
      '</div></div>' +

      '<div class="field"><label>章节（不选＝全部章节）</label>' +
        (chapList.length
          ? '<div class="chips" style="max-height:126px;overflow:auto">' + chapList.map(c => {
              const on = s.chapters.includes(c);
              return '<div class="chip' + (on ? ' on' : '') + '" data-act="toggle-chapter" data-chapter="' + esc(c) + '">' +
                esc(c.split('|')[1]) + '</div>';
            }).join('') + '</div>'
          : '<div class="hint">当前科目下还没有章节数据</div>') +
      '</div>' +

      '<div class="field"><label>真题年份（不选＝不区分年份）</label>' +
        (paperYears().length
          ? '<div class="chips">' +
              '<div class="chip' + (s.year === '' ? ' on' : '') + '" data-act="set-year" data-value="">全部年份</div>' +
              paperYears().map(y => '<div class="chip' + (s.year === y ? ' on' : '') + '" data-act="set-year" data-value="' + y + '">' + y + '</div>').join('') +
            '</div>'
          : '<div class="hint">题库里还没有真题（标签为「2019真题」这类）</div>') +
      '</div>' +

      '<div class="row" style="gap:28px;align-items:flex-start">' +
        '<div class="field" style="margin-bottom:0"><label>题目范围</label><div class="chips">' +
          [['all', '全部题目'], ['new', '只做没做过的'], ['wrong', '只刷错题'], ['fav', '只刷收藏']].map(x =>
            '<div class="chip' + (s.scope === x[0] ? ' on' : '') + '" data-act="set-scope" data-value="' + x[0] + '">' + x[1] + '</div>').join('') +
        '</div></div>' +
        '<div class="field" style="margin-bottom:0"><label>出题顺序</label><div class="chips">' +
          [['random', '随机'], ['sequence', '按题号顺序']].map(x =>
            '<div class="chip' + (s.order === x[0] ? ' on' : '') + '" data-act="set-order" data-value="' + x[0] + '">' + x[1] + '</div>').join('') +
        '</div></div>' +
        '<div class="field" style="margin-bottom:0"><label>选项顺序</label><div class="chips">' +
          '<div class="chip' + (app.state.settings.shuffleOptions ? ' on' : '') + '" data-act="toggle-shuffle">' +
            (app.state.settings.shuffleOptions ? '已打乱（防背题）' : '按原顺序') + '</div>' +
        '</div></div>' +
        '<div class="field" style="margin-bottom:0"><label>题量</label><div class="chips">' +
          [10, 20, 30, 50, 0].map(n =>
            '<div class="chip' + (s.count === n ? ' on' : '') + '" data-act="set-count" data-value="' + n + '">' + (n || '全部') + '</div>').join('') +
        '</div></div>' +
      '</div>' +

      '<div class="row mt24" style="border-top:1px solid var(--line);padding-top:16px">' +
        '<div class="grow muted small">匹配到 <b>' + pool.length + '</b> 道题' +
          (pool.length ? '（单选/多选 ' + (byType.single || 0) + ' · 主观 ' + (byType.essay || 0) + '）' : '') + '</div>' +
        '<button class="btn btn-primary btn-lg" data-act="start-practice" ' + (pool.length ? '' : 'disabled') + '>开始练习</button>' +
      '</div>' +
    '</div>';
  }

  function paperYears() {
    const set = new Set();
    app.questions.forEach(q => (q.tags || []).forEach(t => {
      const m = /^(\d{4})真题$/.exec(String(t));
      if (m) set.add(m[1]);
    }));
    return Array.from(set).sort();
  }

  function practicePool() {
    const s = app.setup;
    let list = app.questions.filter(q => {
      if (s.subjects.length && !s.subjects.includes(q.subject)) return false;
      if (s.chapters.length && !s.chapters.includes(q.subject + '|' + q.chapter)) return false;
      if (s.year && !(q.tags || []).includes(s.year + '真题')) return false;
      return true;
    });
    if (s.scope === 'new') list = list.filter(q => !app.state.progress[q.id]);
    else if (s.scope === 'wrong') list = list.filter(q => app.state.wrong[q.id]);
    else if (s.scope === 'fav') list = list.filter(q => app.state.fav[q.id]);
    return list;
  }

  /* ================= 练习：答题 ================= */

  function startPractice(opts) {
    const o = opts || {};
    let qs = o.items ? o.items.slice() : C.pickQuestions(practicePool(), {
      order: app.setup.order,
      count: app.setup.count || 0
    });
    if (!qs.length) return U.toast('没有符合条件的题目，先去题库导入吧');

    // 打乱选项（批次 3）：含"以上都对"这类选项的题整题不洗，保证语义不变
    const override = {};
    let skippedAmbiguous = 0;
    if (app.state.settings.shuffleOptions) {
      qs.forEach(q => {
        const r = C.shuffleOptions(q);
        if (r.skipped === 'ambiguous') skippedAmbiguous++;
        if (r.shuffled) override[q.id] = r.question;
      });
    }

    app.practice = {
      items: qs.map(q => q.id),
      idx: 0,
      answers: {},
      judged: {},
      qs: override,
      spent: {},
      tickAt: Date.now(),
      title: o.title || sessionTitle(),
      startedAt: new Date().toISOString(),
      finished: false
    };
    startPracticeClock();
    go('practice');
    if (skippedAmbiguous) {
      U.toast('有 ' + skippedAmbiguous + ' 道题含「以上都对」这类选项，为保证题意没有打乱');
    }
  }

  /* 单题节奏计时（批次 3）：每题从进入开始算，切题时累计 */
  function startPracticeClock() {
    stopPracticeClock();
    app.qTimer = setInterval(() => {
      const el = document.getElementById('qClock');
      if (!el || !app.practice || app.practice.finished) return;
      const sec = Math.max(0, Math.round((Date.now() - (app.practice.tickAt || Date.now())) / 1000));
      el.textContent = U.clock(sec);
      el.className = 'tag' + (sec > 300 ? ' tag-red' : (sec > 120 ? ' tag-amber' : ''));
    }, 1000);
  }

  function stopPracticeClock() {
    if (app.qTimer) clearInterval(app.qTimer);
    app.qTimer = null;
  }

  /** 把当前题已经花的时间累计进去（切题 / 交卷前调用） */
  function flushQTime(store, id) {
    const s = store || app.practice;
    if (!s || !s.tickAt) return 0;
    const now = Date.now();
    const delta = Math.max(0, now - s.tickAt);
    const qid = id || (s.items && s.items[s.idx]);
    if (qid) s.spent[qid] = (s.spent[qid] || 0) + delta;
    s.tickAt = now;
    return (s.spent[qid] || 0);
  }

  function sessionTitle() {
    const s = app.setup;
    const sub = s.subjects.length === 1 ? s.subjects[0] : (s.subjects.length ? '多科目' : '全部科目');
    if (s.chapters.length === 1) return sub + ' · ' + s.chapters[0].split('|')[1];
    if (s.year) return s.year + ' 年真题';
    if (s.scope === 'wrong') return '错题重做';
    if (s.scope === 'fav') return '收藏练习';
    return sub + ' · 综合练习';
  }

  function curQ() {
    const p = app.practice;
    const id = p.items[p.idx];
    return (p.qs && p.qs[id]) || app.qmap.get(id);
  }

  function viewPractice() {
    const p = app.practice;
    if (p.finished) return viewPracticeDone();
    const q = curQ();
    if (!q) return '<div class="empty">题目已失效，可能题库已被删除。<button class="btn" data-act="exit-practice">返回</button></div>';

    const judgedCount = Object.keys(p.judged).length;
    const rightCount = Object.values(p.judged).filter(r => r.status === 'correct').length;
    const doneCount = Object.keys(p.answers).filter(id => {
      const a = p.answers[id];
      return (a.choice && a.choice.length) || a.self != null || a.showSolution;
    }).length;

    const header = '<div class="card" style="padding:12px 18px"><div class="row">' +
      '<div class="grow"><b>' + esc(p.title) + '</b> <span class="muted small">· 第 ' + (p.idx + 1) + '/' + p.items.length + ' 题</span></div>' +
      '<span class="tag">已作答 ' + doneCount + '</span>' +
      '<span class="tag tag-green">正确 ' + rightCount + '</span>' +
      '<span class="tag">正确率 ' + (judgedCount ? U.pct(rightCount / judgedCount, 0) : '—') + '</span>' +
      '<span class="tag" id="qClock" title="本题用时">' + U.clock(0) + '</span>' +
      '<button class="btn btn-sm btn-ghost" data-act="exit-practice">退出</button>' +
      '</div></div>';

    return header + '<div class="split mt16">' + questionCard(false) + practiceSheet() + '</div>';
  }

  function questionCard(isExam) {
    const q = isExam ? app.qmap.get(app.exam.items[app.exam.idx].qid) : curQ();
    const store = isExam ? app.exam : app.practice;
    const a = store.answers[q.id] || {};
    const judged = isExam ? null : app.practice.judged[q.id];
    const picked = a.choice || [];
    const showSol = judged || a.showSolution;

    let meta = '<div class="q-meta">' +
      '<span class="tag tag-subject">' + esc(q.subject) + '</span>' +
      '<span class="tag">' + esc(q.chapter) + '</span>' +
      '<span class="tag">' + esc(C.TYPE_LABELS[q.type]) + '</span>' +
      '<span class="tag">' + q.score + ' 分</span>' +
      '<span class="tag">' + '★'.repeat(q.difficulty) + '</span>' +
      '<span class="idx">第 ' + ((isExam ? app.exam.idx : app.practice.idx) + 1) + ' 题</span>' +
    '</div>';

    let body = '';
    if (q.type === 'essay') {
      body = '<textarea class="textarea" data-input="essay" placeholder="在纸上写完后再对照参考答案自评；也可以把解题要点记在这里（仅本地保存）" ' +
        (judged ? 'readonly' : '') + '>' + esc(a.text || '') + '</textarea>';
    } else {
      body = '<div class="opts">' + q.options.map(o => {
        let cls = 'opt';
        if (judged) {
          cls += ' lock';
          if ((q.answer || []).includes(o.key)) cls += ' right';
          else if (picked.includes(o.key)) cls += ' wrong';
        } else if (picked.includes(o.key)) cls += ' sel';
        return '<div class="' + cls + '"' + (judged ? '' : ' data-act="' + (isExam ? 'exam-opt' : 'opt') + '" data-key="' + o.key + '"') + '>' +
          '<span class="key">' + esc(o.key) + '</span><span>' + mediaHtml(o.text) + '</span></div>';
      }).join('') + '</div>';
    }

    let actions = '<div class="q-actions">';
    if (isExam) {
      actions += '<span class="muted small">' + (q.type === 'essay' ? '主观题：考试中不判分，交卷后自评' : '点击选项作答，交卷前可随时回来修改') + '</span>' +
        '<div class="right">' +
        '<button class="btn" data-act="exam-prev" ' + (app.exam.idx === 0 ? 'disabled' : '') + '>上一题</button>' +
        '<button class="btn btn-primary" data-act="exam-next" ' + (app.exam.idx >= app.exam.items.length - 1 ? 'disabled' : '') + '>下一题</button>' +
        '</div>';
    } else {
      if (!judged) {
        if (q.type === 'essay') {
          if (!a.showSolution) actions += '<span class="muted small">先自己写完，再看参考答案</span><div class="right"><button class="btn btn-primary" data-act="show-solution">查看参考答案</button></div>';
          else actions += '<span class="muted small">对照参考答案自评得分</span><div class="right">' +
            '<button class="btn" data-act="self-grade" data-value="0">没答对 0</button>' +
            '<button class="btn" data-act="self-grade" data-value="0.5">答对一半</button>' +
            '<button class="btn btn-primary" data-act="self-grade" data-value="1">基本答对</button></div>';
        } else {
          actions += '<span class="muted small"><span class="kbd">A-F</span> 选择，<span class="kbd">Enter</span> 提交</span>' +
            '<div class="right"><button class="btn" data-act="prev-q" ' + (app.practice.idx === 0 ? 'disabled' : '') + '>上一题</button>' +
            '<button class="btn btn-primary" data-act="submit-answer">提交答案</button></div>';
        }
      } else {
        actions += '<div class="right">' +
          '<button class="btn" data-act="prev-q" ' + (app.practice.idx === 0 ? 'disabled' : '') + '>上一题</button>' +
          '<button class="btn btn-primary" data-act="next-q">' + (app.practice.idx >= app.practice.items.length - 1 ? '完成练习' : '下一题') + '</button></div>';
      }
    }
    actions += '</div>';

    let explain = '';
    if (showSol) {
      const ansTxt = q.type === 'essay' ? '' : (q.answer || []).join('');
      let verdict = '';
      if (judged) {
        const map = { correct: ['good', '回答正确'], partial: ['good', '部分正确'], wrong: ['bad', '回答错误'], blank: ['bad', '未作答'] };
        const v = map[judged.status] || ['bad', '未判定'];
        verdict = '<div class="verdict ' + v[0] + '">' + v[1] + ' · 得 ' + judged.gained + '/' + judged.full + ' 分</div>';
      }
      explain = '<div class="explain ' + (judged ? (judged.status === 'correct' ? 'good' : 'bad') : '') + '">' +
        verdict +
        (ansTxt ? '<div class="head">正确答案 <span class="tag tag-green">' + esc(ansTxt) + '</span></div>' : '') +
        (q.type === 'essay' ? '<div class="head">参考答案</div><div>' + mediaHtml(q.answerText) + '</div>' : '') +
        (q.explanation ? '<div class="head" style="margin-top:10px">解析' + explainTag(q) +
          (q.optionsShuffled ? '<span class="muted small" style="font-weight:400;margin-left:8px">（选项已打乱，解析里的字母可能对不上，按文字看）</span>' : '') +
          '</div><div>' + mediaHtml(q.explanation) + '</div>' : '') +
        (explainIsThin(q) ? explainAskRow() : '') +
        '</div>';
    }

    const favOn = !!app.state.fav[q.id];
    const prog = app.state.progress[q.id];

    // 答错后打错因标签（批次 1）
    let reasonBar = '';
    if (!isExam && judged && judged.status !== 'correct') {
      const curReason = (app.state.wrong[q.id] && app.state.wrong[q.id].reason) || '';
      reasonBar = '<div class="mt12"><div class="small muted" style="margin-bottom:6px">这题错在哪（决定以后怎么复习）</div>' +
        '<div class="chips">' + C.REASONS.map(r =>
          '<span class="chip' + (curReason === r.key ? ' on' : '') + '" data-act="set-reason" data-qid="' + q.id + '" data-reason="' + r.key + '">' + esc(r.label) + '</span>'
        ).join('') + '</div></div>';
    }

    // 太难 / 太简单：手动调整盒子层数
    const signals = (!isExam && judged)
      ? '<button class="btn btn-sm btn-ghost" data-act="signal" data-qid="' + q.id + '" data-kind="hard">太难，早点再练</button>' +
        '<button class="btn btn-sm btn-ghost" data-act="signal" data-qid="' + q.id + '" data-kind="easy">太简单，往后推</button>'
      : '';

    return '<div class="q-card">' + meta +
      '<div class="q-stem">' + mediaHtml(q.stem) + (q.images || []).map(src => '<img class="q-img" src="' + esc(src) + '" alt="题目配图">').join('') + '</div>' +
      body + actions + explain + reasonBar +
      '<div class="row" style="margin-top:14px;border-top:1px solid var(--line);padding-top:12px">' +
        '<button class="btn btn-sm btn-ghost" data-act="toggle-fav" data-qid="' + q.id + '">' + (favOn ? '★ 已收藏' : '☆ 收藏本题') + '</button>' +
        signals +
        '<span class="small muted">' + (prog
          ? '累计作答 ' + prog.attempts + ' 次 · 第 ' + ((prog.mastery || 0) + 1) + ' 层' + (prog.due ? ' · 下次 ' + prog.due.slice(5) : '')
          : '首次作答') + '</span>' +
      '</div>' +
    '</div>';
  }

  /* 题干/选项/解析/参考答案：走 Markdown 渲染，[[img:url]] 标记渲染成 <img> */
  function mediaHtml(text) {
    if (window.Md) return Md.render(text);
    return esc(text);
  }

  /**
   * 解析是不是"只有考点"：空、或去掉「考点：…」那行后不足 40 字。
   * 和 tools/fill-explain.js 的判定保持一致。
   */
  function explainIsThin(q) {
    const t = String((q && q.explanation) || '').trim();
    if (!t) return true;
    const rest = t.replace(/^\s*(考点|【考点】)\s*[:：]?[^\n]*\n?/g, '').trim();
    return rest.length < 40;
  }

  /** 解析标题旁的来源标记 */
  function explainTag(q) {
    if (q.explanationSource === 'ai') return '<span class="tag tag-subject" style="margin-left:8px;font-weight:400">AI 解析 · 仅供参考</span>';
    return '';
  }

  /** 解析太薄时给个抓手：直接让 AI 讲这道题 */
  function explainAskRow() {
    return '<div class="explain-ask"><span class="muted small">题库这题只标了考点，没写解析。</span>' +
      '<button class="btn btn-sm" data-act="ai-explain">让 AI 讲透这道题</button></div>';
  }

  function stemHtml(q) {
    let html = mediaHtml(q.stem);
    (q.images || []).forEach(src => { html += '<img class="q-img" src="' + esc(src) + '" alt="题目配图">'; });
    return '<div class="q-stem">' + html + '</div>';
  }

  function practiceSheet() {
    const p = app.practice;
    const cells = p.items.map((id, i) => {
      const judged = p.judged[id];
      const a = p.answers[id];
      const answered = a && ((a.choice && a.choice.length) || a.self != null || a.showSolution);
      let cls = 'sheet-cell';
      if (judged) cls += judged.status === 'correct' ? ' right' : (judged.status === 'partial' ? ' done' : ' wrong');
      else if (answered) cls += ' done';
      if (i === p.idx) cls += ' cur';
      return '<div class="' + cls + '" data-act="goto-q" data-i="' + i + '">' + (i + 1) + '</div>';
    }).join('');

    return '<div class="card answer-sheet"><div class="card-title" style="font-size:13px">答题卡</div>' +
      '<div class="sheet-grid mt12">' + cells + '</div>' +
      '<div class="sheet-legend"><span><i style="background:#eaf0ff;border:1px solid #c6d8ff"></i>已答</span>' +
      '<span><i style="background:#e6f7f1;border:1px solid #a9e0cb"></i>正确</span>' +
      '<span><i style="background:#fdeceb;border:1px solid #f0bab6"></i>错误</span></div>' +
      '<button class="btn btn-sm mt16" style="width:100%" data-act="finish-practice">结束练习</button>' +
      '</div>';
  }

  function answerCurrent(resp) {
    const p = app.practice;
    const q = curQ();
    p.answers[q.id] = Object.assign({}, p.answers[q.id], resp);
    Store.saveState(app.state);
    render();
  }

  /** 把这次作答写进主进程的事件日志（events.jsonl），失败不影响界面 */
  function logEvent(q, resp, score) {
    try {
      Store.logAnswer({
        qid: q.id,
        bankId: q.bankId || '',
        subject: q.subject,
        chapter: q.chapter,
        type: q.type,
        score: score,
        answer: q.answer,
        answerText: q.answerText,
        choice: (resp && resp.choice) || [],
        self: resp ? resp.self : null,
        ms: resp ? resp.ms : null
      });
    } catch (e) { /* 日志失败不阻断作答 */ }
  }

  function submitAnswer() {
    const q = curQ();
    const a = app.practice.answers[q.id] || {};
    if (!a.choice || !a.choice.length) return U.toast('请先选择一个答案');
    const ms = flushQTime(app.practice, q.id);
    const out = C.applyAnswer(app.state, q, { choice: a.choice, ms: ms }, q.score);
    app.state = out.state;
    logEvent(q, { choice: a.choice, ms: ms }, q.score);
    app.practice.judged[q.id] = out.result;
    Store.saveState(app.state);
    render();
  }

  function selfGrade(v) {
    const q = curQ();
    const ms = flushQTime(app.practice, q.id);
    const resp = { self: Number(v), text: (app.practice.answers[q.id] || {}).text, ms: ms };
    const out = C.applyAnswer(app.state, q, resp, q.score);
    app.state = out.state;
    logEvent(q, resp, q.score);
    app.practice.judged[q.id] = out.result;
    Store.saveState(app.state);
    render();
  }

  function viewPracticeDone() {
    const p = app.practice;
    const results = Object.values(p.judged);
    const right = results.filter(r => r.status === 'correct').length;
    const partial = results.filter(r => r.status === 'partial').length;
    const answered = results.length;
    const gained = results.reduce((s, r) => s + r.gained, 0);
    const full = results.reduce((s, r) => s + r.full, 0);
    const used = Math.round((Date.now() - new Date(p.startedAt).getTime()) / 1000);

    return '<div class="card" style="text-align:center;padding:34px 24px">' +
      '<div class="muted small">' + esc(p.title) + ' · 本次共 ' + p.items.length + ' 题</div>' +
      '<div style="font-size:44px;font-weight:650;letter-spacing:-1px;margin:6px 0 2px">' + (answered ? U.pct(right / answered, 0) : '—') + '</div>' +
      '<div class="muted">正确率（已判定 ' + answered + ' 题，答对 ' + right + ' 题' + (partial ? '，部分正确 ' + partial + ' 题' : '') + '）</div>' +
      '<div class="grid grid-3 mt24" style="text-align:left">' +
        statCard('得分', gained, '/' + full, '按每题分值折算') +
        statCard('用时', U.humanDuration(used), '', '平均 ' + (answered ? Math.round(used / answered) + ' 秒/题' : '—')) +
        statCard('新增错题', results.filter(r => r.status === 'wrong').length, '题', '已进入错题本') +
      '</div>' +
      '<div class="row mt24" style="justify-content:center">' +
        '<button class="btn" data-act="exit-practice">返回</button>' +
        '<button class="btn" data-act="nav" data-route="wrong">看错题本</button>' +
        '<button class="btn btn-primary" data-act="restart-practice">再来一组</button>' +
      '</div>' +
    '</div>';
  }

  /* ================= 模拟考试 ================= */

  function viewExamSetup() {
    const sc = scene();
    const ex = sc.exam;
    const total = app.questions.length;
    const objAvailable = app.questions.filter(q => q.type !== 'essay').length;
    const essayAvailable = app.questions.filter(q => q.type === 'essay').length;
    const subs = sceneSubjects();
    const ratio = ex.ratio || {};
    const hasEssay = !!ex.includeEssay;

    return '<div class="card">' +
      '<div class="card-title">' + esc(ex.title) + '</div>' +
      '<div class="card-desc">' + esc(ex.desc) + '</div>' +
      '<div class="grid grid-4">' +
        subs.map(s => {
          const have = app.questions.filter(q => q.subject === s.name && q.type !== 'essay').length;
          const need = Number(ratio[s.name] || 0);
          return '<div class="stat"><div class="stat-label">' + esc(s.name) + '</div>' +
            '<div class="stat-value" style="font-size:20px">' + (need || '—') + '<small>' + (need ? '题' : '') + '</small></div>' +
            '<div class="stat-foot">' + (!need ? '本题库未设固定配比' : (have >= need ? '题库可满足' : '题库仅 ' + have + ' 题，会从其他科目补齐')) + '</div></div>';
        }).join('') +
      '</div>' +
      '<div class="row mt24">' +
        '<div class="field" style="margin:0"><label>考试时长（分钟）</label>' +
          '<input class="input" id="examMinutes" type="number" min="10" max="300" value="' + (app.state.settings.examMinutes || ex.minutes) + '" style="width:120px" /></div>' +
        (hasEssay
          ? '<div class="field" style="margin:0"><label>是否包含综合应用题</label><div class="chips">' +
              '<div class="chip' + (app.state.settings.includeEssay !== false ? ' on' : '') + '" data-act="toggle-essay">' + (app.state.settings.includeEssay !== false ? '包含（主观题交卷后自评）' : '不包含（只考选择题）') + '</div>' +
            '</div></div>'
          : '') +
        '<div class="grow"></div>' +
        '<button class="btn btn-primary btn-lg" data-act="start-exam" style="align-self:flex-end">开始考试</button>' +
      '</div>' +
      '<div class="hint mt12">题库现状：客观题 ' + objAvailable + ' 道' + (hasEssay ? '、综合应用题 ' + essayAvailable + ' 道' : '') + '，共 ' + total + ' 道。</div>' +
    '</div>' +
    (paperYears().length
      ? '<div class="card"><div class="card-title">按真题整卷模考</div>' +
          '<div class="card-desc">直接调出某一年的原始试卷（40 道单选 + 7 道综合应用题，分值与当年一致），限时 180 分钟</div>' +
          '<div class="chips">' + paperYears().map(y => {
            const n = app.questions.filter(q => (q.tags || []).includes(y + '真题')).length;
            return '<div class="chip" data-act="start-exam-paper" data-year="' + y + '">' + y + ' 年 · ' + n + ' 题</div>';
          }).join('') + '</div>' +
        '</div>'
      : '') +
    '<div class="card"><div class="card-title">说明</div>' +
      '<div class="muted small" style="line-height:1.9">' +
      '1. 客观题交卷后自动判分；综合应用题无法机器判分，交卷后进入自评页，按参考答案给 0 / 半数 / 满分。<br>' +
      '2. 每题作答会同步计入学习统计与错题本，与练习共享数据。<br>' +
      '3. 倒计时结束自动交卷；中途可退出，但退出即视为放弃本次考试（不计入记录）。' +
      '</div></div>';
  }

  function beginExam(items, maxScore, minutes, warnings, config) {
    app.exam = {
      items: items,
      idx: 0,
      answers: {},
      grades: {},
      spent: {},
      tickAt: Date.now(),
      startedAt: Date.now(),
      deadline: Date.now() + minutes * 60000,
      durationMin: minutes,
      maxScore: maxScore,
      warnings: warnings || [],
      submitted: false,
      paperConfig: config || null
    };
    startTimer();
    go('exam');
    if (warnings && warnings.length) U.toast(warnings[0]);
  }

  // 按年份调出真题整卷（原始题号顺序、原始分值）
  function startExamPaper(year) {
    const qs = app.questions
      .filter(q => (q.tags || []).includes(year + '真题'))
      .sort((a, b) => a.id.localeCompare(b.id));
    if (!qs.length) return U.toast(year + ' 年没有真题');
    const items = qs.map(q => ({ qid: q.id, score: q.score, type: q.type }));
    const maxScore = items.reduce((s, it) => s + it.score, 0);
    const input = document.getElementById('examMinutes');
    const minutes = Math.max(5, Math.min(300, parseInt(input && input.value, 10) || 180));
    app.state.settings.examMinutes = minutes;
    Store.saveState(app.state);
    beginExam(items, maxScore, minutes, [], { mode: 'paper', year: year });
  }

  function startExam() {
    const sc = scene();
    const ex = sc.exam;
    const minutesInput = document.getElementById('examMinutes');
    const minutes = Math.max(5, Math.min(300, parseInt(minutesInput && minutesInput.value, 10) || ex.minutes || 120));
    const includeEssay = !!ex.includeEssay && app.state.settings.includeEssay !== false;
    app.state.settings.examMinutes = minutes;
    Store.saveState(app.state);

    const paper = C.buildPaper(app.questions, {
      subjects: sceneSubjects().map(s => s.name),
      ratio: ex.ratio,
      essayRatio: ex.essayRatio,
      objectiveCount: ex.objectiveCount,
      includeEssay: includeEssay,
      objectiveScore: ex.objectiveScore || app.state.settings.objectiveScore || 2,
      seed: Date.now()
    });
    if (!paper.items.length) return U.toast('题库为空，先去导入题目');
    beginExam(paper.items, paper.maxScore, minutes, paper.warnings, paper.config);
  }

  function startTimer() {
    stopTimer();
    app.timer = setInterval(() => {
      if (!app.exam || app.exam.submitted) return stopTimer();
      const left = Math.round((app.exam.deadline - Date.now()) / 1000);
      const el = document.getElementById('timer');
      if (el) {
        el.textContent = U.clock(left);
        el.className = 'timer' + (left <= 300 ? ' danger' : (left <= 900 ? ' warn' : ''));
      }
      if (left <= 0) submitExam(true);
    }, 500);
  }

  function stopTimer() {
    if (app.timer) clearInterval(app.timer);
    app.timer = null;
  }

  /** 考试里当前题的时间累计 */
  function flushExamTime() {
    const e = app.exam;
    if (!e || !e.tickAt) return;
    const now = Date.now();
    const it = e.items[e.idx];
    if (it && it.qid) e.spent[it.qid] = (e.spent[it.qid] || 0) + Math.max(0, now - e.tickAt);
    e.tickAt = now;
  }

  function viewExam() {
    const e = app.exam;
    if (!e) return viewExamSetup();
    const q = app.qmap.get(e.items[e.idx].qid);
    if (!q) return '<div class="empty">题目不存在</div>';
    const left = Math.max(0, Math.round((e.deadline - Date.now()) / 1000));
    const doneCount = Object.keys(e.answers).filter(id => {
      const a = e.answers[id];
      return (a.choice && a.choice.length) || (a.text && a.text.trim());
    }).length;

    const header = '<div class="card" style="padding:12px 18px"><div class="row">' +
      '<div class="grow"><b>408 模拟考试</b> <span class="muted small">· 共 ' + e.items.length + ' 题 · 满分 ' + e.maxScore + ' 分</span></div>' +
      '<span class="tag">已答 ' + doneCount + '/' + e.items.length + '</span>' +
      '<span id="timer" class="timer' + (left <= 300 ? ' danger' : (left <= 900 ? ' warn' : '')) + '">' + U.clock(left) + '</span>' +
      '<button class="btn btn-primary btn-sm" data-act="exam-submit">交卷</button>' +
      '<button class="btn btn-sm btn-ghost" data-act="exam-quit">放弃</button>' +
      '</div></div>';

    return header + '<div class="split mt16">' + questionCard(true) + examSheet() + '</div>';
  }

  function examSheet() {
    const e = app.exam;
    const cells = e.items.map((it, i) => {
      const a = e.answers[it.qid];
      const answered = a && ((a.choice && a.choice.length) || (a.text && a.text.trim()));
      const q = app.qmap.get(it.qid);
      let cls = 'sheet-cell' + (answered ? ' done' : '') + (i === e.idx ? ' cur' : '');
      return '<div class="' + cls + '" data-act="exam-goto" data-i="' + i + '">' + (i + 1) + '</div>';
    }).join('');

    const bySubject = {};
    e.items.forEach(it => {
      const q = app.qmap.get(it.qid);
      if (!q) return;
      bySubject[q.subject] = (bySubject[q.subject] || 0) + 1;
    });

    return '<div class="card answer-sheet"><div class="card-title" style="font-size:13px">答题卡</div>' +
      '<div class="sheet-grid mt12">' + cells + '</div>' +
      '<div class="sheet-legend"><span><i style="background:#eaf0ff;border:1px solid #c6d8ff"></i>已答</span>' +
      '<span><i style="background:#fff;border:1px solid #e7ebf3"></i>未答</span></div>' +
      '<div class="mt16">' + Object.keys(bySubject).map(k =>
        '<div class="row small muted" style="justify-content:space-between;padding:2px 0"><span>' + esc(k) + '</span><span>' + bySubject[k] + ' 题</span></div>'
      ).join('') + '</div>' +
      '<button class="btn btn-sm mt16" style="width:100%" data-act="exam-submit">交卷并判分</button>' +
      '</div>';
  }

  async function submitExam(auto) {
    if (!app.exam || app.exam.submitted) return;
    const e = app.exam;
    if (!auto) {
      const done = Object.keys(e.answers).filter(id => {
        const a = e.answers[id];
        return (a.choice && a.choice.length) || (a.text && a.text.trim());
      }).length;
      const ok = await U.confirmBox('确认交卷？', '已作答 ' + done + '/' + e.items.length + ' 题，未作答的题按 0 分计。', '交卷');
      if (!ok) return;
    }
    e.submitted = true;
    e.submitAt = Date.now();
    flushExamTime();
    stopTimer();
    const hasEssay = e.items.some(it => app.qmap.get(it.qid) && app.qmap.get(it.qid).type === 'essay');
    if (hasEssay) {
      e.items.forEach(it => {
        const q = app.qmap.get(it.qid);
        if (q && q.type === 'essay' && e.grades[it.qid] == null) e.grades[it.qid] = null;
      });
      go('examGrade');
    } else {
      finalizeExam();
    }
  }

  function viewExamGrade() {
    if (!app.exam || !app.exam.items) return viewExamSetup();
    const e = app.exam;
    const essays = e.items.filter(it => app.qmap.get(it.qid) && app.qmap.get(it.qid).type === 'essay');
    const ungraded = essays.filter(it => e.grades[it.qid] == null).length;

    const list = essays.map((it, i) => {
      const q = app.qmap.get(it.qid);
      const g = e.grades[it.qid];
      const a = e.answers[it.qid] || {};
      return '<div class="card" style="margin-top:14px">' +
        '<div class="q-meta"><span class="tag tag-subject">' + esc(q.subject) + '</span><span class="tag">' + esc(q.chapter) + '</span>' +
          '<span class="tag">' + q.score + ' 分</span><span class="idx">综合应用题 ' + (i + 1) + '</span></div>' +
        '<div class="q-stem">' + mediaHtml(q.stem) + (q.images || []).map(src => '<img class="q-img" src="' + esc(src) + '" alt="题目配图">').join('') + '</div>' +
        (a.text ? '<div class="explain"><div class="head">我的作答</div><div>' + esc(a.text) + '</div></div>' : '<div class="hint mt8">（本次未填写作答内容）</div>') +
        '<div class="explain"><div class="head">参考答案</div><div>' + mediaHtml(q.answerText) + '</div>' +
          (q.explanation ? '<div class="head" style="margin-top:10px">评分要点</div><div>' + mediaHtml(q.explanation) + '</div>' : '') + '</div>' +
        '<div class="q-actions"><span class="muted small">对照评分要点自评：</span><div class="right">' +
          '<button class="btn ' + (g === 0 ? 'btn-primary' : '') + '" data-act="grade-essay" data-qid="' + q.id + '" data-value="0">0 分</button>' +
          '<button class="btn ' + (g === 0.5 ? 'btn-primary' : '') + '" data-act="grade-essay" data-qid="' + q.id + '" data-value="0.5">半数分</button>' +
          '<button class="btn ' + (g === 1 ? 'btn-primary' : '') + '" data-act="grade-essay" data-qid="' + q.id + '" data-value="1">满分</button>' +
        '</div></div>' +
      '</div>';
    }).join('');

    return '<div class="card"><div class="row">' +
      '<div class="grow"><div class="card-title" style="margin:0">客观题已自动判分</div>' +
      '<div class="card-desc mb0">还有 ' + ungraded + ' 道综合应用题需要自评，评完即可生成成绩单。</div></div>' +
      '<span class="tag">' + (essays.length - ungraded) + '/' + essays.length + ' 已评</span>' +
      '<button class="btn btn-primary" data-act="finalize-exam" ' + (ungraded ? '' : '') + '>生成成绩单</button>' +
    '</div></div>' + list;
  }

  function finalizeExam() {
    const e = app.exam;
    let totalScore = 0, maxScore = 0, objRight = 0, objCount = 0;
    const bySubject = {};
    const detail = [];

    e.items.forEach(it => {
      const q = app.qmap.get(it.qid);
      if (!q) return;
      const a = e.answers[it.qid] || {};
      const isEssay = q.type === 'essay';
      const resp = isEssay
        ? { self: e.grades[it.qid] == null ? 0 : e.grades[it.qid], text: a.text }
        : { choice: a.choice || [] };
      // 完全没作答的题：计入卷面总分（0 分），但不写入作答记录、不塞进错题本
      const touched = isEssay ? (it.qid in e.grades || (a.text || '').trim() !== '') : (a.choice || []).length > 0;
      const ms = (e.spent && e.spent[q.id]) || 0;
      let res;
      if (touched) {
        const out = C.applyAnswer(app.state, q, Object.assign({}, resp, { ms: ms }), it.score);
        app.state = out.state;
        logEvent(q, Object.assign({}, resp, { ms: ms }), it.score);
        res = out.result;
      } else {
        res = { status: 'blank', gained: 0, full: it.score };
      }
      totalScore += res.gained;
      maxScore += it.score;
      if (!bySubject[q.subject]) bySubject[q.subject] = { name: q.subject, score: 0, max: 0, right: 0, count: 0 };
      bySubject[q.subject].score += res.gained;
      bySubject[q.subject].max += it.score;
      if (!isEssay) {
        objCount++;
        bySubject[q.subject].count++;
        if (res.status === 'correct') { objRight++; bySubject[q.subject].right++; }
      }
      detail.push({ qid: q.id, score: it.score, gained: res.gained, status: res.status, choice: a.choice || [], self: resp.self, ms: ms });
    });

    const usedSec = Math.round(((e.submitAt || Date.now()) - e.startedAt) / 1000);
    const record = {
      id: 'E' + Date.now(),
      startedAt: new Date(e.startedAt).toISOString(),
      finishedAt: new Date().toISOString(),
      usedSec: usedSec,
      durationMin: e.durationMin,
      totalScore: Math.round(totalScore * 10) / 10,
      maxScore: maxScore,
      objectiveRight: objRight,
      objectiveCount: objCount,
      targetScore: Number(app.state.settings.targetScore || C.TARGET_SCORE_DEFAULT),
      bySubject: bySubject,
      detail: detail
    };
    app.state.exams.push(record);
    Store.saveState(app.state, true);
    app.report = record;
    app.exam = null;
    go('examReport');
  }

  function viewExamReport() {
    const r = app.report;
    if (!r) return '<div class="empty">没有成绩记录</div>';
    const rate = r.maxScore ? r.totalScore / r.maxScore : 0;
    const objRate = r.objectiveCount ? r.objectiveRight / r.objectiveCount : 0;
    const wrongs = r.detail.filter(d => d.status !== 'correct');
    const an = C.examAnalysis(r, app.bank.questions, { targetScore: app.state.settings.targetScore });

    const subjBars = Object.values(r.bySubject).map(s => {
      const p = s.max ? s.score / s.max : 0;
      return '<div class="subj-bar"><div class="nm">' + esc(s.name) + '</div>' +
        '<div class="pbar"><div class="progress"><i style="width:' + (p * 100).toFixed(1) + '%"></i></div></div>' +
        '<div class="pc">' + Math.round(s.score * 10) / 10 + '/' + s.max + ' 分</div></div>';
    }).join('');

    // 章节结构：只列丢分最多的前 8 章
    const chapterRows = an.byChapter.slice(0, 8).map(c =>
      '<tr><td>' + esc(c.subject) + '</td><td>' + esc(c.chapter) + '</td>' +
      '<td class="num">' + c.count + '</td>' +
      '<td class="num">' + Math.round(c.score * 10) / 10 + '/' + c.max + '</td>' +
      '<td class="num">' + U.pct(c.rate, 0) + '</td>' +
      '<td class="num" style="color:' + (c.gap > 0 ? 'var(--bad)' : 'var(--muted)') + '">' + c.gap + '</td></tr>').join('');

    const chapterCard = an.byChapter.length
      ? '<div class="card mt16"><div class="card-title">章节结构</div>' +
        '<div class="card-desc">按本卷抽到的题统计，丢分多的排在前面（缺口分 = 该章卷面分 × (1 − 得分率)）</div>' +
        '<table class="table"><thead><tr><th>科目</th><th>章节</th><th class="num">题量</th><th class="num">得分</th><th class="num">得分率</th><th class="num">缺口分</th></tr></thead>' +
        '<tbody>' + chapterRows + '</tbody></table></div>'
      : '';

    const slowCard = an.slow.length
      ? '<div class="card mt16"><div class="card-title">超时题（' + an.slow.length + '）</div>' +
        '<div class="card-desc">全卷平均 ' + an.avgSec + ' 秒/题，超过 ' + Math.round(an.slowThreshold) + ' 秒的题按超时标记。考场上这类题最容易吃掉后面会的分。</div>' +
        '<div class="list">' + an.slow.map(s => {
          const q = app.qmap.get(s.qid);
          if (!q) return '';
          return '<div class="list-row" style="align-items:flex-start">' +
            '<span class="tag tag-amber">' + U.clock(s.sec) + '</span>' +
            '<div class="grow"><div class="t" style="white-space:normal">' + esc(q.stem.slice(0, 56)) + (q.stem.length > 56 ? '…' : '') + '</div>' +
            '<div class="m">' + esc(q.subject) + ' · ' + esc(q.chapter) + ' · 用时是平均值的 ' + s.ratio + ' 倍 · ' +
              (s.status === 'correct' ? '答对了但太慢' : (s.status === 'blank' ? '没答' : '答错')) + '</div></div>' +
            '<button class="btn btn-sm" data-act="view-q" data-qid="' + q.id + '">查看</button></div>';
        }).join('') + '</div></div>'
      : '';

    const blankCard = an.blank.length
      ? '<div class="card mt16"><div class="card-title">没来得及做的题（' + an.blank.length + '）</div>' +
        '<div class="card-desc">这些题直接按 0 分算。先把它们补进错题本，比反复刷会的题有用。</div>' +
        '<div class="chips">' + an.blank.slice(0, 12).map(b => {
          const q = app.qmap.get(b.qid);
          return q ? '<span class="chip" data-act="view-q" data-qid="' + q.id + '">' + esc(q.subject) + ' · ' + esc(q.chapter) + '</span>' : '';
        }).join('') + '</div></div>'
      : '';

    const target = an.target;
    const targetCard = statCard('目标分对比',
      (target.reached ? '+' : '') + target.diff,
      '分',
      '目标 ' + target.score + ' / 本卷 ' + target.total + '，' + (target.reached ? '达标' : '差 ' + Math.abs(target.diff) + ' 分'));

    const wrongList = wrongs.length ? '<div class="card mt16"><div class="card-title">错题与薄弱点（' + wrongs.length + '）</div>' +
      '<div class="list">' + wrongs.map(d => {
        const q = app.qmap.get(d.qid);
        if (!q) return '';
        return '<div class="list-row" style="align-items:flex-start">' +
          '<span class="tag tag-red">' + esc(q.subject) + '</span>' +
          '<div class="grow"><div class="t" style="white-space:normal">' + esc(q.stem.slice(0, 60)) + (q.stem.length > 60 ? '…' : '') + '</div>' +
          '<div class="m">' + (q.type === 'essay' ? '自评得分 ' + d.gained : '正确答案 ' + (q.answer || []).join('') + '，你的答案 ' + (d.choice.join('') || '未答')) + '</div></div>' +
          '<button class="btn btn-sm" data-act="view-q" data-qid="' + q.id + '">查看</button></div>';
      }).join('') + '</div></div>' : '';

    return '<div class="card" style="text-align:center;padding:32px 24px">' +
      '<div class="muted small">408 模拟考试 · ' + U.dateTime(r.finishedAt) + '</div>' +
      '<div style="font-size:52px;font-weight:650;letter-spacing:-1.5px;line-height:1.1;margin:8px 0">' + r.totalScore + '<span style="font-size:20px;color:var(--muted);font-weight:400"> / ' + r.maxScore + '</span></div>' +
      '<div class="muted">得分率 ' + U.pct(rate, 1) + ' · 用时 ' + U.humanDuration(r.usedSec) + ' / 限时 ' + r.durationMin + ' 分钟' + (an.avgSec ? ' · 平均 ' + an.avgSec + ' 秒/题' : '') + '</div>' +
      '<div class="grid grid-3 mt24" style="text-align:left">' +
        statCard('客观题正确率', U.pct(objRate, 0), '', r.objectiveRight + '/' + r.objectiveCount + ' 题') +
        targetCard +
        statCard('错题数', wrongs.length, '题', '仅答错的进入错题本，未答按 0 分') +
      '</div>' +
      '<div class="row mt24" style="justify-content:center">' +
        '<button class="btn" data-act="nav" data-route="home">返回首页</button>' +
        '<button class="btn" data-act="nav" data-route="wrong">看错题本</button>' +
        '<button class="btn btn-primary" data-act="nav" data-route="exam">再考一套</button>' +
      '</div>' +
    '</div>' +
    '<div class="card mt16"><div class="card-title">各科得分</div><div class="card-desc">按本卷实际抽到的分值统计（真题为 45 / 45 / 35 / 25）</div>' + subjBars + '</div>' +
    chapterCard + slowCard + blankCard + wrongList;
  }

  /* ================= 错题本 / 收藏 ================= */

  function viewWrong() {
    const ids = Object.keys(app.state.wrong);
    if (!ids.length) return emptyBlock('错题本还是空的', '练习或考试中答错的题会自动收集到这里，连续答对两次会自动标记为「已掌握」，30 天后抽查一次。');

    app.ui = app.ui || {};
    const subj = app.ui.wrongSubject || '';
    const reasonFilter = app.ui.wrongReason || '';
    let list = ids.map(id => ({ q: app.qmap.get(id), w: app.state.wrong[id] })).filter(x => x.q);
    if (subj) list = list.filter(x => x.q.subject === subj);
    if (reasonFilter) {
      list = list.filter(x => reasonFilter === 'none'
        ? !x.w.reason
        : x.w.reason === reasonFilter);
    }
    list.sort((a, b) => (b.w.lastAt || '').localeCompare(a.w.lastAt || ''));

    const reasonCount = {};
    ids.forEach(id => { const r = app.state.wrong[id].reason || 'none'; reasonCount[r] = (reasonCount[r] || 0) + 1; });
    const filterChips = '<div class="chips">' +
      '<span class="chip' + (!reasonFilter ? ' on' : '') + '" data-act="reason-filter" data-reason="">全部 ' + ids.length + '</span>' +
      C.REASONS.map(r => '<span class="chip' + (reasonFilter === r.key ? ' on' : '') + '" data-act="reason-filter" data-reason="' + r.key + '">' +
        esc(r.label) + (reasonCount[r.key] ? ' ' + reasonCount[r.key] : '') + '</span>').join('') +
      '<span class="chip' + (reasonFilter === 'none' ? ' on' : '') + '" data-act="reason-filter" data-reason="none">未标错因' +
        (reasonCount.none ? ' ' + reasonCount.none : '') + '</span>' +
    '</div>';

    const today = C.dateStr();
    const rows = list.map(({ q, w }) => {
      const p = app.state.progress[q.id] || {};
      const mastered = w.mastered === 2;
      const days = p.due ? C.dueDiff(p.due, today) : null;
      const dueTxt = !p.due ? '' : (days > 0 ? '逾期 ' + days + ' 天'
        : (days === 0 ? '今天该复习' : p.due.slice(5) + ' 复习'));
      return '<div class="list-row">' +
        '<span class="tag tag-subject">' + esc(q.subject) + '</span>' +
        '<div class="grow"><div class="t">' + esc(q.stem.slice(0, 70)) + (q.stem.length > 70 ? '…' : '') + '</div>' +
        '<div class="m">' + esc(q.chapter) + ' · 错 ' + w.wrongCount + ' 次 · 累计作答 ' + (p.attempts || 1) + ' 次' +
          (dueTxt ? ' · ' + dueTxt : '') + '</div>' +
        '<div class="chips mt8">' + C.REASONS.map(r =>
          '<span class="chip chip-sm' + (w.reason === r.key ? ' on' : '') + '" data-act="set-reason" data-qid="' + q.id + '" data-reason="' + r.key + '">' + esc(r.label) + '</span>'
        ).join('') + '</div></div>' +
        (mastered ? '<span class="tag tag-green">已掌握</span>' : '<span class="tag tag-amber">待攻克</span>') +
        '<button class="btn btn-sm" data-act="review-one" data-qid="' + q.id + '">重做</button>' +
        '<button class="btn btn-sm btn-ghost" data-act="toggle-mastered" data-qid="' + q.id + '">' + (mastered ? '取消标记' : '标为已掌握') + '</button>' +
        '<button class="btn btn-sm btn-ghost" data-act="wrong-remove" data-qid="' + q.id + '" title="从错题本移除">移除</button>' +
      '</div>';
    }).join('');

    return '<div class="card"><div class="card-head">' +
      '<div><div class="card-title">错题本</div>' +
      '<div class="card-desc mb0">共 ' + ids.length + ' 题 · 连续答对 2 次自动「已掌握」，30 天后抽查' +
        (reasonCount.none ? ' · ' + reasonCount.none + ' 题还没标错因' : '') + '</div></div>' +
      '<div class="right">' +
        '<select class="select" style="width:150px" data-act="wrong-filter">' +
          '<option value="">全部科目</option>' +
          C.SUBJECTS.map(s => '<option value="' + esc(s.name) + '"' + (subj === s.name ? ' selected' : '') + '>' + esc(s.name) + '</option>').join('') +
        '</select>' +
        '<button class="btn btn-primary" data-act="redo-wrong">重做全部错题</button>' +
        '<button class="btn btn-sm btn-ghost" data-act="wrong-clear" title="清空错题本">清空</button>' +
      '</div></div>' +
      filterChips +
      (list.length ? '<div class="list mt12">' + rows + '</div>' : '<div class="empty">这个错因下还没有题</div>') +
      '</div>';
  }

  function viewFav() {
    const ids = Object.keys(app.state.fav);
    if (!ids.length) return emptyBlock('还没有收藏题目', '答题时点击「☆ 收藏本题」即可收藏，考前集中突破很好用。');
    const rows = ids.map(id => {
      const q = app.qmap.get(id);
      if (!q) return '';
      return '<div class="list-row">' +
        '<span class="tag tag-subject">' + esc(q.subject) + '</span>' +
        '<div class="grow"><div class="t">' + esc(q.stem.slice(0, 70)) + (q.stem.length > 70 ? '…' : '') + '</div>' +
        '<div class="m">' + esc(q.chapter) + ' · 收藏于 ' + U.dateTime(app.state.fav[id].addedAt) + '</div></div>' +
        '<button class="btn btn-sm" data-act="view-q" data-qid="' + q.id + '">查看</button>' +
        '<button class="btn btn-sm btn-ghost" data-act="toggle-fav" data-qid="' + q.id + '">取消收藏</button>' +
      '</div>';
    }).join('');
    return '<div class="card"><div class="card-head"><div><div class="card-title">收藏夹</div>' +
      '<div class="card-desc mb0">共 ' + ids.length + ' 题</div></div>' +
      '<div class="right"><button class="btn btn-primary" data-act="redo-fav">练习收藏题</button></div></div>' +
      '<div class="list">' + rows + '</div></div>';
  }

  function emptyBlock(title, desc) {
    return '<div class="card"><div class="empty"><span class="big">○</span>' + esc(title) +
      '<div class="small mt8">' + esc(desc) + '</div>' +
      '<div class="mt16"><button class="btn btn-primary" data-act="nav" data-route="practice">去练习</button></div></div></div>';
  }

  /* ================= 统计 ================= */

  function viewStats() {
    const st = C.computeStats(app.state, app.questions);
    const exams = app.state.exams.filter(e => e.finishedAt);
    const m = st.mastered;

    const donutSvg = U.donut([
      { label: '已掌握', value: m[2] || 0, color: '#17a673' },
      { label: '复习中', value: m[1] || 0, color: '#f59e0b' },
      { label: '待攻克', value: m[0] || 0, color: '#e1554f' }
    ], { size: 156, thickness: 15, centerTop: st.wrongCount, centerSub: '错题总数' });

    const subjRows = st.bySubject.map(s => {
      const acc = s.attempts ? s.correct / s.attempts : 0;
      const cover = s.total ? s.answered / s.total : 0;
      return '<tr><td>' + esc(s.name) + '</td>' +
        '<td class="num">' + s.total + '</td>' +
        '<td class="num">' + s.answered + '</td>' +
        '<td class="num">' + (s.attempts ? U.pct(acc, 1) : '—') + '</td>' +
        '<td class="num">' + U.pct(cover, 0) + '</td>' +
        '<td class="num">' + s.attempts + '</td></tr>';
    }).join('');

    const examRows = exams.slice().reverse().map(e =>
      '<tr><td>' + U.dateTime(e.finishedAt) + '</td>' +
      '<td class="num">' + e.totalScore + '/' + e.maxScore + '</td>' +
      '<td class="num">' + (e.objectiveCount ? U.pct(e.objectiveRight / e.objectiveCount, 0) : '—') + '</td>' +
      '<td class="num">' + U.humanDuration(e.usedSec) + '</td></tr>').join('');

    return '<div class="grid grid-4">' +
        statCard('累计作答', st.attempts, '次', '覆盖 ' + st.answeredUnique + ' 道题') +
        statCard('平均正确率', st.attempts ? U.pct(st.accuracy, 1) : '—', '', '共答对 ' + st.correct + ' 次') +
        statCard('连续学习', st.streak, '天', '累计学习 ' + st.activeDays + ' 天') +
        statCard('今日进度', st.todayCount + '/' + st.goal, '题', st.todayCorrect + ' 题答对') +
      '</div>' +

      '<div class="grid grid-2 mt16">' +
        '<div class="card"><div class="card-title">近 14 天刷题量</div>' +
          '<div class="card-desc">柱状只是数量，趋势看折线</div>' +
          U.lineChart(st.last14.map(d => ({ label: d.date.slice(5), value: d.count })), { height: 176 }) + '</div>' +
        '<div class="card"><div class="card-title">错题掌握度</div>' +
          '<div class="card-desc">连续答对两次自动转为「已掌握」</div>' +
          '<div class="row" style="justify-content:space-around">' + donutSvg +
          '<div>' + [['已掌握', m[2], '#17a673'], ['复习中', m[1], '#f59e0b'], ['待攻克', m[0], '#e1554f']].map(x =>
            '<div class="row small" style="gap:8px;margin:6px 0"><i style="width:10px;height:10px;border-radius:3px;background:' + x[2] + ';display:inline-block"></i>' +
            '<span class="muted" style="width:56px">' + x[0] + '</span><b>' + (x[1] || 0) + '</b></div>').join('') +
          '</div></div></div>' +
      '</div>' +

      '<div class="card mt16"><div class="card-title">各科掌握情况</div>' +
        '<table class="tbl"><thead><tr><th>科目</th><th class="num">题量</th><th class="num">已做</th><th class="num">正确率</th><th class="num">覆盖率</th><th class="num">作答次数</th></tr></thead>' +
        '<tbody>' + subjRows + '</tbody></table></div>' +

      weakCard() + reasonCard() +

      '<div class="card mt16"><div class="card-title">考试记录</div>' +
        (exams.length
          ? '<table class="tbl"><thead><tr><th>时间</th><th class="num">得分</th><th class="num">客观题正确率</th><th class="num">用时</th></tr></thead><tbody>' + examRows + '</tbody></table>'
          : '<div class="empty">还没有考试记录，<button class="btn btn-sm" data-act="nav" data-route="exam">去模考</button></div>') +
      '</div>';
  }

  /** 薄弱章节 × 分值权重榜单（批次 1） */
  function weakCard() {
    const chapters = C.chapterStats(app.state, app.questions);
    const done = chapters.filter(c => !c.untouched);
    const untouched = chapters.filter(c => c.untouched);
    const top = done.slice(0, 8);

    if (!top.length) {
      return '<div class="card mt16"><div class="card-title">薄弱章节</div>' +
        '<div class="empty">还没有作答记录，先去做一组题，这里会自动排出薄弱章节。</div></div>';
    }

    const rows = top.map(c => {
      const acc = c.rate == null ? 0 : c.rate;
      return '<tr><td>' + esc(c.subject) + '</td><td>' + esc(c.chapter) + '</td>' +
        '<td class="num">' + c.total + '</td>' +
        '<td class="num">' + c.points + '</td>' +
        '<td class="num">' + U.pct(acc, 0) + '</td>' +
        '<td class="num"><b style="color:' + (c.weakScore >= 4 ? 'var(--red)' : (c.weakScore >= 2 ? 'var(--amber)' : 'var(--text-2)')) + '">' + c.weakScore + '</b></td>' +
        '<td class="num"><button class="btn btn-sm" data-act="practice-chapter" data-subject="' + esc(c.subject) + '" data-chapter="' + esc(c.chapter) + '">去练</button></td></tr>';
    }).join('');

    return '<div class="card mt16"><div class="card-head">' +
      '<div><div class="card-title">薄弱章节（按分值加权）</div>' +
      '<div class="card-desc mb0">缺口分 = 章节总分值 × (1 − 正确率)，越高越该补' +
        (untouched.length ? ' · 另有 ' + untouched.length + ' 个章节还没开始' : '') + '</div></div>' +
      '<div class="right"><button class="btn btn-primary" data-act="supplement-weak">一键补 20 题</button></div></div>' +
      '<table class="tbl"><thead><tr><th>科目</th><th>章节</th><th class="num">题量</th><th class="num">分值</th><th class="num">正确率</th><th class="num">缺口分</th><th class="num">操作</th></tr></thead>' +
      '<tbody>' + rows + '</tbody></table></div>';
  }

  /** 错因分布（批次 1） */
  function reasonCard() {
    const r = C.reasonStats(app.state);
    if (!r.total) return '';
    const max = Math.max(1, ...r.list.map(x => x.count));
    const rows = r.list.map(x =>
      '<div class="subj-bar"><div class="nm">' + esc(x.label) + '</div>' +
      '<div class="pbar"><div class="progress"><i style="width:' + (x.count / max * 100).toFixed(1) + '%"></i></div></div>' +
      '<div class="pc">' + x.count + ' 题</div></div>').join('');
    return '<div class="card mt16"><div class="card-title">错因分布</div>' +
      '<div class="card-desc">' + (r.untagged ? '还有 ' + r.untagged + ' 题没标错因，去错题本补上会更准' : '全部错题都标了错因') + '</div>' +
      rows + '</div>';
  }

  /* ===== 全局搜索（批次 3） ===== */

  function searchHits() {
    const kw = String(app.searchQ || '').trim().toLowerCase();
    if (!kw) return [];
    const hits = [];
    app.questions.forEach(q => {
      const hay = [
        q.stem, q.chapter, q.subject, q.explanation, q.answerText,
        (q.options || []).map(o => o.text).join(' '),
        (q.tags || []).join(' ')
      ].join(' ').toLowerCase();
      if (hay.indexOf(kw) >= 0) hits.push(q);
    });
    return hits;
  }

  function searchResultsHtml() {
    const kw = String(app.searchQ || '').trim();
    if (!kw) return '';
    const hits = searchHits();
    if (!hits.length) return '<div class="empty">没搜到，换个关键词试试</div>';
    return '<div class="muted small" style="margin-bottom:8px">共 ' + hits.length + ' 条' + (hits.length > 50 ? '，显示前 50 条' : '') + '</div>' +
      hits.slice(0, 50).map(q => {
        const p = app.state.progress[q.id];
        const w = app.state.wrong[q.id];
        const stat = w ? (w.mastered === 2 ? '已掌握' : '待攻克') : (p ? '做对过' : '没做过');
        return '<div class="list-row">' +
          '<span class="tag tag-subject">' + esc(q.subject) + '</span>' +
          '<div class="grow"><div class="t" style="white-space:normal">' + esc(q.stem.slice(0, 70)) + (q.stem.length > 70 ? '…' : '') + '</div>' +
          '<div class="m">' + esc(q.chapter) + ' · ' + esc(C.TYPE_LABELS[q.type] || q.type) + ' · ' + stat +
            ((q.tags || []).length ? ' · ' + esc((q.tags || []).slice(0, 3).join(' / ')) : '') + '</div></div>' +
          '<button class="btn btn-sm" data-act="view-q" data-qid="' + q.id + '">查看</button></div>';
      }).join('');
  }

  function viewSearch() {
    return '<div class="card"><div class="card-title">全局搜索</div>' +
      '<div class="card-desc">搜题干、选项、解析、章节、标签。Ctrl+K 随时调出，搜索框里按 Esc 清空。</div>' +
      '<input class="input" id="searchInput" placeholder="如：拥塞窗口 / TLB / 拓扑排序 / 2019真题" value="' + esc(app.searchQ || '') + '" />' +
      '<div class="list mt16" id="searchResults">' + searchResultsHtml() + '</div></div>';
  }

  /* ================= 题库管理（批次 8：题库包） ================= */

  function packList() {
    return (app.bank.files || []).filter(f => f.kind === 'pack');
  }

  function legacyFiles() {
    return (app.bank.files || []).filter(f => f.kind !== 'pack');
  }

  function fmtSize(n) {
    if (!n) return '0 B';
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    return (n / 1024 / 1024).toFixed(1) + ' MB';
  }

  function packRow(f) {
    const subs = (f.subjects || []).join('、') || '未分类';
    return '<div class="list-row pack-row' + (f.enabled === false ? ' off' : '') + '">' +
      '<div class="grow">' +
        '<div class="t"><b>' + esc(f.name || f.id || f.file) + '</b>' +
          '<span class="tag tag-subject" style="margin-left:8px">v' + esc(f.version || '1') + '</span>' +
          (f.scene && C.SCENE_MAP[f.scene] ? '<span class="tag" style="margin-left:6px">' + esc(C.SCENE_MAP[f.scene].short) + '</span>' : '') +
          (f.enabled === false ? '<span class="tag" style="margin-left:6px;background:#fee2e2;color:#991b1b">已停用</span>' : '') +
        '</div>' +
        '<div class="m">' + f.count + ' 题 · ' + esc(subs) + ' · ' + fmtSize(f.size) +
          (f.assets ? ' · ' + f.assets + ' 张图' : '') + ' · ' + U.dateTime(f.mtime) + '</div>' +
        (f.description ? '<div class="m small muted" style="margin-top:2px">' + esc(f.description) + '</div>' : '') +
      '</div>' +
      '<div class="row" style="gap:6px;flex:0 0 auto">' +
        '<button class="switch' + (f.enabled !== false ? ' on' : '') + '" data-act="pack-toggle" data-id="' + esc(f.id || f.file) + '" aria-label="启用/停用"></button>' +
        '<button class="btn btn-sm" data-act="pack-export" data-id="' + esc(f.id || f.file) + '">导出</button>' +
        '<button class="btn btn-sm btn-danger" data-act="pack-del" data-id="' + esc(f.id || f.file) + '" data-name="' + esc(f.name || f.file) + '">删除</button>' +
      '</div></div>';
  }

  function legacyRow(f) {
    return '<div class="list-row">' +
      '<div class="grow"><div class="t mono">' + esc(f.file) + '</div>' +
      '<div class="m">' + f.count + ' 题 · ' + (f.subjects || []).join('、') + ' · ' + U.dateTime(f.mtime) + '</div></div>' +
      '<button class="btn btn-sm btn-danger" data-act="del-bank" data-file="' + esc(f.file) + '">删除</button>' +
      '</div>';
  }

  function wizardHtml() {
    const w = app.packWizard || { step: 0 };
    if (w.step === 1 && w.preview) return wizardPreview(w);
    if (w.step === 2) return wizardDone(w);
    return wizardPick();
  }

  function wizardPick() {
    return '<div class="card mt16"><div class="card-head">' +
      '<div><div class="card-title">导入题库包</div>' +
      '<div class="card-desc mb0">选一份文件，或选一个题库包文件夹。导入前先预览校验，确认后才写进题库。</div></div>' +
      '<div class="right"><button class="btn btn-sm" data-act="pack-open-dir">打开题库包目录</button></div></div>' +
      '<div class="wizard-steps"><span class="step on">1 选择来源</span><span class="step">2 预览校验</span><span class="step">3 完成</span></div>' +
      '<div class="row mt12">' +
        '<button class="btn btn-primary" data-act="pack-pick-file">选择题库文件…</button>' +
        '<button class="btn" data-act="pack-pick-dir">选择题库包文件夹…</button>' +
      '</div>' +
      '<div class="hint mt12">支持：题库包 JSON（manifest + items + groups）、旧的 JSON 题目数组、CSV 表格、Markdown 手写题库。</div></div>';
  }

  function wizardPreview(w) {
    const p = w.preview;
    const src = w.source || {};
    const subs = Object.keys(p.stats.subjects || {}).map(k => k + ' ' + p.stats.subjects[k] + ' 题').join('　');
    const types = Object.keys(p.stats.types || {}).map(k => (C.TYPE_LABELS[k] || k) + ' ' + p.stats.types[k]).join('　');
    const sample = (p.sample || []).map((s, i) =>
      '<div class="sample-item"><div class="t">' + (i + 1) + '. ' + esc(s.stem) + (s.stem.length >= 80 ? '…' : '') + '</div>' +
      '<div class="m">' + esc(s.subject) + ' · ' + esc(s.chapter) + ' · ' + esc(C.TYPE_LABELS[s.type] || s.type) +
      ' · ' + s.options + ' 个选项 · 答案 ' + esc(s.answer || '—') + '</div></div>').join('');
    const errs = (p.errors || []).length
      ? '<div class="explain bad mt8"><div class="head">' + p.errors.length + ' 条未通过校验（这些题会被跳过）</div>' +
        p.errors.slice(0, 8).map(e => '<div class="small">· ' + esc(e) + '</div>').join('') + '</div>'
      : '<div class="verdict good mt8">校验通过，没有发现问题</div>';
    const same = packList().find(f => f.id === (p.manifest && p.manifest.id));
    const conflict = same
      ? '<div class="conflict mt12"><div class="head">已经有同名题库包「' + esc(same.name) + '」' +
        (same.version ? '（v' + esc(same.version) + '）' : '') + '，这次要怎么办？</div>' +
        '<label class="radio-row"><input type="radio" name="packMode" value="overwrite"' + (w.mode !== 'copy' ? ' checked' : '') + ' />' +
          '<span><b>覆盖更新</b>：用新内容替换旧包，题目 ID 不变，历史作答记录继续有效</span></label>' +
        '<label class="radio-row"><input type="radio" name="packMode" value="copy"' + (w.mode === 'copy' ? ' checked' : '') + ' />' +
          '<span><b>作为新包导入</b>：另存一份副本，两份同时存在</span></label></div>'
      : '';

    return '<div class="card mt16"><div class="card-head">' +
      '<div><div class="card-title">预览：' + esc((p.manifest && p.manifest.name) || src.name || '题库包') + '</div>' +
      '<div class="card-desc mb0">来源 ' + esc(src.name || '') + ' · 识别为 ' + esc(p.kind === 'pack' ? '题库包' : p.kind === 'markdown' ? 'Markdown' : p.kind === 'csv' ? 'CSV' : '题目数组') +
      (p.manifest && p.manifest.version ? ' · v' + esc(p.manifest.version) : '') + '</div></div>' +
      '<div class="right"><span class="big-num">' + p.count + '</span><span class="muted">题</span></div></div>' +
      '<div class="wizard-steps"><span class="step done">1 选择来源</span><span class="step on">2 预览校验</span><span class="step">3 完成</span></div>' +
      '<div class="small" style="line-height:1.9"><b>科目</b>：' + esc(subs || '未分类') + '<br><b>题型</b>：' + esc(types) + '</div>' +
      errs + conflict +
      (sample ? '<div class="card-title mt16">前几道题长这样</div><div class="samples">' + sample + '</div>' : '') +
      '<div class="row mt12">' +
        '<button class="btn" data-act="pack-back">上一步</button>' +
        '<button class="btn btn-primary" data-act="pack-confirm">确认导入 ' + p.count + ' 题</button>' +
      '</div></div>';
  }

  function wizardDone(w) {
    const r = w.result || {};
    return '<div class="card mt16"><div class="card-title">导入完成</div>' +
      '<div class="wizard-steps"><span class="step done">1 选择来源</span><span class="step done">2 预览校验</span><span class="step on">3 完成</span></div>' +
      '<div class="verdict good">已导入「' + esc(r.name || '题库包') + '」共 ' + (r.added || 0) + ' 题</div>' +
      ((r.errors || []).length ? '<div class="small muted mt8">另有 ' + r.errors.length + ' 条未通过校验，已跳过</div>' : '') +
      '<div class="row mt12"><button class="btn btn-primary" data-act="pack-again">再导入一个</button>' +
      '<button class="btn" data-act="pack-goto-list">看看题库列表</button></div></div>';
  }

  function subjectShort(name) {
    const all = [].concat.apply([], C.SCENES.map(s => s.subjects || []));
    const hit = all.find(s => s.name === name);
    return (hit && hit.short) || String(name || '').slice(0, 4);
  }

  function viewBank() {
    const packs = packList();
    const legacy = legacyFiles();
    const disabled = packs.filter(f => f.enabled === false).length;
    const bySub = {};
    app.bank.questions.forEach(q => { bySub[q.subject] = (bySub[q.subject] || 0) + 1; });

    return '<div class="grid grid-4">' +
        statCard('题目总数', app.bank.questions.length, '题', packs.length + ' 个包 + ' + legacy.length + ' 份旧文件') +
        statCard('题库包', packs.length, '个', disabled ? disabled + ' 个已停用' : '全部启用') +
        statCard('科目', Object.keys(bySub).length, '科', Object.keys(bySub).slice(0, 4).map(subjectShort).join(' / ')) +
        statCard('题库目录', Math.round(((app.bank.files || []).reduce((n, f) => n + (f.size || 0), 0)) / 1024 / 1024 * 10) / 10, 'MB', '含题图') +
      '</div>' +

      wizardHtml() +

      '<div class="card mt16"><div class="card-head">' +
        '<div><div class="card-title">我的题库</div>' +
        '<div class="card-desc mb0">停用只是不参与出题，题目和作答记录都还在；删除会连文件一起删掉。</div></div>' +
      '</div>' +
        '<div class="list">' + (packs.length ? packs.map(packRow).join('') : '<div class="empty">还没有题库包，先导入一个吧</div>') + '</div>' +
        (legacy.length ? '<details class="legacy-box"><summary>旧格式文件 ' + legacy.length + ' 份（单个 JSON，可继续用，也可以导成题库包）</summary>' +
          '<div class="list">' + legacy.map(legacyRow).join('') + '</div></details>' : '') +
        '<div class="hint mt12">题库包位置：<span class="mono small">' + esc(app.bank.packsDir || app.bank.bankDir || '') + '</span></div>' +
      '</div>' +

      '<div class="card mt16"><div class="card-title">题库包长什么样</div>' +
        '<pre class="code-block">题库包/                      ← 一个文件夹就是一个包\n' +
        '  manifest.json   { "id": "cs408", "name": "408 真题", "version": "2", "subject": "数据结构" }\n' +
        '  items.json      [ { "stem": "题干", "options": ["A","B"], "answer": "A", "chapter": "树" } ]\n' +
        '  groups.json     [ { "id": "g1", "material": "共用材料，会拼到题干前面" } ]\n' +
        '  assets/         题干里写 assets/1.png，导入后自动指向包内图片</pre>' +
        '<div class="small" style="line-height:1.9;margin-top:8px">' +
        '· <b>Markdown 也行</b>：<span class="mono">## 1. 【单选】题干</span> 换行写 <span class="mono">A. 选项</span>，再来 <span class="mono">答案：B</span>、<span class="mono">解析：…</span>；' +
        '多选把答案写成 <span class="mono">AB</span>，章节用 <span class="mono">@章节：树</span> 标。<br>' +
        '· <b>CSV</b> 表头：<span class="mono">科目,章节,题型,题干,选项A,选项B,选项C,选项D,答案,解析,难度,分值,标签</span>，可用下面的模板。<br>' +
        '· 题目 ID 由「科目+章节+题干」生成，同一道题重复导入不会重复计数，历史作答也不丢。</div>' +
        '<div class="row mt12">' +
          '<button class="btn btn-sm" data-act="save-template" data-value="csv">下载 CSV 模板</button>' +
          '<button class="btn btn-sm" data-act="save-template" data-value="json">下载 JSON 模板</button>' +
          '<button class="btn btn-sm" data-act="save-template" data-value="pack">下载题库包模板</button>' +
          '<button class="btn btn-sm" data-act="save-template" data-value="markdown">下载 Markdown 模板</button>' +
        '</div></div>' +

      '<div class="card mt16"><div class="card-title">旧格式：直接粘贴</div>' +
        '<div class="card-desc">临时贴一小段 JSON / CSV 用，会存成一个单独的文件，不进题库包。</div>' +
        '<textarea class="textarea" id="bankText" placeholder="把 JSON 或 CSV 内容粘贴到这里，然后点「导入」">' + esc(app.bankText || '') + '</textarea>' +
        '<div class="row mt12">' +
          '<button class="btn" data-act="import-text">导入粘贴的内容</button>' +
          '<button class="btn" data-act="import-file">从文件导入…</button>' +
        '</div>' +
        (app.importResult ? importResultHtml() : '') +
      '</div>';
  }

  function importResultHtml() {
    const r = app.importResult;
    const okLine = r.ok ? '<div class="verdict good">已导入 ' + r.added + ' 题' + (r.file ? '（' + esc(r.file) + '）' : '') + '</div>' : '<div class="verdict bad">导入失败</div>';
    const errs = (r.errors || []).length
      ? '<div class="explain bad mt8"><div class="head">以下内容未通过校验</div>' + r.errors.map(e => '<div class="small">· ' + esc(e) + '</div>').join('') + '</div>'
      : '';
    return '<div class="mt12">' + okLine + errs + '</div>';
  }

  /* ================= 首启引导：选择你的考试 ================= */

  function viewOnboard() {
    const picked = app._onboardPick || (app.state.settings.scenes || ['kaoyan']).slice();
    const cards = C.SCENES.map(s => {
      const on = picked.indexOf(s.id) >= 0;
      return '<div class="ob-card' + (on ? ' on' : '') + '" data-act="ob-pick" data-scene="' + s.id + '">' +
        '<div class="ob-check">' + (on ? '✓' : '') + '</div>' +
        '<div class="ob-short">' + esc(s.short) + '</div>' +
        '<div class="ob-name">' + esc(s.name) + '</div>' +
        '<div class="ob-tag">' + esc(s.tag) + '</div>' +
        '<div class="ob-desc">' + esc(s.desc) + '</div>' +
      '</div>';
    }).join('');
    const none = picked.length === 0;
    return '<div class="ob-wrap">' +
      '<div class="ob-head">' +
        '<h2>先选一下你要考什么</h2>' +
        '<p>可以多选（比如自己考研、对象考公）。每个场景有独立的科目、组卷结构和题库归属，学习记录共用一份，之后在「设置 → 考试场景」里随时能改。</p>' +
      '</div>' +
      '<div class="ob-cards">' + cards + '</div>' +
      '<div class="ob-foot">' +
        '<span class="muted small">' + (none ? '至少选一个' : '已选 ' + picked.length + ' 个') + ' · 之后导入的题库会按科目自动归到对应场景</span>' +
        '<div class="right"><button class="btn btn-primary btn-lg" data-act="ob-done"' + (none ? ' disabled' : '') + '>进入</button></div>' +
      '</div>' +
    '</div>';
  }

  function finishOnboard() {
    const picked = (app._onboardPick || []).filter(id => !!C.SCENE_MAP[id]);
    if (!picked.length) return U.toast('至少选一个场景');
    app.state.settings.scenes = picked;
    app.state.settings.sceneOnboarded = true;
    if (picked.indexOf(app.state.scene) < 0) app.state.scene = picked[0];
    app._onboardPick = null;
    Store.saveState(app.state);
    applyScene();
    render();
    U.toast('已进入「' + scene().name + '」');
  }

  /* ================= 设置 ================= */

  /** 设置页：考试场景（多选启用 + 当前场景） */
  function sceneCard() {
    const on = (app.state.settings.scenes || []).slice();
    return '<div class="card"><div class="card-title">考试场景</div>' +
      '<div class="card-desc">选中的场景会出现在左侧切换器里；每个场景的题库、科目、组卷结构互不打扰，学习记录共用一份。</div>' +
      '<div class="scene-cards">' + C.SCENES.map(s => {
        const enabled = on.indexOf(s.id) >= 0;
        const cur = app.scene === s.id;
        return '<div class="scene-card' + (enabled ? ' on' : '') + '" data-act="scene-toggle" data-scene="' + s.id + '">' +
          '<div class="sc-top"><span class="sc-short">' + esc(s.short) + '</span>' +
          (cur ? '<span class="tag tag-green">当前</span>' : (enabled ? '<span class="tag">已启用</span>' : '<span class="tag">未启用</span>')) + '</div>' +
          '<div class="sc-name">' + esc(s.name) + '</div>' +
          '<div class="sc-tag">' + esc(s.tag) + '</div>' +
          '<div class="sc-desc">' + esc(s.desc) + '</div>' +
          '</div>';
      }).join('') + '</div>' +
      '<div class="hint mt12">启用两个及以上场景时，左侧品牌下方会出现切换按钮；也可以点上面的卡片启停。</div></div>';
  }

  function viewSettings() {
    const s = app.state.settings;
    const p = app.info || {};
    return sceneCard() +
      '<div class="card mt16"><div class="card-title">外观</div><div class="card-desc">主题、字号与试卷版式，点一下立即生效，不需要重启</div>' +
        (window.Theme ? Theme.pickerHtml() : '<div class="hint">外观模块未加载</div>') +
      '</div>' +
      '<div class="grid grid-2 mt16">' +
      '<div class="card"><div class="card-title">学习设置</div><div class="card-desc">修改后立即生效</div>' +
        '<div class="field"><label>每日刷题目标（题）</label>' +
          '<input class="input" id="setGoal" type="number" min="1" max="500" value="' + s.dailyGoal + '" /></div>' +
        '<div class="field"><label>选择题默认分值</label>' +
          '<input class="input" id="setScore" type="number" min="1" max="10" step="0.5" value="' + s.objectiveScore + '" /></div>' +
        '<div class="field"><label>模拟考试时长（分钟）</label>' +
          '<input class="input" id="setExamMinutes" type="number" min="10" max="300" value="' + s.examMinutes + '" /></div>' +
        '<div class="field"><label>模考目标分（150 分制）</label>' +
          '<input class="input" id="setTargetScore" type="number" min="10" max="150" value="' + (s.targetScore || C.TARGET_SCORE_DEFAULT) + '" /></div>' +
        '<div class="list-row" style="padding-left:0;padding-right:0"><div class="grow">' +
          '<div class="t">已掌握 30 天抽查</div>' +
          '<div class="m">连对两次的题 30 天后抽一次；抽查答错自动回到第 1 层</div></div>' +
          '<button class="switch' + (s.reviewCheck !== false ? ' on' : '') + '" data-act="toggle-review-check" aria-pressed="' + (s.reviewCheck !== false) + '"><i></i></button>' +
        '</div>' +
        '<button class="btn btn-primary mt12" data-act="save-settings">保存设置</button>' +
      '</div>' +

      '<div class="card"><div class="card-title">数据</div><div class="card-desc">所有记录只保存在本机，不会上传</div>' +
        '<div class="list">' +
          '<div class="list-row"><div class="grow"><div class="t">导出学习数据</div><div class="m">包含作答记录、错题、收藏、考试成绩</div></div>' +
            '<button class="btn btn-sm" data-act="export-data">导出 JSON</button></div>' +
          '<div class="list-row"><div class="grow"><div class="t">导入学习数据</div><div class="m">从备份文件恢复；会先自动备份当前记录</div></div>' +
            '<button class="btn btn-sm" data-act="import-data">选择文件</button></div>' +
          '<div class="list-row"><div class="grow"><div class="t">清空学习数据</div><div class="m">题目不会删除，只清空作答记录与统计</div></div>' +
            '<button class="btn btn-sm btn-danger" data-act="reset-data">清空</button></div>' +
          '<div class="list-row"><div class="grow"><div class="t">题库文件夹</div><div class="m mono small">' + esc(p.bankDir || '') + '</div></div>' +
            '<button class="btn btn-sm" data-act="open-bank-dir">打开</button></div>' +
        '</div>' +
        '<div class="hint mt12">数据文件：<span class="mono">' + esc(p.stateFile || '') + '</span></div>' +
      '</div>' +
    '</div>' +
    aiCard() +
    '<div class="card mt16"><div class="card-title">关于</div>' +
      '<div class="small muted" style="line-height:2">' +
      '408 刷题 v' + esc(p.version || '1.0.0') + ' · Electron ' + esc(p.electron || '-') + ' · ' + esc(p.platform || '-') + '<br>' +
      '题库结构：' + esc(scene().name) + ' · ' + esc(scene().exam.desc) + '<br>' +
      '快捷键：练习中按 <span class="kbd">A</span>~<span class="kbd">F</span> 选项，<span class="kbd">1</span>~<span class="kbd">6</span> 选项，<span class="kbd">Enter</span> 提交 / 下一题，<span class="kbd">←</span> <span class="kbd">→</span> 翻题，<span class="kbd">F</span> 收藏本题，<span class="kbd">Ctrl</span>+<span class="kbd">J</span> 打开 AI 小助手，<span class="kbd">Esc</span> 关闭弹层。' +
      '</div></div>';
  }

  /* ===== 设置里的 AI 小助手（BYOK） ===== */

  function aiPreset(id) {
    return C.AI_PROVIDER_MAP[id] || C.AI_PROVIDER_MAP.zhipu;
  }

  /** 用量块里的一行数字 */
  function usageCells(label, b, priced) {
    const x = b || { calls: 0, prompt: 0, completion: 0, total: 0, cost: 0, unknownCost: 0 };
    const money = priced === false && x.unknownCost ? '单价未收录' : C.fmtCost(x.cost || 0);
    return '<div class="usage-cell"><div class="usage-label">' + esc(label) + '</div>' +
      '<div class="usage-main">' + esc(money) + '</div>' +
      '<div class="usage-sub">' + x.calls + ' 次 · 输入 ' + C.fmtTokens(x.prompt) + ' / 输出 ' + C.fmtTokens(x.completion) + ' tokens' +
      (x.cacheHit ? '（缓存命中 ' + C.fmtTokens(x.cacheHit) + '）' : '') + '</div></div>';
  }

  function aiCard() {
    const cfg = app.ai.config || C.normalizeAiConfig({ provider: 'zhipu' });
    const preset = aiPreset(cfg.provider);
    const hasKey = app.ai.hasKey;
    const u = app.aiUsage;
    const price = u && u.price ? u.price : C.aiPrice(cfg);
    const priceLine = price
      ? (price.note || '（自定义单价）') + '，单位：元 / 百万 tokens'
      : '这家（' + (preset.name || cfg.provider) + '）暂未收录官方单价，只统计 token；想算钱就在下面填单价。';
    const usageHtml =
      '<div class="ai-usage-box">' +
        '<div class="row" style="gap:8px;align-items:baseline">' +
          '<b>用量与花费</b><span class="hint grow">按公开单价估算，仅供参考对账，以供应商账单为准</span>' +
          '<button class="btn btn-sm btn-ghost" data-act="ai-usage-refresh">刷新</button>' +
        '</div>' +
        '<div class="usage-grid">' +
          usageCells('今天', u && u.day, !!price) +
          usageCells('累计', u && u.total, !!price) +
        '</div>' +
        '<div class="hint">' + esc(priceLine) + '</div>' +
        (u && u.total && u.total.calls ? '' :
          '<div class="hint">还没有调用记录：问一次 AI 后这里就会累加（每问一次，输入 token 会包含题干和解析，所以比你想的多）。</div>') +
        '<div class="grid grid-2 mt8">' +
          '<div class="field"><label>自定义输入单价（元/百万 tokens）</label>' +
            '<input class="input" id="aiPriceIn" type="number" min="0" step="0.01" value="' +
              (cfg.priceIn == null ? '' : cfg.priceIn) + '" placeholder="' + (price ? price.input : '例如 2') + '" /></div>' +
          '<div class="field"><label>自定义输出单价（元/百万 tokens）</label>' +
            '<input class="input" id="aiPriceOut" type="number" min="0" step="0.01" value="' +
              (cfg.priceOut == null ? '' : cfg.priceOut) + '" placeholder="' + (price ? price.output : '例如 3') + '" /></div>' +
        '</div>' +
        '<div class="row" style="gap:10px">' +
          '<button class="btn btn-sm" data-act="ai-usage-reset">清空用量统计</button>' +
          '<span class="hint grow">清空只删本机的 <span class="mono">ai-usage.json</span>，不影响对话和学习记录。</span>' +
        '</div>' +
      '</div>';
    return '<div class="card mt16"><div class="card-title">AI 小助手（BYOK）</div>' +
      '<div class="card-desc">软件本身不带任何 Key，用你自己的（BYOK）。推荐 DeepSeek（便宜、答得稳），也有智谱 GLM-4-Flash、通义 qwen-flash 这类免费额度；回答是流式的，边算边出字。' +
        'Key 只写在本机 <span class="mono">ai.json</span>，不会出现在导出的学习记录里。</div>' +
      '<div class="grid grid-2">' +
        '<div class="field"><label>模型供应商</label><select class="input" id="aiProvider" data-act="ai-provider">' +
          C.AI_PROVIDERS.map(p => '<option value="' + p.id + '"' + (p.id === cfg.provider ? ' selected' : '') + '>' + esc(p.name) + '</option>').join('') +
        '</select></div>' +
        '<div class="field"><label>模型名</label>' +
          '<input class="input" id="aiModelInput" list="aiModelList" value="' + esc(cfg.model || '') + '" placeholder="' + esc(preset.model || '') + '" />' +
          '<datalist id="aiModelList">' + (preset.models || []).map(m => '<option value="' + esc(m) + '"></option>').join('') + '</datalist>' +
          (preset.models && preset.models.length > 1 ? '<div class="hint">下拉可选：' + esc(preset.models.join(' / ')) + '</div>' : '') +
        '</div>' +
        '<div class="field"><label>Base URL</label>' +
          '<input class="input" id="aiBaseUrl" value="' + esc(cfg.baseUrl || '') + '" placeholder="' + esc(preset.baseUrl || '') + '" /></div>' +
        '<div class="field"><label>API Key</label>' +
          '<input class="input" id="aiKey" type="password" autocomplete="off" value="" placeholder="' +
            (hasKey ? '已保存，留空表示不修改' : (preset.id === 'ollama' ? '本地 Ollama 不需要填' : '粘贴你的 Key')) + '" /></div>' +
      '</div>' +
      '<div class="row" style="gap:10px;flex-wrap:wrap">' +
        '<button class="btn" data-act="ai-test">测试连接</button>' +
        '<button class="btn btn-primary" data-act="ai-save">保存 AI 设置</button>' +
        (preset.keyUrl ? '<button class="btn btn-sm btn-ghost" data-act="ai-key-page">去 ' + esc(preset.name) + ' 拿 Key</button>' : '') +
        '<span class="hint grow" id="aiNote">' + esc(preset.note || '') + '</span>' +
      '</div>' + usageHtml +
    '</div>';
  }

  /** 切换供应商：把 Base URL / 模型名填成该家的默认值（不清空已填的 Key） */
  function applyAiPreset(id) {
    const p = aiPreset(id);
    const setIf = (eid, v) => { const n = document.getElementById(eid); if (n && v) n.value = v; };
    setIf('aiBaseUrl', p.baseUrl);
    setIf('aiModelInput', p.model);
    const list = document.getElementById('aiModelList');
    if (list) list.innerHTML = (p.models || []).map(m => '<option value="' + esc(m) + '"></option>').join('');
    const note = document.getElementById('aiNote');
    if (note) note.textContent = p.note || '';
    const keyEl = document.getElementById('aiKey');
    if (keyEl) keyEl.placeholder = p.id === 'ollama' ? '本地 Ollama 不需要填' : (app.ai.hasKey ? '已保存，留空表示不修改' : '粘贴你的 Key');
  }

  /** 从设置页表单读出 AI 配置（Key 留空则不改变已保存的） */
  function readAiForm() {
    const g = id => { const el = document.getElementById(id); return el ? el.value : ''; };
    const provider = g('aiProvider') || (app.ai.config && app.ai.config.provider) || 'zhipu';
    const num = id => { const v = g(id).trim(); return v === '' ? null : Number(v); };
    return {
      provider: provider,
      baseUrl: g('aiBaseUrl').trim(),
      model: g('aiModelInput').trim(),
      key: g('aiKey').trim(),
      priceIn: num('aiPriceIn'),
      priceOut: num('aiPriceOut')
    };
  }

  /* ================= 题目详情弹层 ================= */

  function viewQuestionModal(qid) {
    const q = app.qmap.get(qid);
    if (!q) return U.toast('题目不存在');
    const p = app.state.progress[qid];
    const w = app.state.wrong[qid];
    const fav = app.state.fav[qid];
    const body =
      '<div class="q-meta"><span class="tag tag-subject">' + esc(q.subject) + '</span>' +
        '<span class="tag">' + esc(q.chapter) + '</span><span class="tag">' + esc(C.TYPE_LABELS[q.type]) + '</span>' +
        '<span class="tag">' + q.score + ' 分</span></div>' +
      '<div class="q-stem">' + mediaHtml(q.stem) + (q.images || []).map(src => '<img class="q-img" src="' + esc(src) + '" alt="题目配图">').join('') + '</div>' +
      (q.type !== 'essay' ? '<div class="opts">' + q.options.map(o =>
        '<div class="opt lock' + ((q.answer || []).includes(o.key) ? ' right' : '') + '">' +
        '<span class="key">' + esc(o.key) + '</span><span>' + mediaHtml(o.text) + '</span></div>').join('') + '</div>' : '') +
      '<div class="explain"><div class="head">' + (q.type === 'essay' ? '参考答案' : '正确答案 ' + (q.answer || []).join('')) + '</div>' +
        (q.type === 'essay' ? '<div>' + mediaHtml(q.answerText) + '</div>' : '') +
        (q.explanation ? '<div class="head" style="margin-top:10px">解析' + explainTag(q) + '</div><div>' + mediaHtml(q.explanation) + '</div>' : '') +
        (explainIsThin(q) ? explainAskRow() : '') + '</div>' +
      '<div class="row small muted mt12" style="gap:16px">' +
        '<span>作答 ' + (p ? p.attempts + ' 次 / 答对 ' + p.correct + ' 次' : '未作答') + '</span>' +
        (w ? '<span>错 ' + w.wrongCount + ' 次</span>' : '') +
        '<span>' + (fav ? '已收藏' : '未收藏') + '</span>' +
      '</div>';

    U.modal({
      title: '题目详情',
      body: body,
      buttons: [
        { label: fav ? '取消收藏' : '收藏', cls: 'btn', act: 'toggle-fav', value: qid },
        w ? { label: '从错题本移除', cls: 'btn-ghost', act: 'wrong-remove', value: qid } : null,
        { label: '关闭', cls: 'btn-primary', act: 'close-modal' }
      ].filter(Boolean)
    });
  }

  /* ================= 事件 ================= */

  function bindEvents() {
    document.addEventListener('click', async (e) => {
      const el = e.target.closest('[data-act]');
      if (!el) return;
      const act = el.dataset.act;
      const val = el.dataset.value;

      switch (act) {
        case 'nav': {
          const target = el.dataset.route;
          if (app.route === 'practice' && app.practice && !app.practice.finished && target !== 'practice') {
            const ok = await U.confirmBox('退出练习？', '当前练习进度会保留在答题卡中，可以直接退出。', '退出');
            if (!ok) return;
          }
          if (target === 'practice' && app.practice && app.practice.finished) app.practice = null;
          if (app.practice) { flushQTime(); stopPracticeClock(); }
          if (target === 'settings') await loadAiUsage();   // 进设置页先刷新用量，别拿开机时的旧数字
          go(target);
          break;
        }
        case 'quick-subject': {
          const sub = el.dataset.subject;
          app.setup.subjects = [sub];
          app.setup.chapters = [];
          go('practice');
          break;
        }
        case 'toggle-subject': {
          const sub = el.dataset.subject;
          const i = app.setup.subjects.indexOf(sub);
          if (i >= 0) app.setup.subjects.splice(i, 1); else app.setup.subjects.push(sub);
          app.setup.chapters = app.setup.chapters.filter(c => app.setup.subjects.includes(c.split('|')[0]));
          render();
          break;
        }
        case 'toggle-chapter': {
          const c = el.dataset.chapter;
          const i = app.setup.chapters.indexOf(c);
          if (i >= 0) app.setup.chapters.splice(i, 1); else app.setup.chapters.push(c);
          render();
          break;
        }
        case 'set-scope': app.setup.scope = val; render(); break;
        case 'set-order': app.setup.order = val; render(); break;
        case 'set-count': app.setup.count = Number(val); render(); break;
        case 'set-year': app.setup.year = val || ''; render(); break;
        case 'start-exam-paper': startExamPaper(el.dataset.year); break;
        case 'start-practice': startPractice(); break;
        case 'restart-practice': app.practice = null; startPractice(); break;
        case 'exit-practice': {
          flushQTime();
          stopPracticeClock();
          if (app.practice && Object.keys(app.practice.judged).length) app.practice.finished = true;
          else { app.practice = null; go('home'); return; }
          render();
          break;
        }
        case 'finish-practice': flushQTime(); stopPracticeClock(); app.practice.finished = true; render(); break;
        case 'opt': {
          const key = el.dataset.key;
          const q = curQ();
          const a = app.practice.answers[q.id] || { choice: [] };
          let choice = (a.choice || []).slice();
          if (q.type === 'multiple') {
            const i = choice.indexOf(key);
            if (i >= 0) choice.splice(i, 1); else choice.push(key);
          } else {
            choice = choice.includes(key) ? [] : [key];   // 再点一次取消选择
          }
          app.practice.answers[q.id] = Object.assign({}, a, { choice: choice });
          Store.saveState(app.state);
          render();
          break;
        }
        case 'submit-answer': submitAnswer(); break;
        case 'prev-q': if (app.practice.idx > 0) { flushQTime(); app.practice.idx--; render(); } break;
        case 'next-q': {
          const p = app.practice;
          flushQTime();
          if (p.idx >= p.items.length - 1) { p.finished = true; stopPracticeClock(); }
          else p.idx++;
          render();
          break;
        }
        case 'goto-q': flushQTime(); app.practice.idx = Number(el.dataset.i); render(); break;
        case 'show-solution': {
          const q = curQ();
          app.practice.answers[q.id] = Object.assign({}, app.practice.answers[q.id], { showSolution: true });
          Store.saveState(app.state);
          render();
          break;
        }
        case 'self-grade': selfGrade(val); break;
        case 'toggle-fav': {
          const qid = el.dataset.qid;
          if (app.state.fav[qid]) delete app.state.fav[qid];
          else app.state.fav[qid] = { addedAt: new Date().toISOString() };
          Store.saveState(app.state);
          render();
          if (document.querySelector('.modal')) viewQuestionModal(qid);
          break;
        }
        case 'toggle-mastered': {
          const qid = el.dataset.qid;
          const w = app.state.wrong[qid];
          if (w) {
            C.markMastered(app.state, qid, w.mastered !== 2);
            Store.saveState(app.state, true);
            render();
            if (document.querySelector('.modal')) viewQuestionModal(qid);
          }
          break;
        }
        case 'wrong-remove': {
          const qid = el.dataset.qid || el.dataset.value;
          const q = app.qmap.get(qid);
          if (!app.state.wrong[qid]) break;
          const ok = await U.confirmBox('从错题本移除？',
            '这题会从错题本和复习计划里消失（作答次数、正确次数这些历史统计保留）。' +
            (q ? '「' + q.stem.slice(0, 26) + '…」' : ''), '移除');
          if (!ok) break;
          C.forgetQuestion(app.state, qid);
          Store.saveState(app.state, true);
          if (document.querySelector('.modal')) U.closeModal();
          render();
          U.toast('已移出错题本');
          break;
        }
        case 'wrong-clear': {
          const n = Object.keys(app.state.wrong).length;
          const ok = await U.confirmBox('清空错题本？',
            '共 ' + n + ' 题会从错题本和复习计划里移除；作答记录、正确率统计仍然保留，导出学习记录也不受影响。', '清空');
          if (!ok) break;
          Object.keys(app.state.wrong).forEach(qid => C.forgetQuestion(app.state, qid));
          Store.saveState(app.state, true);
          render();
          U.toast('错题本已清空');
          break;
        }
        /* ---- 批次 1：复习闭环 ---- */
        case 'start-review': {
          const queue = C.reviewQueue(app.state, app.questions);
          const scope = el.dataset.scope;
          const items = (scope === 'overdue' ? queue.overdue : queue.items).map(x => x.q);
          if (!items.length) return U.toast('今天没有到期的复习');
          startPractice({ items: items, title: scope === 'overdue' ? '逾期复习' : '今日复习' });
          break;
        }
        case 'review-one': {
          const q = app.qmap.get(el.dataset.qid);
          if (!q) return U.toast('题目不存在');
          startPractice({ items: [q], title: '单题复习' });
          break;
        }
        case 'set-reason': {
          const qid = el.dataset.qid;
          const key = el.dataset.reason || '';
          const cur = app.state.wrong[qid] && app.state.wrong[qid].reason;
          C.setReason(app.state, qid, cur === key ? '' : key);
          Store.saveState(app.state, true);
          render();
          if (document.querySelector('.modal')) viewQuestionModal(qid);
          break;
        }
        case 'reason-filter': {
          app.ui = app.ui || {};
          app.ui.wrongReason = el.dataset.reason || '';
          render();
          break;
        }
        case 'signal': {
          const qid = el.dataset.qid;
          const kind = el.dataset.kind;
          const p = C.applySignal(app.state, qid, kind);
          Store.saveState(app.state, true);
          if (p) U.toast(kind === 'hard' ? '已提前：下次 ' + p.due.slice(5) : '已推后：下次 ' + p.due.slice(5));
          render();
          break;
        }
        case 'supplement-weak': {
          const chapters = C.chapterStats(app.state, app.questions);
          const items = C.pickSupplement(app.questions, chapters, 20);
          if (!items.length) return U.toast('题库里没有可补的题');
          startPractice({ items: items, title: '薄弱章节补 20 题' });
          break;
        }
        case 'practice-chapter': {
          const sub = el.dataset.subject, ch = el.dataset.chapter;
          const items = C.pickQuestions(app.questions, { subjects: [sub], chapters: [sub + '|' + ch], count: 10 });
          if (!items.length) return U.toast('这个章节没有题目');
          startPractice({ items: items, title: ch + ' · 10 题' });
          break;
        }
        case 'toggle-review-check': {
          app.state.settings.reviewCheck = app.state.settings.reviewCheck === false;
          Store.saveState(app.state, true);
          render();
          break;
        }
        case 'redo-wrong': {
          const items = Object.keys(app.state.wrong).map(id => app.qmap.get(id)).filter(Boolean);
          if (!items.length) return U.toast('错题本是空的');
          startPractice({ items: items, title: '错题重做' });
          break;
        }
        case 'redo-fav': {
          const items = Object.keys(app.state.fav).map(id => app.qmap.get(id)).filter(Boolean);
          if (!items.length) return U.toast('收藏夹是空的');
          startPractice({ items: items, title: '收藏题练习' });
          break;
        }
        case 'view-q': viewQuestionModal(el.dataset.qid); break;
        case 'start-exam': startExam(); break;
        case 'toggle-essay': {
          app.state.settings.includeEssay = app.state.settings.includeEssay === false ? true : false;
          Store.saveState(app.state);
          render();
          break;
        }
        case 'exam-opt': {
          const key = el.dataset.key;
          const q = app.qmap.get(app.exam.items[app.exam.idx].qid);
          const a = app.exam.answers[q.id] || { choice: [] };
          let choice = (a.choice || []).slice();
          if (q.type === 'multiple') {
            const i = choice.indexOf(key);
            if (i >= 0) choice.splice(i, 1); else choice.push(key);
          } else {
            choice = choice.includes(key) ? [] : [key];   // 再点一次取消选择
          }
          app.exam.answers[q.id] = Object.assign({}, a, { choice: choice });
          render();
          break;
        }
        case 'exam-goto': flushExamTime(); app.exam.idx = Number(el.dataset.i); render(); break;
        case 'exam-prev': if (app.exam.idx > 0) { flushExamTime(); app.exam.idx--; render(); } break;
        case 'exam-next': if (app.exam.idx < app.exam.items.length - 1) { flushExamTime(); app.exam.idx++; render(); } break;
        case 'exam-submit': submitExam(false); break;
        case 'exam-quit': {
          const ok = await U.confirmBox('放弃本次考试？', '本次答题不会计入成绩记录。', '放弃考试');
          if (ok) { stopTimer(); app.exam = null; app.practice = null; go('exam'); }
          break;
        }
        case 'grade-essay': {
          const qid = el.dataset.qid;
          app.exam.grades[qid] = Number(el.dataset.value);
          render();
          break;
        }
        case 'finalize-exam': {
          const un = Object.keys(app.exam.grades).filter(k => app.exam.grades[k] == null);
          if (un.length) {
            const ok = await U.confirmBox('仍有 ' + un.length + ' 题未自评', '未自评的主观题按 0 分计，确定生成成绩单？', '确定');
            if (!ok) return;
          }
          finalizeExam();
          break;
        }
        case 'import-text': {
          const t = (document.getElementById('bankText') || {}).value || '';
          app.bankText = t;
          if (!t.trim()) return U.toast('请先粘贴题库内容');
          const r = await Store.importText(t, '粘贴导入');
          app.importResult = r;
          if (r.ok) { await reloadBank(); app.bankText = ''; }
          render();
          if (r.ok) U.toast('导入成功，新增 ' + r.added + ' 题');
          break;
        }
        case 'import-file': {
          const r = await Store.pickFile();
          if (!r || !r.ok) return;
          const out = await Store.importText(r.text, r.name);
          app.importResult = out;
          if (out.ok) { await reloadBank(); }
          render();
          if (out.ok) U.toast('从「' + r.name + '」导入 ' + out.added + ' 题');
          break;
        }
        case 'save-template': {
          const r = await Store.saveTemplate(val);
          if (r && r.ok) U.toast('模板已保存');
          break;
        }
        case 'open-bank-dir': await Store.openDir(); break;
        case 'pack-open-dir': await Store.packOpenDir(); break;
        case 'ob-pick': {
          const cur = (app._onboardPick || (app.state.settings.scenes || ['kaoyan'])).slice();
          const i = cur.indexOf(el.dataset.scene);
          if (i >= 0) cur.splice(i, 1); else cur.push(el.dataset.scene);
          app._onboardPick = cur;
          render();
          break;
        }
        case 'ob-done': finishOnboard(); break;
        case 'scene-set': setScene(el.dataset.scene); break;
        case 'scene-toggle': {
          const id = el.dataset.scene;
          const list = (app.state.settings.scenes || []).slice();
          const i = list.indexOf(id);
          if (i >= 0) {
            if (list.length === 1) return U.toast('至少留一个场景');
            list.splice(i, 1);
          } else {
            list.push(id);
          }
          app.state.settings.scenes = C.SCENES.map(s => s.id).filter(x => list.indexOf(x) >= 0);
          if (app.state.settings.scenes.indexOf(app.state.scene) < 0) app.state.scene = app.state.settings.scenes[0];
          Store.saveState(app.state);
          applyScene();
          render();
          break;
        }
        case 'pack-pick-file': {
          const r = await Store.packPickFile();
          if (!r || !r.ok) return;
          const pv = await Store.packPreview({ text: r.text, name: r.name });
          if (!pv || !pv.count) { U.toast('没解析出题目：' + ((pv && pv.errors && pv.errors[0]) || '检查文件格式')); return; }
          app.packWizard = { step: 1, source: { kind: 'file', name: r.name, path: r.path, text: r.text }, preview: pv, mode: 'overwrite' };
          render();
          break;
        }
        case 'pack-pick-dir': {
          const r = await Store.packPickDir();
          if (!r || !r.ok) return;
          const pv = await Store.packPreviewDir(r.path);
          if (!pv || !pv.count) { U.toast('这个文件夹里没读到题目：' + ((pv && (pv.error || (pv.errors || [])[0])) || '需要 manifest.json + items.json')); return; }
          app.packWizard = { step: 1, source: { kind: 'dir', name: r.name, path: r.path }, preview: pv, mode: 'overwrite' };
          render();
          break;
        }
        case 'pack-back': {
          app.packWizard = { step: 0 };
          render();
          break;
        }
        case 'pack-confirm': {
          const w = app.packWizard || {};
          if (!w.preview) return;
          const picked = document.querySelector('input[name="packMode"]:checked');
          const mode = picked ? picked.value : 'overwrite';
          const src = w.source || {};
          const payload = { mode: mode, name: src.name, source: src.kind === 'dir' ? '导入（文件夹）' : '导入' };
          if (src.kind === 'dir') payload.dir = src.path; else payload.text = src.text;
          const r = await Store.packCommit(payload);
          if (!r || !r.ok) {
            U.toast('导入失败：' + ((r && (r.message || (r.errors || [])[0])) || '未知错误'));
            return;
          }
          await reloadBank();
          app.packWizard = { step: 2, result: r };
          render();
          U.toast('已导入 ' + r.added + ' 题');
          break;
        }
        case 'pack-again': app.packWizard = { step: 0 }; render(); break;
        case 'pack-goto-list': {
          const el2 = document.querySelector('.pack-row');
          if (el2) el2.scrollIntoView({ block: 'center', behavior: 'smooth' });
          break;
        }
        case 'pack-toggle': {
          const id = el.dataset.id;
          const cur = packList().find(f => (f.id || f.file) === id);
          const next = !(cur && cur.enabled !== false);
          await Store.packSetEnabled({ id: id, enabled: next });
          await reloadBank();
          render();
          U.toast(next ? '已启用「' + ((cur && cur.name) || id) + '」' : '已停用「' + ((cur && cur.name) || id) + '」，题目不会再抽到');
          break;
        }
        case 'pack-export': {
          const r = await Store.packExport(el.dataset.id);
          if (r && r.ok) U.toast('已导出到 ' + r.path);
          break;
        }
        case 'pack-del': {
          const id = el.dataset.id, name = el.dataset.name || id;
          const ok = await U.confirmBox('删除题库包？', '「' + name + '」会连文件一起删除，里面的题目从题库中消失（已产生的作答记录保留）。', '删除');
          if (!ok) return;
          const r = await Store.packDelete(id);
          if (!r || !r.ok) { U.toast((r && r.error) || '删除失败'); return; }
          await reloadBank();
          render();
          U.toast('已删除');
          break;
        }
        case 'del-bank': {
          const f = el.dataset.file;
          const ok = await U.confirmBox('删除题库文件？', '「' + f + '」将被删除，其中的题目会从题库中移除（已产生的作答记录保留）。', '删除');
          if (!ok) return;
          await Store.deleteFile(f);
          await reloadBank();
          render();
          U.toast('已删除');
          break;
        }
        case 'save-settings': {
          const g = Number((document.getElementById('setGoal') || {}).value) || 30;
          const sc = Number((document.getElementById('setScore') || {}).value) || 2;
          const em = Number((document.getElementById('setExamMinutes') || {}).value) || 180;
          const ts = Number((document.getElementById('setTargetScore') || {}).value) || C.TARGET_SCORE_DEFAULT;
          app.state.settings.dailyGoal = g;
          app.state.settings.objectiveScore = sc;
          app.state.settings.examMinutes = em;
          app.state.settings.targetScore = Math.max(10, Math.min(150, ts));
          await Store.saveState(app.state, true);
          U.toast('已保存');
          render();
          break;
        }
        case 'toggle-shuffle': {
          app.state.settings.shuffleOptions = !app.state.settings.shuffleOptions;
          await Store.saveState(app.state);
          U.toast(app.state.settings.shuffleOptions ? '之后开始的练习会打乱选项（含「以上都对」的题不打乱）' : '选项恢复原顺序');
          render();
          break;
        }
        case 'export-data': {
          const r = await Store.exportState(app.state);
          if (r && r.ok) U.toast('已导出');
          break;
        }
        case 'import-data': {
          const r = await Store.importState();
          if (!r || r.canceled) break;
          if (!r.ok) { U.toast(r.error || '导入失败'); break; }
          app.state = await Store.loadState();
          render();
          U.toast('已导入：' + r.counts.progress + ' 题记录 / ' + r.counts.wrong + ' 错题 / ' + r.counts.days + ' 天');
          break;
        }
        case 'reset-data': {
          const ok = await U.confirmBox('清空学习数据？', '作答记录、错题本、收藏、考试成绩都会被清除，且不可恢复。建议先导出备份。', '确认清空');
          if (!ok) return;
          await Store.resetState();
          app.state = C.ensureState({});
          render();
          U.toast('已清空');
          break;
        }
        case 'set-theme': {
          const t = e.target.closest('[data-theme]');
          const val = t && t.dataset.theme;
          if (!val || !window.Theme) break;
          Theme.set({ theme: val });
          render();
          break;
        }
        case 'set-font': {
          const b = e.target.closest('[data-size]');
          const val = b && b.dataset.size;
          if (!val || !window.Theme) break;
          Theme.set({ fontSize: val });
          render();
          break;
        }
        case 'toggle-layout': {
          if (!window.Theme) break;
          const cur = Theme.getState().layout;
          Theme.set({ layout: cur === 'paper' ? 'card' : 'paper' });
          render();
          break;
        }
        case 'ai-provider': {
          applyAiPreset(el.value);
          break;
        }
        case 'ai-key-page': {
          const cfgId = (document.getElementById('aiProvider') || {}).value || 'zhipu';
          const p = aiPreset(cfgId);
          if (p.keyUrl) Store.openExternal(p.keyUrl);
          break;
        }
        case 'ai-save': {
          const cfg = readAiForm();
          const r = await Store.aiSetConfig(cfg);
          if (!r || !r.ok) {
            U.toast((r && r.errors && r.errors.join('；')) || '保存失败');
            break;
          }
          await loadAiConfig();
          await loadAiUsage();
          if (window.Ai) Ai.refresh();
          U.toast('AI 设置已保存');
          render();
          break;
        }
        case 'ai-usage-refresh': {
          await loadAiUsage();
          render();
          U.toast('已刷新用量');
          break;
        }
        case 'ai-usage-reset': {
          const ok = await U.confirmBox('清空用量统计', '只删本机的 token 与金额记录，不影响对话和学习记录。', '清空');
          if (!ok) break;
          await Store.aiUsageReset();
          await loadAiUsage();
          if (window.Ai) { Ai.state.session = { calls: 0, prompt: 0, completion: 0, cost: 0, priced: true }; Ai.refreshUsage && Ai.refreshUsage(); }
          U.toast('用量已清空');
          render();
          break;
        }
        case 'ai-test': {
          const cfg = readAiForm();
          U.toast('正在测试连接…');
          const r = await Store.aiTest(cfg);
          if (r && r.ok) U.toast('连接成功 · ' + r.model + ' · ' + r.ms + 'ms');
          else U.toast('连接失败：' + ((r && (r.errors && r.errors.join('；')) || r.error) || '未知错误'));
          break;
        }
        case 'ai-explain': {
          if (!window.Ai) break;
          Ai.open();
          setTimeout(() => Ai.ask('detail', ''), 150);
          break;
        }
        case 'close-modal': U.closeModal(); break;
        case 'modal-mask': if (e.target.classList.contains('modal-mask')) U.closeModal(); break;
      }
    });

    document.addEventListener('input', (e) => {
      const el = e.target;
      if (el.dataset && el.dataset.input === 'essay') {
        const q = app.route === 'exam' ? app.qmap.get(app.exam.items[app.exam.idx].qid) : curQ();
        if (!q) return;
        const store = app.route === 'exam' ? app.exam : app.practice;
        store.answers[q.id] = Object.assign({}, store.answers[q.id], { text: el.value });
        Store.saveState(app.state);
      }
      if (el.id === 'bankText') app.bankText = el.value;
      if (el.id === 'searchInput') {
        app.searchQ = el.value;
        const box = document.getElementById('searchResults');
        if (box) box.innerHTML = searchResultsHtml();
      }
    });

    document.addEventListener('change', (e) => {
      const el = e.target;
      if (el.dataset && el.dataset.act === 'ai-provider') {
        applyAiPreset(el.value);
        return;
      }
      if (el.dataset && el.dataset.act === 'wrong-filter') {
        app.ui = app.ui || {};
        app.ui.wrongSubject = el.value;
        render();
      }
    });

    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && String(e.key).toLowerCase() === 'j') {
        e.preventDefault();
        if (window.Ai && (app.route === 'practice' || app.route === 'exam' || Ai.isOpen())) Ai.toggle();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && String(e.key).toLowerCase() === 'k') {
        e.preventDefault();
        go('search');
        return;
      }
      if (e.target.id === 'searchInput' && e.key === 'Escape') {
        e.target.value = '';
        app.searchQ = '';
        const box = document.getElementById('searchResults');
        if (box) box.innerHTML = '';
        return;
      }
      if (e.target.tagName === 'TEXTAREA' || e.target.tagName === 'INPUT') return;
      if (document.querySelector('.modal') && e.key === 'Escape') { U.closeModal(); return; }
      if (app.route === 'practice' && app.practice && !app.practice.finished) {
        const q = curQ();
        if (!q) return;
        const judged = app.practice.judged[q.id];
        const k = e.key.toUpperCase();
        if (/^[A-F]$/.test(k) && q.type !== 'essay' && !judged) {
          const opt = q.options.find(o => o.key === k);
          if (opt) { e.preventDefault(); document.querySelector('[data-act="opt"][data-key="' + k + '"]').click(); }
        } else if (/^[1-6]$/.test(k) && q.type !== 'essay' && !judged) {
          const idx = Number(k) - 1;
          const opt = q.options[idx];
          if (opt) { e.preventDefault(); document.querySelector('[data-act="opt"][data-key="' + opt.key + '"]').click(); }
        } else if (e.key === 'Enter') {
          e.preventDefault();
          const btn = judged ? document.querySelector('[data-act="next-q"]') : document.querySelector('[data-act="submit-answer"]');
          if (btn) btn.click();
        } else if (e.key === 'ArrowLeft' && app.practice.idx > 0) {
          app.practice.idx--; render();
        } else if (e.key === 'ArrowRight' && app.practice.idx < app.practice.items.length - 1) {
          app.practice.idx++; render();
        } else if (k === 'F') {
          // F 收藏 / 取消收藏本题
          e.preventDefault();
          const btn = document.querySelector('[data-act="toggle-fav"]');
          if (btn) btn.click();
        }
      } else if (app.route === 'exam' && app.exam) {
        const k = e.key.toUpperCase();
        const q = app.qmap.get(app.exam.items[app.exam.idx].qid);
        if (/^[A-F]$/.test(k) && q && q.type !== 'essay') {
          const opt = q.options.find(o => o.key === k);
          if (opt) {
            e.preventDefault();
            const a = app.exam.answers[q.id] || { choice: [] };
            let choice = (a.choice || []).slice();
            if (q.type === 'multiple') {
              const i = choice.indexOf(k);
              if (i >= 0) choice.splice(i, 1); else choice.push(k);
            } else choice = [k];
            app.exam.answers[q.id] = Object.assign({}, a, { choice: choice });
            render();
          }
        } else if (e.key === 'ArrowRight' && app.exam.idx < app.exam.items.length - 1) {
          app.exam.idx++; render();
        } else if (e.key === 'ArrowLeft' && app.exam.idx > 0) {
          app.exam.idx--; render();
        }
      }
    });

    window.addEventListener('beforeunload', () => { Store.flush(); });
  }

  /* ================= 启动 ================= */
  // 自检脚本 / 调试用：只暴露只读入口，不参与业务
  window.QuizApp = {
    get state() { return app.state; },
    get scene() { return app.scene; },
    get questions() { return app.questions; },
    get qmap() { return app.qmap; },
    get route() { return app.route; },
    sceneById: (id) => C.sceneById(id),
    sceneSubjects: () => sceneSubjects(),
    filterByScene: (id) => C.filterByScene(app.bank.questions, id)
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
