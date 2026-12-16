/* 批次 0.5 换肤核验：四主题 / 试卷版式 / 字号 截图 */
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('disable-gpu');
require('../main.js');

const OUT = path.join(__dirname, 'shots');
fs.mkdirSync(OUT, { recursive: true });
const LOGF = path.join(OUT, 'run.log');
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
    await sleep(1200);
    log('ready');

    const run = js => win.webContents.executeJavaScript(js).catch(e => 'ERR: ' + e.message);
    const shot = async n => {
      try {
        const img = await win.webContents.capturePage();
        fs.writeFileSync(path.join(OUT, n + '.png'), img.toPNG());
        log('shot ' + n);
      } catch (err) { log('shot FAIL ' + n + ' ' + err.message); }
    };
    const setTheme = async (theme, layout, fontSize) => {
      await run("localStorage.setItem('quiz.appearance.v1', JSON.stringify({theme:'" + theme + "',layout:'" + layout + "',fontSize:'" + fontSize + "'}))");
      await win.webContents.reload();
      await sleep(1100);
    };
    const go = async route => {
      await run("(() => { const m = document.querySelector('.modal'); if (m) { const b = Array.from(m.querySelectorAll('button')).find(x => /退出|确定|确认/.test(x.textContent)); if (b) { b.click(); return 'modal'; } } return 'none'; })()");
      await sleep(350);
      await run("(() => { const b = document.querySelector('[data-act=\"nav\"][data-route=\"" + route + "\"]'); if (b) b.click(); return !!b; })()");
      await sleep(500);
    };
    const openQ = async () => {
      await go('practice');
      await run("(() => { const b = document.querySelector('[data-act=\"set-count\"][data-value=\"10\"]'); if (b) b.click(); return !!b; })()");
      await sleep(250);
      await run("document.querySelector('[data-act=\"start-practice\"]').click()");
      await sleep(500);
    };
    const answerWrong = async () => {
      await run("(() => { const o = document.querySelectorAll('[data-act=\"opt\"]'); if (o[3]) o[3].click(); return o.length; })()");
      await sleep(220);
      await run("(() => { const b = document.querySelector('[data-act=\"submit-answer\"]'); if (b) b.click(); return !!b; })()");
      await sleep(400);
    };

    const R = {};

    await setTheme('classic', 'card', 'm');
    await go('settings');
    await sleep(250);
    await shot('t1-classic-settings');
    await go('home');
    await shot('t2-classic-home');

    await setTheme('paper', 'card', 'm');
    await go('home');
    await shot('t3-paper-home');
    await go('settings');
    await sleep(250);
    await shot('t4-paper-settings');
    await openQ();
    await shot('t5-paper-question');
    await answerWrong();
    await shot('t6-paper-explain');

    await setTheme('paper', 'paper', 'm');
    await openQ();
    await answerWrong();
    await shot('t7-paperlayout-question');

    await setTheme('dark', 'card', 'm');
    await go('home');
    await shot('t8-dark-home');
    await openQ();
    await answerWrong();
    await shot('t9-dark-question');
    await setTheme('dark', 'card', 'm');
    await go('settings');
    await sleep(300);
    await shot('t10-dark-settings');

    await setTheme('auto', 'card', 'l');
    await openQ();
    await shot('t11-auto-large-question');
    R.autoResolved = await run("document.documentElement.getAttribute('data-theme')");
    R.fsScale = await run("getComputedStyle(document.documentElement).getPropertyValue('--fs-scale').trim()");

    await setTheme('classic', 'card', 'm');
    await go('settings');
    await run("document.querySelector('[data-act=\"set-theme\"][data-theme=\"paper\"]').click()");
    await sleep(400);
    R.clickTheme = await run("({ dom: document.documentElement.getAttribute('data-theme'), stored: localStorage.getItem('quiz.appearance.v1'), onCard: !!document.querySelector('.theme-card.on .theme-thumb.thumb-paper') })");
    await run("document.querySelector('[data-act=\"toggle-layout\"]').click()");
    await sleep(300);
    R.clickLayout = await run("({ layout: document.documentElement.getAttribute('data-layout'), sw: document.querySelector('.switch').classList.contains('on') })");
    await run("document.querySelector('[data-act=\"set-font\"][data-size=\"l\"]').click()");
    await sleep(300);
    R.clickFont = await run("({ scale: getComputedStyle(document.documentElement).getPropertyValue('--fs-scale').trim(), on: !!document.querySelector('[data-act=\"set-font\"].on[data-size=\"l\"]') })");
    await shot('t12-after-clicks');

    log(JSON.stringify(R, null, 2));
    log('ERRORS: ' + (logs.length ? logs.slice(0, 6).join(' | ') : '(none)'));

    await run("localStorage.removeItem('quiz.appearance.v1')");
  } catch (err) {
    log('FATAL ' + err.message);
  }
  app.quit();
});
