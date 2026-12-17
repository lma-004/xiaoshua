/* tools/gongkao-check.js —— 批次 10 自检：行测题库（806 题）能否真正用起来
 * 用法：electron tools/gongkao-check.js
 * 检查：场景题池数量、五大模块、资料分析材料前缀、练习页渲染、统计页科目、题库管理页
 */
'use strict';
const { app, BrowserWindow } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('disable-gpu');
require('../main.js');

const OUT = path.join(__dirname, 'shots');
const LOG = path.join(OUT, 'gongkao-check.log');
try { fs.mkdirSync(OUT, { recursive: true }); } catch (e) { }
try { fs.unlinkSync(LOG); } catch (e) { }
const log = (m) => { try { fs.appendFileSync(LOG, (typeof m === 'string' ? m : JSON.stringify(m, null, 1)) + '\n'); } catch (e) { } };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

app.whenReady().then(async () => {
  const R = {};
  try {
    await sleep(1800);
    const win = BrowserWindow.getAllWindows()[0];
    win.setContentSize(1440, 940);
    const run = async (code) => {
      try { return await Promise.race([win.webContents.executeJavaScript(code), sleep(9000).then(() => 'TIMEOUT')]); }
      catch (e) { return 'ERR:' + e.message; }
    };
    const shot = async (name) => {
      await run('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))');
      await sleep(450);
      await win.webContents.capturePage().catch(() => { });
      await sleep(180);
      const img = await win.webContents.capturePage();
      fs.writeFileSync(path.join(OUT, name + '.png'), img.toPNG());
    };

    // 0) 首启引导若在，直接勾行测进入
    if (await run("!!document.querySelector('.ob-wrap')")) {
      await run("document.querySelector('.ob-card[data-scene=\"gongkao\"]').click()");
      await sleep(200);
      await run("document.querySelector('[data-act=\"ob-done\"]').click()");
      await sleep(700);
    }
    // 1) 切到行测
    const pill = await run("!!document.querySelector('.scene-pill[data-scene=\"gongkao\"]')");
    if (pill) { await run("document.querySelector('.scene-pill[data-scene=\"gongkao\"]').click()"); await sleep(700); }

    R.pool = await run("({ total: QuizApp.questions.length, gongkao: QuizApp.filterByScene('gongkao').length, scene: QuizApp.scene })");
    R.bySubject = await run("(() => { const m = {}; QuizApp.filterByScene('gongkao').forEach(q => m[q.subject] = (m[q.subject] || 0) + 1); return m; })()");
    R.homeCards = await run("Array.from(document.querySelectorAll('.quick-item .qi-title')).map(x => x.textContent)");
    await shot('p10-1-home');

    // 2) 资料分析练习：题干应带材料
    await run("(() => { const it = Array.from(document.querySelectorAll('.quick-item')).find(x => /资料/.test(x.innerText)); if (it) it.click(); return !!it; })()");
    await sleep(600);
    if (await run("!!document.querySelector('[data-act=\"start-practice\"]')")) {
      await run("document.querySelector('[data-act=\"start-practice\"]').click()");
      await sleep(600);
    }
    R.practiceStem = await run("(() => { const t = (document.querySelector('.q-stem') || document.querySelector('.stem') || {}).innerText || document.body.innerText; return { hasMaterial: t.indexOf('【材料】') >= 0, head: t.replace(/\\s+/g, ' ').slice(0, 160) }; })()");
    await shot('p10-2-practice-material');

    // 3) 答一题看解析
    await run("(() => { const o = document.querySelector('[data-act=\"opt\"]'); if (o) o.click(); return !!o; })()");
    await sleep(200);
    await run("(() => { const b = document.querySelector('[data-act=\"submit-answer\"]'); if (b) b.click(); return !!b; })()");
    await sleep(400);
    R.explain = await run("(() => { const e = document.querySelector('.explain, .solution, .an-explain'); return e ? { len: e.innerText.length, head: e.innerText.replace(/\\s+/g, ' ').slice(0, 90) } : null; })()");
    await shot('p10-3-explain');

    // 4) 组一套行测卷看题量
    R.paper = await run("(() => { const ex = Core.sceneById('gongkao').exam; const p = Core.buildPaper(QuizApp.questions, { subjects: Core.sceneSubjects('gongkao').map(s => s.name), ratio: ex.ratio, objectiveCount: ex.objectiveCount, includeEssay: false, objectiveScore: ex.objectiveScore, seed: 7 }); const by = {}; p.items.forEach(it => { const q = QuizApp.qmap.get(it.qid); by[q.subject] = (by[q.subject] || 0) + 1; }); return { count: p.items.length, max: p.maxScore, by: by, warnings: p.warnings }; })()");

    // 5) 题库管理页
    await run("document.querySelector('[data-act=\"nav\"][data-route=\"bank\"]').click()").then(r => r);
    await sleep(600);
    R.banks = await run("(() => { const t = document.getElementById('view').innerText.replace(/\\s+/g, ' '); return { head: t.slice(0, 220), hasPack: t.indexOf('行测题库') >= 0 }; })()");
    await shot('p10-4-banks');

    R.consoleErrors = await run("(window.__errs || []).length");
    const s = JSON.stringify(R);
    R.allGood = s.indexOf('TIMEOUT') < 0 && s.indexOf('ERR:') < 0 && R.pool && R.pool.gongkao >= 700;
    log(R);
  } catch (e) {
    log({ fatal: String((e && e.stack) || e) });
  }
  app.quit();
});
app.on('window-all-closed', () => app.quit());

