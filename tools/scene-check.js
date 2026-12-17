/* tools/scene-check.js —— 批次 9 真实窗口自检：首启引导 / 切换场景 / 按场景组卷
 * 用法：electron tools/scene-check.js
 */
'use strict';
const { app, BrowserWindow } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('disable-gpu');
require('../main.js');

const OUT = path.join(__dirname, 'shots');
const LOG = path.join(OUT, 'scene-check.log');
try { fs.mkdirSync(OUT, { recursive: true }); } catch (e) { }
try { fs.unlinkSync(LOG); } catch (e) { }
const log = (m) => { try { fs.appendFileSync(LOG, (typeof m === 'string' ? m : JSON.stringify(m)) + '\n'); } catch (e) { } };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

app.whenReady().then(async () => {
  const R = {};
  try {
    await sleep(1600);
    const win = BrowserWindow.getAllWindows()[0];
    win.setContentSize(1440, 940);
    const run = async (code) => {
      try { return await Promise.race([win.webContents.executeJavaScript(code), sleep(9000).then(() => 'TIMEOUT')]); }
      catch (e) { return 'ERR:' + e.message; }
    };
    const shot = async (name) => {
      await run("new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))");
      await sleep(450);
      await win.webContents.capturePage().catch(() => { });
      await sleep(180);
      const img = await win.webContents.capturePage();
      fs.writeFileSync(path.join(OUT, name + '.png'), img.toPNG());
    };

    // 1) 首启引导
    R.onboardVisible = await run("!!document.querySelector('.ob-wrap')");
    R.onboardCards = await run("document.querySelectorAll('.ob-card').length");
    await shot('p9-1-onboard');

    // 2) 勾上行测 → 进入
    await run("document.querySelector('.ob-card[data-scene=\"gongkao\"]').click()");
    await sleep(300);
    await shot('p9-2-onboard-picked');
    R.pickedCards = await run("document.querySelectorAll('.ob-card.on').length");
    await run("document.querySelector('[data-act=\"ob-done\"]').click()");
    await sleep(700);
    R.afterEnter = await run("({ scene: QuizApp.scene, q: QuizApp.questions.length, scenes: QuizApp.state.settings.scenes, onboarded: QuizApp.state.settings.sceneOnboarded, onboardGone: !document.querySelector('.ob-wrap'), pill: !!document.querySelector('.scene-switch') })");
    // 3) 切到行测：品牌、题池、首页科目卡
    await run("document.querySelector('.scene-pill[data-scene=\"gongkao\"]').click()");
    await sleep(600);
    R.gongkao = await run("({ scene: QuizApp.scene, q: QuizApp.questions.length, brand: document.getElementById('brandTitle').textContent, subj: Array.from(document.querySelectorAll('.quick-item .qi-title')).map(x => x.textContent) })");
    await shot('p9-3-home-gongkao');

    // 4) 考试页按行测结构
    await run("document.querySelector('[data-act=\"nav\"][data-route=\"exam\"]').click()");
    await sleep(500);
    R.examTitle = await run("(document.querySelector('.card-title') || {}).textContent");
    R.examDesc = await run("(document.querySelector('.card-desc') || {}).textContent");
    R.examHasEssayToggle = await run("!!document.querySelector('[data-act=\"toggle-essay\"]')");
    await shot('p9-4-exam-gongkao');

    // 5) 组一套行测卷，检查题数与科目分布
    R.paper = await run("(() => { const ex = Core.sceneById('gongkao').exam; const p = Core.buildPaper(QuizApp.questions, { subjects: Core.sceneSubjects('gongkao').map(s => s.name), ratio: ex.ratio, essayRatio: ex.essayRatio, objectiveCount: ex.objectiveCount, includeEssay: false, objectiveScore: ex.objectiveScore, seed: 11 }); const by = {}; p.items.forEach(it => { const q = QuizApp.qmap.get(it.qid); by[q.subject] = (by[q.subject] || 0) + 1; }); return { count: p.items.length, max: p.maxScore, by: by, warnings: p.warnings }; })()");

    // 6) 切回 408
    await run("document.querySelector('.scene-pill[data-scene=\"kaoyan\"]').click()");
    await sleep(600);
    R.backToKaoyan = await run("({ scene: QuizApp.scene, q: QuizApp.questions.length, brand: document.getElementById('brandTitle').textContent, subj: Array.from(document.querySelectorAll('.quick-item .qi-title')).map(x => x.textContent) })");
    await shot('p9-5-home-408');

    // 7) 设置页的场景卡片
    await run("document.querySelector('[data-act=\"nav\"][data-route=\"settings\"]').click()");
    await sleep(500);
    R.settingsCards = await run("document.querySelectorAll('.scene-card').length");
    await shot('p9-6-settings-scene');

    R.consoleErrors = await run("(window.__errs || []).length");
    const bad = JSON.stringify(R).indexOf('TIMEOUT') >= 0 || JSON.stringify(R).indexOf('ERR:') >= 0;
    R.allGood = !bad;
    log(R);
  } catch (e) {
    log({ fatal: String((e && e.stack) || e) });
  }
  app.quit();
});
app.on('window-all-closed', () => app.quit());

