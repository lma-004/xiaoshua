/* ai.js —— AI 小助手抽屉（批次 2）
 * 做题页右下角浮钮 → 右侧抽屉；提问时自动附带当前题干/选项/答案/解析 + 我的选择。
 * 请求走主进程 IPC（Store.aiChat），Key 只存在本机的 ai.json 里。
 */
(function () {
  'use strict';

  const C = window.Core;
  const U = window.UI;
  const esc = U.esc;

  const S = {
    mounted: false,
    open: false,
    visible: false,
    busy: false,
    cfg: null,
    hasKey: false,
    ctx: null,          // () => {question, picked, judged}
    onSettings: null,
    history: [],        // 最近几轮对话（只保留问答正文，用于追问）
    msgs: [],           // 界面上的气泡
    usage: null,        // 主进程的用量账本（今日 / 累计）
    session: { calls: 0, prompt: 0, completion: 0, cost: 0, priced: true }  // 本次打开以来
  };

  function clip(t, n) {
    const s = String(t == null ? '' : t).replace(/\s+/g, ' ').trim();
    return s.length > n ? s.slice(0, n) + '…' : s;
  }

  /* ---------------- DOM ---------------- */

  function mount(opts) {
    const o = opts || {};
    S.ctx = o.getContext || null;
    S.onSettings = o.openSettings || null;
    if (S.mounted) return;
    S.mounted = true;

    const root = document.createElement('div');
    root.id = 'aiRoot';
    root.innerHTML =
      '<button class="ai-fab" id="aiFab" data-act="ai-open" title="AI 小助手（Ctrl+J）">AI</button>' +
      '<aside class="ai-drawer" id="aiDrawer" aria-hidden="true">' +
        '<div class="ai-head">' +
          '<div class="grow"><div class="ai-title">AI 小助手</div><div class="ai-model" id="aiModel">加载中…</div>' +
            '<div class="ai-usage" id="aiUsage"></div></div>' +
          '<button class="btn btn-sm btn-ghost" data-act="ai-settings">设置</button>' +
          '<button class="btn btn-sm btn-ghost" data-act="ai-close" title="关闭（Esc）">✕</button>' +
        '</div>' +
        '<div class="ai-context" id="aiContext"></div>' +
        '<div class="ai-body" id="aiBody"></div>' +
        '<div class="ai-quick" id="aiQuick"></div>' +
        '<div class="ai-input">' +
          '<textarea id="aiInput" rows="2" placeholder="问点什么… Enter 发送，Shift+Enter 换行"></textarea>' +
          '<button class="btn btn-primary" id="aiSend" data-act="ai-send">发送</button>' +
        '</div>' +
      '</aside>';
    document.body.appendChild(root);

    document.addEventListener('click', onDocClick);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && S.open && !document.querySelector('.modal') &&
        e.target.tagName !== 'TEXTAREA' && e.target.tagName !== 'INPUT') { close(); }
    });
    const input = document.getElementById('aiInput');
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(null, input.value); }
    });

    refreshConfig().then(render);
    refreshUsage();
  }

  /** 拉一次用量账本（主进程算好的今日/累计），失败就静默 */
  async function refreshUsage() {
    if (!Store.aiUsageGet) return;
    try {
      const r = await Store.aiUsageGet();
      if (r && r.ok) { S.usage = r; renderUsage(); }
    } catch (e) { /* 没有账本不影响提问 */ }
  }

  function renderUsage() {
    const box = document.getElementById('aiUsage');
    if (!box) return;
    const u = S.usage;
    const sess = S.session;
    const bits = [];
    if (sess.calls) {
      bits.push('本次 ' + sess.calls + ' 问 · ' + C.fmtTokens(sess.prompt + sess.completion) + ' tokens' +
        (sess.priced ? ' · ' + C.fmtCost(sess.cost) : ''));
    }
    if (u && u.day && u.day.calls) {
      bits.push('今日 ' + (u.day.cost > 0 || u.day.unknownCost < u.day.calls ? C.fmtCost(u.day.cost) : '单价未收录') +
        ' / ' + u.day.calls + ' 次');
    }
    box.textContent = bits.join('　·　');
    box.title = u ? '今天 ' + (u.day.calls || 0) + ' 次，输入 ' + (u.day.prompt || 0) + '、输出 ' + (u.day.completion || 0) +
      ' tokens；累计 ' + (u.total.calls || 0) + ' 次，' + C.fmtCost(u.total.cost || 0) +
      '（按官网单价估算，仅供对账，以供应商账单为准）' : '';
  }

  async function refreshConfig() {
    try {
      const r = await Store.aiGetConfig();
      const cfg = (r && r.config) || null;
      S.hasKey = !!(r && r.hasKey);
      const local = !!(cfg && /localhost|127\.0\.0\.1/.test(cfg.baseUrl || ''));
      // 没填 Key 又不指向本地 Ollama，就当"未配置"，直接给引导
      S.cfg = (cfg && (S.hasKey || local)) ? cfg : null;
    } catch (e) {
      S.cfg = null;
      S.hasKey = false;
    }
  }

  function onDocClick(e) {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const act = el.dataset.act;
    if (act.indexOf('ai-') !== 0) return;
    switch (act) {
      case 'ai-open': toggle(); break;
      case 'ai-close': close(); break;
      case 'ai-settings':
        if (S.onSettings) S.onSettings();
        close();
        break;
      case 'ai-send': send(null, document.getElementById('aiInput').value); break;
      case 'ai-quick': send(el.dataset.mode, ''); break;
      case 'ai-retry': retry(); break;
      case 'ai-clear': clear(); break;
    }
  }

  function setVisible(v) {
    S.visible = !!v;
    const fab = document.getElementById('aiFab');
    if (fab) fab.classList.toggle('show', S.visible && !S.open);
    if (!v && S.open) close();
  }

  function toggle() { if (S.open) close(); else open(); }

  function open() {
    S.open = true;
    const d = document.getElementById('aiDrawer');
    if (!d) return;
    d.classList.add('open');
    d.setAttribute('aria-hidden', 'false');
    const fab = document.getElementById('aiFab');
    if (fab) fab.classList.remove('show');
    if (!S.msgs.length) { refreshConfig().then(render); refreshUsage(); }
    render();
    const input = document.getElementById('aiInput');
    if (input) setTimeout(() => input.focus(), 60);
  }

  function close() {
    S.open = false;
    const d = document.getElementById('aiDrawer');
    if (d) { d.classList.remove('open'); d.setAttribute('aria-hidden', 'true'); }
    setVisible(S.visible);
  }

  function clear() {
    S.msgs = [];
    S.history = [];
    render();
  }

  function retry() {
    const last = S.msgs.filter(m => m.role === 'user').pop();
    if (!last) return;
    // 去掉最后一轮失败的回答，重发同一条问题
    while (S.msgs.length && S.msgs[S.msgs.length - 1].role !== 'user') S.msgs.pop();
    const q = S.msgs.pop();
    send(q.mode, q.text);
  }

  /* ---------------- 渲染 ---------------- */

  function render() {
    if (!S.mounted) return;
    const model = document.getElementById('aiModel');
    if (model) {
      if (!S.cfg) model.textContent = '未配置';
      else {
        const p = C.AI_PROVIDER_MAP[S.cfg.provider];
        model.textContent = (p ? p.name : '自定义') + ' · ' + (S.cfg.model || '未填模型') + (S.hasKey || /localhost|127\.0\.0\.1/.test(S.cfg.baseUrl) ? '' : ' · 缺 Key');
      }
    }
    const ctxBox = document.getElementById('aiContext');
    if (ctxBox) {
      const c = S.ctx ? S.ctx() : null;
      if (c && c.question) {
        ctxBox.className = 'ai-context on';
        ctxBox.innerHTML = '<span class="tag tag-subject">' + esc(c.question.subject) + '</span>' +
          '<span class="ai-ctx-stem">' + esc(clip(c.question.stem, 46)) + '</span>' +
          (c.picked && c.picked.length ? '<span class="tag">我选 ' + esc(c.picked.join('')) + '</span>' : '');
      } else {
        ctxBox.className = 'ai-context';
        ctxBox.innerHTML = '<span class="muted small">当前不在做题页：可以随便问，但不会附带题目</span>';
      }
    }

    const body = document.getElementById('aiBody');
    if (!body) return;
    if (!S.cfg) {
      body.innerHTML = '<div class="ai-empty"><b>先填一个模型</b>' +
        '<div class="muted small" style="margin:6px 0 12px">软件本身不带 Key，你自己填（BYOK）。推荐 DeepSeek（便宜、答得稳），也有智谱 GLM-4-Flash、通义 qwen-flash 这类免费额度。</div>' +
        '<button class="btn btn-primary btn-sm" data-act="ai-settings">去设置里填</button></div>';
    } else if (!S.msgs.length) {
      body.innerHTML = '<div class="ai-empty"><b>问我这道题</b>' +
        '<div class="muted small" style="margin-top:6px">提问会自动带上题干、选项、答案和解析，不用你再复述。下面四个按钮是最常用的问法。</div></div>';
    } else {
      body.innerHTML = S.msgs.map(m => {
        if (m.role === 'user') {
          return '<div class="ai-msg user"><div class="ai-bubble">' + esc(m.display || m.text) + '</div></div>';
        }
        if (m.pending || (m.streaming && !m.text)) {
          const tip = m.thinking ? '正在思考（reasoner 会先想再答）' : '思考中';
          return '<div class="ai-msg bot"><div class="ai-bubble typing" title="' + esc(tip) + '"><i></i><i></i><i></i></div></div>';
        }
        if (m.error) {
          return '<div class="ai-msg bot"><div class="ai-bubble err">' + esc(m.text) + '</div>' +
            '<button class="btn btn-sm btn-ghost mt8" data-act="ai-retry">重试</button></div>';
        }
        const md = window.Md ? Md.render(m.text) : esc(m.text);
        const meta = m.meta ? '<div class="ai-meta">' + esc(m.meta) + '</div>' : '';
        return '<div class="ai-msg bot"><div class="ai-bubble md' + (m.streaming ? ' streaming' : '') + '">' + md + '</div>' + meta + '</div>';
      }).join('');
    }

    const quick = document.getElementById('aiQuick');
    if (quick) {
      quick.innerHTML = C.AI_MODES.map(m =>
        '<button class="chip" data-act="ai-quick" data-mode="' + m.key + '"' + (S.busy ? ' disabled' : '') + '>' + esc(m.label) + '</button>'
      ).join('') + (S.msgs.length ? '<button class="chip" data-act="ai-clear">清空</button>' : '');
    }
    const sendBtn = document.getElementById('aiSend');
    if (sendBtn) { sendBtn.disabled = S.busy; sendBtn.textContent = S.busy ? '思考中…' : '发送'; }
    renderUsage();
    body.scrollTop = body.scrollHeight;
  }

  /* ---------------- 发送 ---------------- */

  /**
   * 把这次调用的 token 和钱记进"本次会话"，返回能接在耗时后面的那截文字。
   * 主进程已经算好 r.tokens / r.cost（它同时也写进了用量账本），这里只做展示。
   */
  function addUsage(r) {
    const res = r || {};
    let tokens = res.tokens || null;
    let cost = res.cost == null ? null : res.cost;
    if (!tokens && res.usage) {
      const c = C.aiCost(S.cfg, res.usage);
      tokens = c.tokens;
      cost = c.cost;
    }
    if (!tokens || (!tokens.prompt && !tokens.completion)) return '';
    const s = S.session;
    s.calls += 1;
    s.prompt += tokens.prompt || 0;
    s.completion += tokens.completion || 0;
    if (cost == null) s.priced = false; else s.cost = Math.round((s.cost + cost) * 1e6) / 1e6;
    let line = ' · 输入 ' + C.fmtTokens(tokens.prompt) +
      (tokens.cacheHit ? '（缓存命中 ' + C.fmtTokens(tokens.cacheHit) + '）' : '') +
      ' / 输出 ' + C.fmtTokens(tokens.completion) + ' tokens';
    if (cost != null) line += ' · ≈' + C.fmtCost(cost);
    return line;
  }

  async function send(mode, text) {
    if (S.busy) return;
    const raw = String(text || '').trim();
    if (!mode && !raw) return;
    if (!S.cfg) { U.toast('先去设置里填模型和 Key'); render(); return; }
    const ctx = S.ctx ? S.ctx() : null;
    const question = ctx && ctx.question;
    const picked = (ctx && ctx.picked) || [];
    const judged = (ctx && ctx.judged) || null;

    const display = [question ? '「' + clip(question.stem, 30) + '」' : '',
      mode ? C.AI_MODE_MAP[mode].label : '', raw].filter(Boolean).join(' ');
    S.msgs.push({ role: 'user', text: raw, display: display, mode: mode });

    const built = C.buildAiMessages({ question: question, picked: picked, judged: judged, mode: mode, text: raw });
    const payload = [built[0]].concat(S.history.slice(-4), [built[1]]);
    const reqId = 'r' + Date.now() + '_' + Math.random().toString(16).slice(2, 6);
    const pending = { role: 'assistant', pending: true, streaming: true, id: reqId, text: '', thinking: false };
    S.msgs.push(pending);
    S.busy = true;
    const input = document.getElementById('aiInput');
    if (input) input.value = '';
    const t0 = Date.now();
    render();

    // 主进程边算边推：先把字打出来，失败也不影响已经看到的部分
    let off = null;
    try {
      if (Store.onAiStream) {
        off = Store.onAiStream(d => {
          if (!d || d.id !== reqId) return;
          if (d.type === 'delta') {
            pending.pending = false;
            pending.text += d.text;
            scheduleRender();
          } else if (d.type === 'thinking') {
            pending.thinking = true;
            scheduleRender();
          }
        });
      }
      const r = await (Store.aiStream ? Store.aiStream({ id: reqId, messages: payload }) : Store.aiChat({ messages: payload }));
      S.busy = false;
      S.msgs = S.msgs.filter(m => m !== pending);
      if (!r || !r.ok) {
        const msg = (r && (r.errors && r.errors.join('；')) || r.error) || '请求失败';
        // 已经流出一部分就保留那部分，只提示"没答完"
        if (pending.text && pending.text.trim()) {
          S.msgs.push({ role: 'assistant', text: pending.text, meta: '没答完：' + msg });
        } else {
          S.msgs.push({ role: 'assistant', error: true, text: msg + (r && r.needsConfig ? '（去设置里填一下）' : '') });
        }
      } else {
        const finalText = (r.text && r.text.trim()) ? r.text : pending.text;
        const sec = ((Date.now() - t0) / 1000).toFixed(1);
        const costLine = addUsage(r);
        S.msgs.push({
          role: 'assistant', text: finalText,
          meta: (S.cfg && S.cfg.model ? S.cfg.model + ' · ' : '') + sec + ' 秒' + costLine + (r.truncated ? ' · 被超时截断' : '')
        });
        S.history.push({ role: 'user', content: built[1].content });
        S.history.push({ role: 'assistant', content: finalText });
        refreshUsage();
      }
    } catch (e) {
      S.busy = false;
      S.msgs = S.msgs.filter(m => m !== pending);
      if (pending.text && pending.text.trim()) S.msgs.push({ role: 'assistant', text: pending.text, meta: '中断：' + e.message });
      else S.msgs.push({ role: 'assistant', error: true, text: '调用失败：' + e.message });
    } finally {
      if (off) { try { off(); } catch (e) { } }
    }
    render();
  }

  /** 流式增量很密：合并成 60ms 一次重绘，避免每个字都重排 */  let renderTimer = null;
  function scheduleRender() {
    if (renderTimer) return;
    renderTimer = setTimeout(() => { renderTimer = null; render(); }, 60);
  }

  window.Ai = {
    mount: mount, setVisible: setVisible, open: open, close: close, toggle: toggle,
    refresh: refreshConfig,
    refreshUsage: refreshUsage,
    ask: (mode, text) => send(mode, text || ''),
    render: render,
    isOpen: () => S.open,
    reset: () => { S.msgs = []; S.history = []; },
    state: S
  };
})();
