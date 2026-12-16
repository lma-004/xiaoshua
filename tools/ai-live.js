/* tools/ai-live.js —— 用真实 DeepSeek Key 跑一遍 AI 抽屉（会花几分钱）
 * 验证：未配置引导不再出现 / 流式增量 / 最终答案与耗时 / 设置页测试连接
 * 用法：electron tools/ai-live.js
 */
'use strict';
const { app, BrowserWindow } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('disable-gpu');
require('../main.js');

const OUT = path.join(__dirname, 'shots');
const LOG_PATH = path.join(OUT, 'ai-live.log');
try { fs.mkdirSync(OUT, { recursive: true }); } catch (e) { }
try { fs.unlinkSync(LOG_PATH); } catch (e) { }
const log = (m) => { try { fs.appendFileSync(LOG_PATH, m + '\n'); } catch (e) { } };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

process.on('unhandledRejection', e => log('unhandled: ' + (e && e.message)));
process.on('uncaughtException', e => log('fatal: ' + (e && e.stack || e)));

app.whenReady().then(async () => {
  try {
    await sleep(1500);
    const win = BrowserWindow.getAllWindows()[0];
    if (!win) { log('NO WINDOW'); app.quit(); return; }
    win.setContentSize(1440, 900);

    const errors = [];
    win.webContents.on('console-message', (a, b, c) => {
      if (b && typeof b === 'object') { if (b.level === 'error') errors.push(b.message); return; }
      if (b >= 2) errors.push(c);
    });

    const run = async (code) => {
      try { return await win.webContents.executeJavaScript(code); }
      catch (e) { return 'ERR:' + e.message; }
    };
    const clickNav = (route) => run("(() => { const b = document.querySelector('[data-act=\"nav\"][data-route=\"" + route + "\"]'); if (b) b.click(); return !!b; })()");
    const modalBtn = () => run("(() => { const m = document.querySelector('.modal'); if (!m) return 'none'; const b = Array.from(m.querySelectorAll('button')).find(x => /退出|确定|确认/.test(x.textContent)); if (b) { b.click(); return 'ok'; } return 'no-btn'; })()");
    const go = async (route) => {
      await clickNav(route);
      await sleep(400);
      const r = await modalBtn();
      if (r !== 'none') { await sleep(450); await clickNav(route); await sleep(500); }
      await sleep(200);
    };

    const R = {};
    await win.webContents.reload();
    await sleep(1400);
    await win.webContents.capturePage().catch(() => {});

    // 配置应已读到 DeepSeek
    const cfg = await run("window.api.aiGetConfig()");
    R.cfgProvider = cfg && cfg.config && cfg.config.provider;
    R.cfgModel = cfg && cfg.config && cfg.config.model;
    R.hasKey = !!(cfg && cfg.hasKey);

    // 进练习答一题，让抽屉带上真实题目
    await go('practice');
    await run("(() => { const c = Array.from(document.querySelectorAll('[data-act=\"set-count\"]')).find(x => x.dataset.value === '10'); if (c) c.click(); return true; })()");
    await sleep(200);
    await run("document.querySelector('[data-act=\"start-practice\"]').click()");
    await sleep(900);
    await run("(() => { const o = document.querySelectorAll('[data-act=\"opt\"]'); if (o[0]) o[0].click(); return !!o.length; })()");
    await sleep(200);
    await run("(() => { const b = document.querySelector('[data-act=\"submit-answer\"]'); if (b) b.click(); return !!b; })()");
    await sleep(700);
    R.qType = await run("(() => { const m = document.querySelector('.q-meta'); return m ? m.textContent.trim().slice(0, 20) : ''; })()");
    R.hasOptions = await run("document.querySelectorAll('[data-act=\"opt\"]').length");

    // 打开抽屉，点「讲细一点」，观察字数是否在长（证明流式）
    await run("document.getElementById('aiFab').click()");
    await sleep(500);
    R.modelLabel = await run("document.getElementById('aiModel').textContent");
    R.hasContext = await run("(() => { const c = document.getElementById('aiContext'); return !!c && c.classList.contains('on'); })()");
    await run("(() => { const c = document.querySelector('[data-act=\"ai-quick\"][data-mode=\"detail\"]'); if (c) c.click(); return !!c; })()");
    await sleep(900);
    R.lenAt900 = await run("(() => { const b = document.querySelectorAll('.ai-msg.bot .ai-bubble'); return b.length ? b[b.length - 1].textContent.length : 0; })()");
    R.streamingCaret = await run("!!document.querySelector('.ai-bubble.streaming')");
    await sleep(2500);
    R.lenAt3400 = await run("(() => { const b = document.querySelectorAll('.ai-msg.bot .ai-bubble'); return b.length ? b[b.length - 1].textContent.length : 0; })()");

    // 等它答完（最多 45 秒）
    let done = false;
    for (let i = 0; i < 45; i++) {
      await sleep(1000);
      const st = await run("(() => { const b = document.querySelectorAll('.ai-msg.bot .ai-bubble'); return { len: b.length ? b[b.length - 1].textContent.length : 0, caret: !!document.querySelector('.ai-bubble.streaming'), meta: (document.querySelector('.ai-meta') || {}).textContent || '' }; })()");
      if (st && st.len && !st.caret) { R.finalLen = st.len; R.meta = st.meta; done = true; break; }
      R.lastPoll = st;
    }
    R.answerDone = done;
    R.bubbleText = await run("(() => { const b = document.querySelectorAll('.ai-msg.bot .ai-bubble'); return b.length ? b[b.length - 1].textContent.trim().slice(0, 120) : ''; })()");
    R.mdStrong = await run("!!document.querySelector('.ai-msg.bot .ai-bubble.md strong, .ai-msg.bot .ai-bubble.md h1, .ai-msg.bot .ai-bubble.md h2, .ai-msg.bot .ai-bubble.md h3, .ai-msg.bot .ai-bubble.md li')");
    R.errBubble = await run("(() => { const e = document.querySelector('.ai-bubble.err'); return e ? e.textContent.trim().slice(0, 80) : ''; })()");

    // 设置页：测试连接（一次真请求）
    await go('settings');
    R.providerOptions = await run("document.querySelectorAll('#aiProvider option').length");
    R.modelListOpts = await run("document.querySelectorAll('#aiModelList option').length");
    await run("document.querySelector('[data-act=\"ai-test\"]').click()");
    await sleep(6000);
    R.testToast = await run("document.getElementById('toast').textContent.trim()");

    R.errors = errors.slice(0, 8);
    log(JSON.stringify(R, null, 2));
  } catch (err) {
    log('fatal: ' + (err && err.stack || err));
  }
  await sleep(300);
  app.quit();
});

app.on('window-all-closed', () => app.quit());
