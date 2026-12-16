/* tools/ai-usage-check.js —— 真跑一次 AI，核对 token 用量、花费估算、设置页用量块
 * 用法：electron tools/ai-usage-check.js（会真请求一次，花几分钱）
 */
'use strict';
const { app, BrowserWindow } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('disable-gpu');
require('../main.js');

const OUT = path.join(__dirname, 'shots');
const LOG_PATH = path.join(OUT, 'ai-usage.log');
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
    const shot = async (name, rect) => {
      try {
        // 关掉 GPU 时抓帧会滞后一帧：先催一次重绘，再抓两次取后面那张
        await run("new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))");
        await sleep(700);
        await win.webContents.capturePage().catch(() => {});
        await sleep(300);
        const img = rect ? await win.webContents.capturePage(rect) : await win.webContents.capturePage();
        fs.writeFileSync(path.join(OUT, name + '.png'), img.toPNG());
      } catch (e) { log('shot ' + name + ' fail: ' + e.message); }
    };

    const R = { zoom: win.webContents.getZoomFactor() };

    await sleep(900);
    // 先清零，两次提问才好对账
    await run("Store.aiUsageReset()");
    await run("(() => { Ai.state.session = { calls: 0, prompt: 0, completion: 0, cost: 0, priced: true }; Ai.reset(); Ai.refreshUsage(); return true; })()");
    await sleep(300);
    // 进练习答一题，给抽屉上下文
    await run("document.querySelector('[data-act=\"nav\"][data-route=\"practice\"]').click()");
    await sleep(500);
    await run("document.querySelector('[data-act=\"start-practice\"]').click()");
    await sleep(900);
    await run("(() => { const o = document.querySelectorAll('[data-act=\"opt\"]'); if (o[0]) o[0].click(); const b = document.querySelector('[data-act=\"submit-answer\"]'); if (b) b.click(); return true; })()");
    await sleep(700);

    await run("document.getElementById('aiFab').click()");
    await sleep(400);
    const ask = '一句话说清：进程和线程的区别，然后给出这一问大概用了多少 tokens。';
    await run("(() => { const i = document.getElementById('aiInput'); i.value = " + JSON.stringify(ask) + "; i.dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('aiSend').click(); return true; })()");

    for (let i = 0; i < 45; i++) {
      await sleep(1000);
      const st = await run("(() => ({ caret: !!document.querySelector('.ai-bubble.streaming'), meta: (document.querySelector('.ai-meta') || {}).textContent || '' }))()");
      if (st && st.meta && !st.caret) { R.metaFirst = st.meta; break; }
    }
    // 再问一次，验证累加
    await run("(() => { const i = document.getElementById('aiInput'); i.value = '再补一句：协程和线程的差别'; i.dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('aiSend').click(); return true; })()");
    for (let i = 0; i < 45; i++) {
      await sleep(1000);
      const st = await run("(() => { const m = document.querySelectorAll('.ai-meta'); return { caret: !!document.querySelector('.ai-bubble.streaming'), n: m.length, last: m.length ? m[m.length - 1].textContent : '' }; })()");
      if (st && st.n >= 2 && !st.caret) { R.metaSecond = st.last; break; }
    }
    R.metas = await run("[...document.querySelectorAll('.ai-meta')].map(e => e.textContent)");
    R.usageLine = await run("(document.getElementById('aiUsage') || {}).textContent || ''");

    const rect = await run("(() => { const d = document.getElementById('aiDrawer'); const r = d.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) }; })()");
    if (rect && rect.width) await shot('ai-usage-1-drawer', rect);

    // 设置页看用量块
    await run("document.querySelector('[data-act=\"ai-close\"]').click()");
    await sleep(300);
    await run("document.querySelector('[data-act=\"nav\"][data-route=\"settings\"]').click()");
    await sleep(400);
    // 练习中切页会弹"退出练习？"，点掉
    await run("(() => { const y = document.querySelector('[data-act=\"confirm-yes\"]'); if (y) y.click(); return !!y; })()");
    await sleep(900);
    R.route = await run("(document.querySelector('.nav-item.active') || {}).textContent || ''");
    R.hasAiCard = await run("!!document.querySelector('#aiProvider')");
    R.settingsUsage = await run("(() => { const g = document.querySelector('.usage-grid'); return g ? g.textContent.replace(/\\s+/g, ' ').trim() : 'MISSING'; })()");
    R.priceHint = await run("(() => { const b = document.querySelector('.ai-usage-box'); if (!b) return 'MISSING'; const h = b.querySelectorAll('.hint'); return [...h].map(e => e.textContent.trim()).join(' | '); })()");
    R.drawerUsageLineBeforeClose = R.usageLine;
    R.ledger = (() => { try { return JSON.parse(require('node:fs').readFileSync(require('node:path').join(app.getPath('userData'), 'ai-usage.json'), 'utf8')); } catch (e) { return null; } })();
    await run("(() => { const b = document.querySelector('.ai-usage-box'); if (b) b.scrollIntoView({ block: 'center' }); return true; })()");
    await sleep(500);
    await shot('ai-usage-2-settings');
    await run("(() => { const card = document.querySelector('.ai-usage-box'); if (!card) return false; const r = card.getBoundingClientRect(); window.__boxRect = { x: Math.round(r.x + 40), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) }; return true; })()");
    const box = await run('window.__boxRect');
    if (box && box.height > 10) await shot('ai-usage-3-box', { x: Math.max(0, box.x), y: Math.max(0, box.y), width: Math.min(box.width, 1100), height: Math.min(box.height + 20, 700) });

    R.errors = errors.slice(0, 5);
    log(JSON.stringify(R, null, 2));
  } catch (err) {
    log('fatal: ' + (err && err.stack || err));
  }
  await sleep(300);
  app.quit();
});

app.on('window-all-closed', () => app.quit());
