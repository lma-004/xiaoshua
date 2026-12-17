/* tools/docs-shots.js —— 抓 README 用的界面截图
 * 用法：electron tools/docs-shots.js
 * 产物：docs/screenshots/*.png
 */
'use strict';
const { app, BrowserWindow } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('disable-gpu');
require('../main.js');

const OUT = path.join(__dirname, '..', 'docs', 'screenshots');
fs.mkdirSync(OUT, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));

app.whenReady().then(async () => {
  await sleep(1800);
  const win = BrowserWindow.getAllWindows()[0];
  win.setContentSize(1440, 900);
  const run = js => win.webContents.executeJavaScript(js).catch(e => 'ERR: ' + e.message);
  const shot = async (name) => {
    await run('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))');
    await sleep(520);
    await win.webContents.capturePage().catch(() => { });
    await sleep(200);
    const img = await win.webContents.capturePage();
    fs.writeFileSync(path.join(OUT, name + '.png'), img.toPNG());
    console.log('  ' + name + '.png');
  };

  // 408 场景首页
  await run("document.querySelector('.scene-pill[data-scene=\"kaoyan\"]') && document.querySelector('.scene-pill[data-scene=\"kaoyan\"]').click()");
  await sleep(500);
  await run("document.querySelector('[data-act=\"nav\"][data-route=\"home\"]').click()");
  await sleep(500);
  await shot('01-home');

  // 章节练习：直接进一科
  await run("(() => { const c = Array.from(document.querySelectorAll('.quick-item, [data-act=\"quick-subject\"]'))[0]; if (c) c.click(); return !!c; })()");
  await sleep(700);
  if (!(await run("!!document.querySelector('[data-act=\"opt\"]')"))) {
    await run("document.querySelector('[data-act=\"nav\"][data-route=\"practice\"]').click()");
    await sleep(400);
    await run("document.querySelector('[data-act=\"start-practice\"]').click()");
    await sleep(600);
  }
  await shot('02-practice');

  // 答题 + 解析
  await run("(() => { const o = document.querySelector('[data-act=\"opt\"]'); if (o) o.click(); return !!o; })()");
  await sleep(220);
  await run("(() => { const b = document.querySelector('[data-act=\"submit-answer\"]'); if (b) b.click(); return !!b; })()");
  await sleep(500);
  await shot('03-explain');

  // 先退出练习：直接点导航会弹「退出练习？」确认框，把截图挡成半透明遮罩
  await run("(() => { const b = document.querySelector('[data-act=\"exit-practice\"]'); if (b) b.click(); return !!b; })()");
  await sleep(400);
  await run("(() => { const b = document.querySelector('[data-act=\"confirm-yes\"]'); if (b) b.click(); return !!b; })()");
  await sleep(500);

  // 学习统计
  await run("document.querySelector('[data-act=\"nav\"][data-route=\"stats\"]').click()");
  await sleep(700);
  await shot('04-stats');

  // 题库管理
  await run("document.querySelector('[data-act=\"nav\"][data-route=\"bank\"]').click()");
  await sleep(700);
  await shot('05-bank');

  // 设置页（主题卡）
  await run("document.querySelector('[data-act=\"nav\"][data-route=\"settings\"]').click()");
  await sleep(700);
  await shot('06-settings');

  // 行测场景首页
  await run("document.querySelector('[data-act=\"nav\"][data-route=\"home\"]').click()");
  await sleep(300);
  await run("document.querySelector('.scene-pill[data-scene=\"gongkao\"]') && document.querySelector('.scene-pill[data-scene=\"gongkao\"]').click()");
  await sleep(800);
  await shot('07-gongkao');

  // 深色主题
  await run("document.querySelector('[data-act=\"nav\"][data-route=\"settings\"]').click()");
  await sleep(500);
  await run("(() => { const c = document.querySelector('[data-theme=\"dark\"]'); if (c) c.click(); return !!c; })()");
  await sleep(600);
  await run("document.querySelector('[data-act=\"nav\"][data-route=\"home\"]').click()");
  await sleep(600);
  await shot('08-dark');

  // 回到纸感主题，别把用户设置留在深色
  await run("document.querySelector('[data-act=\"nav\"][data-route=\"settings\"]').click()");
  await sleep(400);
  await run("(() => { const c = document.querySelector('[data-theme=\"paper\"]'); if (c) c.click(); return !!c; })()");
  await sleep(400);
  console.log('截图完成 → ' + OUT);
  app.quit();
});
app.on('window-all-closed', () => app.quit());

