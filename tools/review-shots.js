/* 批次 1 核验：今日复习 / 错因标签 / 薄弱章节 / 抽查开关 */
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('disable-gpu');
require('../main.js');

const OUT = path.join(__dirname, 'shots');
fs.mkdirSync(OUT, { recursive: true });
const LOGF = path.join(OUT, 'review.log');
const log = m => { try { fs.appendFileSync(LOGF, m + '\n'); } catch (e) {} };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const logs = [];

process.on('unhandledRejection', e => log('unhandled: ' + (e && e.message)));
process.on('uncaughtException', e => log('uncaught: ' + (e && e.message)));

app.whenReady().then(async () => {
  try {
    await sleep(1500);
    const win = BrowserWindow.getAllWindows()[0];
    if (!win) { log('NO WINDOW'); app.quit(); return; }
    win.setContentSize(1440, 900);
    win.webContents.on('console-message', (e, l, m) => {
      if (l && typeof l === 'object') { if (l.level === 'error') logs.push(l.message); return; }
      if (l >= 2) logs.push(m);
    });
    await win.webContents.reload();
    await sleep(1300);
    try { await win.webContents.capturePage(); } catch (e) { /* 首帧热身，失败无所谓 */ }
    await sleep(300);
    log('ready');

    const run = js => win.webContents.executeJavaScript(js).catch(e => 'ERR: ' + e.message);
    const shot = async n => {
      try {
        const img = await win.webContents.capturePage();
        fs.writeFileSync(path.join(OUT, n + '.png'), img.toPNG());
        log('shot ' + n);
      } catch (err) { log('shot FAIL ' + n + ' ' + err.message); }
    };
    const clickNav = route => run("(() => { const b = document.querySelector('[data-act=\"nav\"][data-route=\"" + route + "\"]'); if (b) b.click(); return !!b; })()");
    const confirmModal = () => run("(() => { const m = document.querySelector('.modal'); if (!m) return 'none'; const b = Array.from(m.querySelectorAll('button')).find(x => /退出|确定|确认/.test(x.textContent)); if (b) { b.click(); return 'ok'; } return 'no-btn'; })()");
    const go = async route => {
      await clickNav(route);
      await sleep(400);
      const r = await confirmModal();
      if (r !== 'none') {
        await sleep(450);
        await clickNav(route);
        await sleep(500);
      }
      await sleep(250);
    };
    const R = {};

    /* 1. 首页：复习通告条 */
    await go('home');
    await sleep(600);
    await shot('b1-01-home-review');

    /* 2. 今日复习页 */
    await go('review');
    await shot('b1-02-review');

    /* 3. 从复习列表开练，答错一题看错因标签 */
    const started = await run("(() => { const b = document.querySelector('[data-act=\"review-one\"]') || document.querySelector('[data-act=\"start-review\"]'); if (!b) return 'no-btn'; b.click(); return 'ok'; })()");
    await sleep(600);
    log('start-review: ' + started);
    if (started === 'ok') {
      // 连试几题，直到拿到一次判定为错的题（错因标签只在这时出现）
      for (let i = 0; i < 4; i++) {
        const kind = await run("(() => { const o = document.querySelectorAll('[data-act=\"opt\"]'); if (!o.length) return 'no-opt'; o[0].click(); return 'opt'; })()");
        await sleep(200);
        if (kind === 'opt') await run("(() => { const b = document.querySelector('[data-act=\"submit-answer\"]'); if (b) b.click(); return !!b; })()");
        await sleep(400);
        const isWrong = await run("!!document.querySelector('.explain.bad')");
        if (isWrong) break;
        await run("(() => { const b = document.querySelector('[data-act=\"next-q\"]'); if (b) b.click(); return !!b; })()");
        await sleep(300);
      }
      // 把错因标签滚到视野中间再截
      await run("(() => { const el = document.querySelector('[data-act=\"set-reason\"]'); if (el) el.scrollIntoView({ block: 'center' }); return !!el; })()");
      await sleep(400);
      await shot('b1-03-question-reason');
      R.reasonChips = await run("document.querySelectorAll('[data-act=\"set-reason\"]').length");
      R.signalBtns = await run("document.querySelectorAll('[data-act=\"signal\"]').length");
      // 点一个错因（若这个标签本来就选中着，会变成取消，所以再点一次保证是"已选"）
      await run("(() => { const c = document.querySelector('[data-act=\"set-reason\"]'); if (c) c.click(); return !!c; })()");
      await sleep(400);
      const reclick = await run("(() => { const c = document.querySelector('[data-act=\"set-reason\"]'); if (c && !c.classList.contains('on')) { c.click(); return 'reclick'; } return c && c.classList.contains('on') ? 'on' : '?'; })()");
      await sleep(400);
      log('reason-reclick: ' + reclick);
      R.reasonSaved = await run("(() => { const on = document.querySelector('.chip.on[data-act=\"set-reason\"]'); return on ? on.textContent : ''; })()");
      await shot('b1-04-reason-picked');
      // 太难信号
      const sig = await run("(() => { const b = document.querySelector('[data-act=\"signal\"][data-kind=\"hard\"]'); if (!b) return 'none'; b.click(); return b.textContent; })()");
      await sleep(400);
      R.signal = sig;
    }

    /* 4. 错题本：错因筛选 + 标签 */
    await go('wrong');
    await shot('b1-05-wrong');
    R.wrongChips = await run("document.querySelectorAll('[data-act=\"reason-filter\"]').length");
    const filtered = await run("(() => { const c = document.querySelectorAll('[data-act=\"reason-filter\"]'); if (c[1]) { c[1].click(); return c[1].textContent; } return ''; })()");
    await sleep(400);
    R.filter = filtered;
    await shot('b1-06-wrong-filtered');

    /* 5. 统计：薄弱章节 + 错因分布 */
    await go('stats');
    await run("(() => { const b = document.querySelector('[data-act=\"supplement-weak\"]'); if (!b) return 'none'; const c = b.closest('.card'); if (c) c.scrollIntoView({ block: 'start' }); return 'ok'; })()");
    await sleep(400);
    await shot('b1-07-stats-weak');
    R.weakRows = await run("document.querySelectorAll('[data-act=\"practice-chapter\"]').length");
    R.hasSupplement = await run("!!document.querySelector('[data-act=\"supplement-weak\"]')");

    /* 6. 设置：抽查开关 */
    await go('settings');
    await sleep(300);
    await shot('b1-08-settings-switch');
    const before = await run("(() => { const s = document.querySelector('[data-act=\"toggle-review-check\"]'); return s ? s.classList.contains('on') : null; })()");
    await run("(() => { const s = document.querySelector('[data-act=\"toggle-review-check\"]'); if (s) s.click(); return !!s; })()");
    await sleep(400);
    const after = await run("(() => { const s = document.querySelector('[data-act=\"toggle-review-check\"]'); return s ? s.classList.contains('on') : null; })()");
    R.reviewCheckToggle = { before: before, after: after };
    // 还原
    await run("(() => { const s = document.querySelector('[data-act=\"toggle-review-check\"]'); if (s && s.classList.contains('on') !== " + String(before) + ") s.click(); return true; })()");
    await sleep(300);
    R.reviewCheckRestored = await run("(() => { const s = document.querySelector('[data-act=\"toggle-review-check\"]'); return s ? s.classList.contains('on') : null; })()");

    /* 7. 一键补 20 题 */
    await go('stats');
    const sup = await run("(() => { const b = document.querySelector('[data-act=\"supplement-weak\"]'); if (!b) return 'none'; b.click(); return 'ok'; })()");
    await sleep(700);
    R.supplement = await run("({ clicked: '" + sup + "', title: (document.querySelector('.card b') || {}).textContent || '', idx: (document.body.innerText.match(/第 (\\d+)\\/(\\d+) 题/) || [])[0] || '' })");
    await shot('b1-09-supplement');

    log(JSON.stringify(R, null, 2));
    log('ERRORS: ' + (logs.length ? logs.slice(0, 8).join(' | ') : '(none)'));
  } catch (err) {
    log('FATAL ' + err.message);
  }
  app.quit();
});
