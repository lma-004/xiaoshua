/* 冒烟测试：在无头环境下真实启动 Electron，走一遍完整流程并截图
 * 运行：DISPLAY=:99 npx electron tools/smoke.js
 */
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
  if (!win) { console.log('NO WINDOW'); app.quit(); return; }

  win.webContents.on('console-message', (e, level, message) => {
    if (level && typeof level === 'object') {
      if (level.level === 'error') logs.push('[error] ' + level.message);
      return;
    }
    if (level >= 2) logs.push('[console] ' + message);
  });
  win.webContents.on('render-process-gone', (e, d) => logs.push('RENDER GONE ' + JSON.stringify(d)));

  await win.webContents.reload();
  await sleep(1500);

  const run = js => win.webContents.executeJavaScript(js).catch(err => 'ERR: ' + err.message);
  const shot = async name => {
    const img = await win.webContents.capturePage();
    fs.writeFileSync(path.join(OUT, name + '.png'), img.toPNG());
  };
  const R = {};

  await run(`window.__t = {
    click: function (sel) { const el = document.querySelector(sel); if (!el) return false; el.click(); return true; },
    dismiss: function () {
      const y = document.querySelector('[data-act="confirm-yes"]');
      if (y) { y.click(); return 'yes'; }
      const c = document.querySelector('[data-act="close-modal"]');
      if (c) { c.click(); return 'closed'; }
      return 'none';
    },
    modal: function () { const m = document.querySelector('.modal'); return m ? m.innerText.replace(/\\n/g, ' | ').slice(0, 70) : null; }
  };`);

  // 1 首页
  R.home = await run(`({ nav: document.querySelectorAll('.nav-item').length, cards: document.querySelectorAll('.card').length, questions: document.querySelectorAll('.quick-item').length })`);
  await shot('01-home');

  // 2 练习设置
  await run(`__t.click('[data-act="nav"][data-route="practice"]')`);
  await sleep(400);
  await shot('02-practice-setup');
  R.setup = await run(`({ chapters: document.querySelectorAll('[data-act="toggle-chapter"]').length, pool: (document.body.innerText.match(/匹配到 \\d+ 道题/)||[''])[0] })`);

  // 3 答题
  await run(`__t.click('[data-act="start-practice"]')`);
  await sleep(400);
  await shot('03-practice-question');
  R.q1 = await run(`({ stem: (document.querySelector('.q-stem')||{}).innerText, opts: document.querySelectorAll('[data-act="opt"]').length, essay: !!document.querySelector('textarea[data-input]') })`);

  await run(`__t.click('[data-act="opt"]')`);
  await sleep(200);
  await run(`__t.click('[data-act="submit-answer"]')`);
  await sleep(300);
  await shot('04-practice-feedback');
  R.feedback = await run(`({ verdict: (document.querySelector('.verdict')||{}).innerText, hasExplain: !!document.querySelector('.explain'), canNext: !!document.querySelector('[data-act="next-q"]') })`);

  await run(`__t.click('[data-act="next-q"]')`);
  await sleep(300);
  await shot('05-practice-next');

  // 4 切页触发确认弹层
  await run(`__t.click('[data-act="nav"][data-route="exam"]')`);
  await sleep(400);
  R.exitConfirm = await run(`__t.modal()`);
  await shot('06-practice-exit-confirm');
  await run(`__t.dismiss()`);
  await sleep(600);
  await shot('07-exam-setup');

  // 5 模拟考试
  await run(`__t.click('[data-act="start-exam"]')`);
  await sleep(700);
  await shot('08-exam-question');
  R.exam = await run(`({ timer: (document.getElementById('timer')||{}).innerText, cells: document.querySelectorAll('[data-act="exam-goto"]').length })`);

  // 答 5 题
  await run(`(() => {
    for (let i = 0; i < 5; i++) {
      const opt = document.querySelector('[data-act="exam-opt"]');
      if (opt) opt.click();
      const nx = document.querySelector('[data-act="exam-next"]');
      if (nx && !nx.disabled) nx.click();
    }
  })()`);
  await sleep(500);
  await shot('09-exam-sheet');
  R.sheet = await run(`({ done: document.querySelectorAll('.sheet-cell.done').length, total: document.querySelectorAll('.sheet-cell').length })`);

  // 6 交卷
  await run(`__t.click('[data-act="exam-submit"]')`);
  await sleep(400);
  R.submitConfirm = await run(`__t.modal()`);
  await shot('10-exam-confirm');
  await run(`__t.dismiss()`);
  await sleep(800);
  await shot('11-exam-grade');
  R.grade = await run(`({ essayCards: document.querySelectorAll('[data-act="grade-essay"]').length / 3, hasAnswer: document.body.innerText.includes('参考答案') })`);

  // 7 自评 + 成绩单
  for (let i = 0; i < 4; i++) {
    await run('(() => { const list = document.querySelectorAll(\'[data-act="grade-essay"][data-value="0.5"]\'); const b = list[' + i + ']; if (b) b.click(); return !!b; })()');
    await sleep(250);
  }
  R.allGraded = await run(`__t.modal()`);
  await run(`__t.click('[data-act="finalize-exam"]')`);
  await sleep(600);
  await shot('12-exam-report');
  R.report = await run(`({
    score: (document.body.innerText.match(/(\\d+(\\.\\d+)?)\\s*\\/\\s*(\\d+)/)||[])[0],
    hasSubj: document.body.innerText.includes('各科得分'),
    view: document.getElementById('view').innerText.slice(0, 260),
    title: document.getElementById('pageTitle').innerText
  })`);

  // 8 错题本
  await run(`__t.click('[data-act="nav"][data-route="wrong"]')`);
  await sleep(400);
  await shot('13-wrong');
  R.wrong = await run(`({ rows: document.querySelectorAll('.list-row').length })`);

  // 9 统计
  await run(`__t.click('[data-act="nav"][data-route="stats"]')`);
  await sleep(500);
  await shot('14-stats');

  // 10 题库管理 + CSV 导入
  await run(`__t.click('[data-act="nav"][data-route="bank"]')`);
  await sleep(400);
  await shot('15-bank');
  await run(`(() => {
    const ta = document.getElementById('bankText');
    ta.value = '科目,章节,题型,题干,选项A,选项B,选项C,选项D,答案,解析\\n数据结构,查找,单选,对长度为n的有序表进行折半查找，时间复杂度是,n,log2n,nlog2n,n^2,B,折半查找每次折半，O(log2n)\\n';
    ta.dispatchEvent(new Event('input', {bubbles:true}));
  })()`);
  await run(`__t.click('[data-act="import-text"]')`);
  await sleep(900);
  await shot('16-bank-import');
  R.import = await run(`({ ok: document.body.innerText.includes('已导入'), files: document.querySelectorAll('[data-act="del-bank"]').length })`);

  // 11 设置
  await run(`__t.click('[data-act="nav"][data-route="settings"]')`);
  await sleep(400);
  await shot('17-settings');

  // 12 收藏页 + 题目详情弹层
  await run(`__t.click('[data-act="nav"][data-route="wrong"]')`);
  await sleep(300);
  await run(`__t.click('[data-act="view-q"]')`);
  await sleep(400);
  await shot('18-question-modal');
  R.modal = await run(`__t.modal()`);

  console.log('\n===== REPORT =====');
  console.log(JSON.stringify(R, null, 2));
  console.log('\n===== CONSOLE ERRORS =====');
  console.log(logs.length ? logs.join('\n') : '(none)');
  app.quit();
});
