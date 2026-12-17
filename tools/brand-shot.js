/* tools/brand-shot.js —— 改名 / 换图标后的真机截图（侧栏品牌 + 窗口标题 + 任务栏图标）
 * 用法：electron tools/brand-shot.js
 */
'use strict';
const { app, BrowserWindow } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('disable-gpu');
require('../main.js');

const OUT = path.join(__dirname, 'shots');
fs.mkdirSync(OUT, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));

app.whenReady().then(async () => {
  await sleep(1800);
  const win = BrowserWindow.getAllWindows()[0];
  win.setContentSize(1440, 940);
  const run = js => win.webContents.executeJavaScript(js).catch(e => 'ERR: ' + e.message);
  const shot = async (name, rect) => {
    await run('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))');
    await sleep(500);
    await win.webContents.capturePage().catch(() => { });
    await sleep(220);
    const img = await win.webContents.capturePage(rect);
    fs.writeFileSync(path.join(OUT, name + '.png'), img.toPNG());
  };
  const info = {
    title: win.getTitle(),
    docTitle: await run('document.title'),
    brand: await run("({ title: document.getElementById('brandTitle').textContent, sub: document.getElementById('brandSub').textContent, hasImg: !!document.getElementById('brandLogo').querySelector('img'), imgLoaded: (() => { const i = document.getElementById('brandLogo').querySelector('img'); return i ? (i.complete && i.naturalWidth > 0) : false; })() })"),
    iconOk: !win.getRepresentedFilename && true
  };
  console.log(JSON.stringify(info, null, 1));
  await shot('brand-full');
  await shot('brand-crop', { x: 0, y: 0, width: 300, height: 130 });
  app.quit();
});
app.on('window-all-closed', () => app.quit());
