/* tools/verify-explain.js —— 核对：AI 解析标记、解析兜底按钮、错题本移除
 * 用法：electron tools/verify-explain.js
 */
'use strict';
const { app, BrowserWindow } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('disable-gpu');
require('../main.js');

const OUT = path.join(__dirname, 'shots');
const LOG = path.join(OUT, 'verify-explain.log');
try { fs.mkdirSync(OUT, { recursive: true }); } catch (e) { }
try { fs.unlinkSync(LOG); } catch (e) { }
const log = (m) => { try { fs.appendFileSync(LOG, m + '\n'); } catch (e) { } };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

app.whenReady().then(async () => {
  try {
    await sleep(1600);
    const win = BrowserWindow.getAllWindows()[0];
    const run = async (code) => { try { return await win.webContents.executeJavaScript(code); } catch (e) { return 'ERR:' + e.message; } };
    const shot = async (name) => {
      await run("new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))");
      await sleep(600);
      await win.webContents.capturePage().catch(() => {});
      await sleep(250);
      const img = await win.webContents.capturePage();
      fs.writeFileSync(path.join(OUT, name + '.png'), img.toPNG());
    };
    const R = {};
    win.setContentSize(1440, 900);

    // 1) 练习页：答题后看解析（找一道有 AI 解析的题）
    await run("document.querySelector('[data-act=\"nav\"][data-route=\"practice\"]').click()");
    await sleep(500);
    await run("document.querySelector('[data-act=\"start-practice\"]').click()");
    await sleep(900);
    await run("(() => { const o = document.querySelectorAll('[data-act=\"opt\"]'); if (o[0]) o[0].click(); const b = document.querySelector('[data-act=\"submit-answer\"]'); if (b) b.click(); return true; })()");
    await sleep(900);
    R.explain = await run("(() => { const e = document.querySelector('.explain'); if (!e) return 'NO-EXPLAIN'; const t = e.textContent.replace(/\\s+/g,' ').trim(); return { len: t.length, tag: (e.querySelector('.tag-subject') || {}).textContent || '', askRow: !!e.querySelector('.explain-ask'), head: t.slice(0, 120), math: e.querySelectorAll('.md-math,.md-math-block').length, dollar: t.indexOf('$') >= 0 }; })()");
    R.askBtn = await run("(() => { const b = document.querySelector('.explain-ask [data-act=\"ai-explain\"]'); if (!b) return 'none'; b.click(); return 'clicked'; })()");
    await sleep(900);
    R.drawerOpen = await run("!!document.getElementById('aiDrawer').classList.contains('open')");
    await run("document.querySelector('[data-act=\"ai-close\"]') && document.querySelector('[data-act=\"ai-close\"]').click()");
    await sleep(300);
    await shot('verify-1-practice-explain');

    // 2) 错题本：移除一题
    await run("document.querySelector('[data-act=\"nav\"][data-route=\"wrong\"]').click()");
    await sleep(400);
    await run("(() => { const y = document.querySelector('[data-act=\"confirm-yes\"]'); if (y) y.click(); return !!y; })()");
    await sleep(800);
    R.wrongRowsBefore = await run("document.querySelectorAll('[data-act=\"wrong-remove\"]').length");
    R.hasClear = await run("!!document.querySelector('[data-act=\"wrong-clear\"]')");
    await shot('verify-2-wrong');
    if (R.wrongRowsBefore) {
      await run("document.querySelector('[data-act=\"wrong-remove\"]').click()");
      await sleep(500);
      R.confirmText = await run("(() => { const m = document.querySelector('.modal'); return m ? m.textContent.replace(/\\s+/g,' ').slice(0, 120) : 'NO-MODAL'; })()");
      await shot('verify-3-wrong-confirm');
      const yes = await run("(() => { const y = document.querySelector('.modal [data-act=\"confirm-yes\"]'); if (y) y.click(); return !!y; })()");
      await sleep(800);
      R.wrongRowsAfter = await run("document.querySelectorAll('[data-act=\"wrong-remove\"]').length");
      R.confirmed = yes;
    }
    log(JSON.stringify(R, null, 2));
  } catch (err) {
    log('fatal: ' + (err && err.stack || err));
  }
  await sleep(200);
  app.quit();
});

app.on('window-all-closed', () => app.quit());
