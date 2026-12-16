/* 空题库兜底测试：题库为空时各页面不能崩 */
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
  win.webContents.on('console-message', (e, level, message) => {
    if (level && typeof level === 'object') { if (level.level === 'error') logs.push('[error] ' + level.message); return; }
    if (level >= 2) logs.push('[console] ' + message);
  });
  await win.webContents.reload();
  await sleep(1200);

  const run = js => win.webContents.executeJavaScript(js).catch(e => 'ERR: ' + e.message);
  const shot = async n => { const img = await win.webContents.capturePage(); fs.writeFileSync(path.join(OUT, n + '.png'), img.toPNG()); };
  const R = {};

  R.home = await run(`({ text: document.querySelector('.hero').innerText.replace(/\\n/g,' | '), emptyTip: document.body.innerText.includes('题库还是空的') })`);
  await shot('e1-home-empty');

  await run(`document.querySelector('[data-act="nav"][data-route="practice"]').click()`);
  await sleep(400);
  R.practice = await run(`({ disabled: (document.querySelector('[data-act="start-practice"]')||{}).disabled, text: document.body.innerText.slice(-80).replace(/\\n/g,' | ') })`);
  await shot('e2-practice-empty');

  await run(`document.querySelector('[data-act="nav"][data-route="exam"]').click()`);
  await sleep(400);
  await shot('e3-exam-empty');
  await run(`document.querySelector('[data-act="start-exam"]').click()`);
  await sleep(500);
  R.examStart = await run(`({ toast: (document.getElementById('toast')||{}).innerText, stillSetup: document.body.innerText.includes('按 408 真题结构组卷') })`);

  await run(`document.querySelector('[data-act="nav"][data-route="stats"]').click()`);
  await sleep(400);
  await shot('e4-stats-empty');

  await run(`document.querySelector('[data-act="nav"][data-route="wrong"]').click()`);
  await sleep(300);
  R.wrong = await run(`document.body.innerText.includes('错题本还是空的')`);

  await run(`document.querySelector('[data-act="nav"][data-route="bank"]').click()`);
  await sleep(300);
  await run(`(() => {
    const ta = document.getElementById('bankText');
    ta.value = '这是一段不是题库的文字';
    ta.dispatchEvent(new Event('input', {bubbles:true}));
    document.querySelector('[data-act="import-text"]').click();
  })()`);
  await sleep(600);
  R.badImport = await run(`({ failed: document.body.innerText.includes('导入失败'), hint: (document.body.innerText.match(/没有在 JSON|表头缺少[^\\n]*/)||[''])[0] })`);
  await shot('e5-bad-import');

  console.log('\n===== EMPTY BANK REPORT =====');
  console.log(JSON.stringify(R, null, 2));
  console.log('\n===== ERRORS =====');
  console.log(logs.length ? logs.join('\n') : '(none)');
  app.quit();
});
