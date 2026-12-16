/* tools/ai-md-check.js —— 看 AI 回答里的公式/表格/列表渲染 + 窗口缩放是否已回 100%
 * 用法：electron tools/ai-md-check.js（会真请求一次，花几分钱）
 */
'use strict';
const { app, BrowserWindow } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('disable-gpu');
require('../main.js');

const OUT = path.join(__dirname, 'shots');
const LOG_PATH = path.join(OUT, 'ai-md.log');
try { fs.mkdirSync(OUT, { recursive: true }); } catch (e) { }
try { fs.unlinkSync(LOG_PATH); } catch (e) { }
const log = (m) => { try { fs.appendFileSync(LOG_PATH, m + '\n'); } catch (e) { } };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

app.whenReady().then(async () => {
  try {
    await sleep(1600);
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
    const shot = async (name) => {
      try {
        const img = await win.webContents.capturePage();
        fs.writeFileSync(path.join(OUT, name + '.png'), img.toPNG());
      } catch (e) { log('shot ' + name + ' fail: ' + e.message); }
    };

    const R = {};
    R.zoomFactor = win.webContents.getZoomFactor();
    R.zoomLevel = win.webContents.getZoomLevel();
    R.innerWidth = await run('window.innerWidth');

    await sleep(1200);
    await win.webContents.capturePage().catch(() => {});

    // 进练习答一题，给抽屉上下文
    await run("document.querySelector('[data-act=\"nav\"][data-route=\"practice\"]').click()");
    await sleep(500);
    await run("document.querySelector('[data-act=\"start-practice\"]').click()");
    await sleep(900);
    await run("(() => { const o = document.querySelectorAll('[data-act=\"opt\"]'); if (o[0]) o[0].click(); const b = document.querySelector('[data-act=\"submit-answer\"]'); if (b) b.click(); return true; })()");
    await sleep(800);

    await run("document.getElementById('aiFab').click()");
    await sleep(500);
    const ask = '用主定理分析 T(n)=2T(n/2)+n：写出递推式、三种情况的判断，给出复杂度。公式用 $...$ 包起来，最后用一个小表格对比三种情况。';
    await run("(() => { const i = document.getElementById('aiInput'); i.value = " + JSON.stringify(ask) + "; i.dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('aiSend').click(); return true; })()");

    // 等它答完
    for (let i = 0; i < 50; i++) {
      await sleep(1000);
      const st = await run("(() => ({ caret: !!document.querySelector('.ai-bubble.streaming'), len: (document.querySelectorAll('.ai-msg.bot .ai-bubble.md')[0] || {}).textContent ? document.querySelectorAll('.ai-msg.bot .ai-bubble.md')[0].textContent.length : 0 }))()");
      if (st && st.len && !st.caret) { R.len = st.len; break; }
    }
    R.checks = await run(`(() => {
      const b = document.querySelector('.ai-msg.bot .ai-bubble');
      if (!b) return { none: true };
      const txt = b.textContent || '';
      return {
        hasDollar: txt.indexOf('$') >= 0,
        hasBackslash: /\\\\[a-zA-Z]+/.test(txt),
        mathInline: b.querySelectorAll('.md-math').length,
        mathBlock: b.querySelectorAll('.md-math-block').length,
        frac: b.querySelectorAll('.md-frac').length,
        sup: b.querySelectorAll('sup').length,
        table: b.querySelectorAll('table.md-table').length,
        ol: b.querySelectorAll('ol.md-list').length,
        strong: b.querySelectorAll('strong').length,
        html: b.innerHTML.slice(0, 400)
      };
    })()`);
    R.meta = await run("(document.querySelector('.ai-meta') || {}).textContent || ''");
    await shot('ai-md-1');

    // 抽屉区域再截一张（放大看排版）
    const rect = await run("(() => { const d = document.getElementById('aiDrawer'); const r = d.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; })()");
    try {
      const img = await win.webContents.capturePage({ x: rect.x, y: rect.y, width: rect.w, height: rect.h });
      fs.writeFileSync(path.join(OUT, 'ai-md-2-drawer.png'), img.toPNG());
      R.drawerRect = rect;
    } catch (e) { log('drawer shot fail: ' + e.message); }
    R.errors = errors.slice(0, 5);
    log(JSON.stringify(R, null, 2));
  } catch (err) {
    log('fatal: ' + (err && err.stack || err));
  }
  await sleep(300);
  app.quit();
});

app.on('window-all-closed', () => app.quit());
