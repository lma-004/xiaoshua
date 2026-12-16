/* 练习完成页与答题卡跳转验证 */
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('disable-gpu');
require('../main.js');
const OUT = path.join(__dirname, 'shots');
fs.mkdirSync(OUT, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const logs = [];

app.whenReady().then(async () => {
  await sleep(1200);
  const win = BrowserWindow.getAllWindows()[0];
  win.webContents.on('console-message', (e, l, m) => {
    if (l && typeof l === 'object') { if (l.level === 'error') logs.push(l.message); return; }
    if (l >= 2) logs.push(m);
  });
  await win.webContents.reload();
  await sleep(1200);
  const run = js => win.webContents.executeJavaScript(js).catch(e => 'ERR: ' + e.message);
  const shot = async n => { const img = await win.webContents.capturePage(); fs.writeFileSync(path.join(OUT, n + '.png'), img.toPNG()); };
  const R = {};

  await run(`document.querySelector('[data-act="nav"][data-route="practice"]').click()`);
  await sleep(300);
  await run(`document.querySelector('[data-act="set-count"][data-value="10"]').click()`);
  await sleep(200);
  await run(`document.querySelector('[data-act="start-practice"]').click()`);
  await sleep(300);

  // 答题卡跳转
  await run(`document.querySelectorAll('[data-act="goto-q"]')[4].click()`);
  await sleep(200);
  R.jump = await run(`document.body.innerText.match(/第 (\\d+)\\/10 题/)[0]`);

  // 答完全部 10 题（每轮：选第一个选项 → 提交 → 下一题）
  for (let i = 0; i < 10; i++) {
    const kind = await run(`(() => { const o = document.querySelector('[data-act="opt"]'); if (o) { o.click(); return 'choice'; } const s = document.querySelector('[data-act="show-solution"]'); if (s) { s.click(); return 'essay'; } return 'none'; })()`);
    await sleep(160);
    if (kind === 'choice') {
      await run(`(() => { const b = document.querySelector('[data-act="submit-answer"]'); if (b) b.click(); return !!b; })()`);
      await sleep(160);
    } else if (kind === 'essay') {
      await run(`(() => { const b = document.querySelector('[data-act="self-grade"][data-value="1"]'); if (b) b.click(); return !!b; })()`);
      await sleep(200);
    }
    await run(`(() => { const b = document.querySelector('[data-act="next-q"]'); if (b) b.click(); return !!b; })()`);
    await sleep(180);
  }
  R.done = await run(`({ isSummary: document.body.innerText.includes('本次共 10 题'), text: document.getElementById('view').innerText.replace(/\\n/g, ' | ').slice(0, 240) })`);
  await shot('p1-practice-done');

  // 再来一组
  await run(`document.querySelector('[data-act="restart-practice"]').click()`);
  await sleep(400);
  R.restart = await run(`({ hasQuestion: !!document.querySelector('.q-stem'), idx: (document.body.innerText.match(/第 (\\d+)\\/10 题/)||[])[0] })`);
  await shot('p2-restart');

  console.log(JSON.stringify(R, null, 2));
  console.log('ERRORS:', logs.length ? logs.join(' | ') : '(none)');
  app.quit();
});
