/* tools/exam-check.js —— 批次 3 联调：全局搜索 / 目标分 / 选项打乱 / 模考分析报告
 * 用法：先关掉已开的窗口，再 electron tools/exam-check.js
 */
'use strict';
const { app, BrowserWindow } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('disable-gpu');
require('../main.js');

const OUT = path.join(__dirname, 'shots');
const LOG_PATH = path.join(OUT, 'exam.log');
try { fs.mkdirSync(OUT, { recursive: true }); } catch (e) { }
try { fs.unlinkSync(LOG_PATH); } catch (e) { }
const log = (m) => { try { fs.appendFileSync(LOG_PATH, m + '\n'); } catch (e) { } };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

process.on('unhandledRejection', e => log('unhandled: ' + (e && e.message)));
process.on('uncaughtException', e => log('uncaught: ' + (e && e.stack || e)));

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
    const shot = async (name) => {
      try {
        const img = await win.webContents.capturePage();
        fs.writeFileSync(path.join(OUT, name + '.png'), img.toPNG());
      } catch (e) { log('shot ' + name + ' fail: ' + e.message); }
    };
    const clickNav = (route) => run("(() => { const b = document.querySelector('[data-act=\"nav\"][data-route=\"" + route + "\"]'); if (b) b.click(); return !!b; })()");
    const modalBtn = () => run("(() => { const m = document.querySelector('.modal'); if (!m) return 'none'; const b = Array.from(m.querySelectorAll('button')).find(x => /退出|确定|确认|交卷/.test(x.textContent)); if (b) { b.click(); return 'ok'; } return 'no-btn'; })()");
    const go = async (route) => {
      await clickNav(route);
      await sleep(400);
      const r = await modalBtn();
      if (r !== 'none') { await sleep(450); await clickNav(route); await sleep(500); }
      await sleep(250);
    };

    const R = {};
    await win.webContents.reload();
    await sleep(1500);
    await run("window.__errs = []; window.addEventListener('error', e => window.__errs.push(String(e.message)));");
    await win.webContents.capturePage().catch(() => {});  // 预热，避免首帧 UnknownVizError

    // 0. 选项打乱开关先归位为「关」，便于验证点击后是翻转
    await run("(async () => { const s = await window.api.loadState(); if (s.settings.shuffleOptions) { s.settings.shuffleOptions = false; await window.api.saveState(s); return 'reset'; } return 'already-off'; })()");
    await win.webContents.reload();
    await sleep(1400);
    await run("window.__errs = []; window.addEventListener('error', e => window.__errs.push(String(e.message)));");

    // 1. 全局搜索
    R.navHasSearch = await run("!!document.querySelector('[data-act=\"nav\"][data-route=\"search\"]')");
    await go('search');
    R.searchPage = await run("!!document.getElementById('searchInput')");
    R.searchFocused = await run("document.activeElement && document.activeElement.id === 'searchInput'");
    await run("(() => { const i = document.getElementById('searchInput'); i.value = '拥塞窗口'; i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()");
    await sleep(400);
    R.searchRows = await run("document.querySelectorAll('#searchResults .list-row').length");
    R.searchHead = await run("(() => { const b = document.getElementById('searchResults'); return b ? b.textContent.trim().slice(0, 26) : ''; })()");
    await shot('b3-01-search');

    // 搜到 0 条也要有提示
    await run("(() => { const i = document.getElementById('searchInput'); i.value = 'zzzz不存在的东西'; i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()");
    await sleep(300);
    R.searchEmptyHint = await run("(() => { const b = document.getElementById('searchResults'); return b ? b.textContent.trim().slice(0, 12) : ''; })()");

    // 点结果打开题目详情
    await run("(() => { const i = document.getElementById('searchInput'); i.value = '拓扑排序'; i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()");
    await sleep(400);
    R.searchTopoRows = await run("document.querySelectorAll('#searchResults .list-row').length");
    await run("(() => { const b = document.querySelector('#searchResults [data-act=\"view-q\"]'); if (b) b.click(); return !!b; })()");
    await sleep(600);
    R.qModalOpened = await run("!!document.querySelector('.modal') || !!document.querySelector('.q-card')");

    // 2. 设置页目标分
    await go('settings');
    R.hasTargetInput = await run("!!document.getElementById('setTargetScore')");
    R.targetDefault = await run("(() => { const i = document.getElementById('setTargetScore'); return i ? i.value : ''; })()");
    await run("(() => { const i = document.getElementById('setTargetScore'); i.value = '130'; document.querySelector('[data-act=\"save-settings\"]').click(); return true; })()");
    await sleep(800);
    R.targetAfterSave = await run("(async () => { const s = await window.api.loadState(); return s.settings.targetScore; })()");
    R.saveToast = await run("document.getElementById('toast').textContent.trim()");

    // 3. 练习设置：选项打乱 chip
    await go('practice');
    R.hasShuffleChip = await run("!!document.querySelector('[data-act=\"toggle-shuffle\"]')");
    await run("document.querySelector('[data-act=\"toggle-shuffle\"]').click()");
    await sleep(1300);
    R.shuffleOn = await run("(async () => { const s = await window.api.loadState(); return !!s.settings.shuffleOptions; })()");
    R.shuffleChipText = await run("(() => { const c = document.querySelector('[data-act=\"toggle-shuffle\"]'); return c ? c.textContent.trim() : ''; })()");

    // 打乱后做题：选项文本顺序应与题库原顺序不同，且判分仍正确
    R.shuffleProbe = await run(`(async () => {
      const bank = await window.api.loadBank();
      const qs = (bank.questions || []).filter(q => q.type === 'single' && (q.options || []).length >= 3);
      let differs = 0, checked = 0;
      for (let i = 0; i < 40 && checked < 12; i++) {
        const q = qs[(i * 37) % qs.length];
        const r = Core.shuffleOptions(q, Core.mulberry32(i + 1));
        if (!r.shuffled) continue;
        checked++;
        if (r.question.options.map(o => o.text).join('|') !== q.options.map(o => o.text).join('|')) differs++;
      }
      return { checked, differs };
    })()`);

    // 开一局练习，确认倒计时标签存在
    await run("(() => { const c = Array.from(document.querySelectorAll('[data-act=\"set-count\"]')).find(x => x.dataset.value === '10'); if (c) c.click(); return true; })()");
    await sleep(250);
    await run("document.querySelector('[data-act=\"start-practice\"]').click()");
    await sleep(900);
    R.practiceClock = await run("(() => { const e = document.getElementById('qClock'); return e ? e.textContent.trim() : ''; })()");
    R.practiceOpts = await run("document.querySelectorAll('[data-act=\"opt\"]').length");
    R.practiceTypeTag = await run("(() => { const t = document.querySelector('.q-meta'); return t ? t.textContent.trim().slice(0, 30) : ''; })()");
    await shot('b3-02-practice-clock');

    // 4. 模考：开始 → 切题制造用时 → 答一题 → 交卷
    await go('exam');
    R.examSetup = await run("!!document.querySelector('[data-act=\"start-exam\"]')");
    await run("(() => { const i = document.getElementById('examMinutes'); if (i) i.value = '180'; document.querySelector('[data-act=\"start-exam\"]').click(); return true; })()");
    await sleep(1200);
    R.examStarted = await run("!!document.getElementById('timer') && !!document.querySelector('[data-act=\"exam-opt\"]')");
    R.examCount = await run("document.querySelectorAll('[data-act=\"exam-goto\"]').length");
    // 在第 1 题停留 3 秒、第 2 题停留 2 秒，制造不均衡用时
    await sleep(3000);
    if (process.env.SLOW === '1') { await sleep(95000); log('slow-wait done'); }  // 让第 1 题真的超时，验证「超时题」卡
    await run("(() => { const c = document.querySelector('[data-act=\"exam-goto\"][data-i=\"1\"]'); if (c) c.click(); return !!c; })()");
    await sleep(2000);
    await run("(() => { const o = document.querySelector('[data-act=\"exam-opt\"]'); if (o) o.click(); return !!o; })()");
    await sleep(300);
    await run("(() => { const c = document.querySelector('[data-act=\"exam-goto\"][data-i=\"2\"]'); if (c) c.click(); return !!c; })()");
    await sleep(1500);
    await run("(() => { const b = document.querySelector('[data-act=\"exam-submit\"]'); if (b) b.click(); return !!b; })()");
    await sleep(700);
    await modalBtn();
    await sleep(1600);

    // 含综合题时会先到「自评」页：每题给半数分，再生成成绩单
    R.gradePage = await run("!!document.querySelector('[data-act=\"finalize-exam\"]')");
    if (R.gradePage) {
      R.essayCount = await run("document.querySelectorAll('[data-act=\"grade-essay\"][data-value=\"0.5\"]').length");
      R.graded = 0;
      for (let k = 0; k < 30; k++) {
        const st = await run(`(() => { const bs = Array.from(document.querySelectorAll('[data-act="grade-essay"][data-value="0.5"]')); const b = bs.find(x => !x.classList.contains('btn-primary')); if (!b) return 'none'; b.click(); return 'clicked'; })()`);
        if (st !== 'clicked') break;
        R.graded++;
        await sleep(120);
      }
      R.gradeLeftHint = await run("(() => { const m = document.body.textContent.match(/还有 (\\d+) 道综合应用题/); return m ? m[1] : ''; })()");
      await run("(() => { const b = document.querySelector('[data-act=\"finalize-exam\"]'); if (b) b.click(); return !!b; })()");
      await sleep(1800);
    }
    R.reportShown = await run("document.body.textContent.indexOf('目标分对比') >= 0");
    R.bodyHead = await run("document.body.innerText.replace(/\\s+/g, ' ').slice(0, 160)");
    R.pageErrors = await run("(window.__errs || []).slice(0, 5)");
    R.pageTitleNow = await run("document.getElementById('pageTitle').textContent");
    R.route = await run("document.querySelector('.side .nav-item.on') ? document.querySelector('.side .nav-item.on').textContent.trim() : ''");
    R.hasTargetCard = await run("document.body.textContent.indexOf('目标分对比') >= 0");
    R.hasChapterTable = await run("!!document.querySelector('table.table')");
    R.chapterRows = await run("document.querySelectorAll('table.table tbody tr').length");
    R.hasSlowCard = await run("document.body.textContent.indexOf('超时题') >= 0");
    R.slowCount = await run("(() => { const t = document.body.textContent.match(/超时题（(\\d+)）/); return t ? t[1] : ''; })()");
    R.hasBlankCard = await run("document.body.textContent.indexOf('没来得及做的题') >= 0");
    R.blankCount = await run("(() => { const t = document.body.textContent.match(/没来得及做的题（(\\d+)）/); return t ? t[1] : ''; })()");
    R.avgSecShown = await run("(() => { const t = document.body.textContent.match(/平均 (\\d+) 秒\\/题/); return t ? t[1] : ''; })()");
    if (process.env.ZOOM === '1') { win.webContents.setZoomFactor(0.62); await sleep(800); }
    await shot('b3-03-exam-report');
    R.contentCount = await run("document.querySelectorAll('.content').length");
    await run("(() => { const v = document.querySelector('.content'); if (v) v.scrollTop = v.scrollHeight; return true; })()");
    await sleep(500);
    R.scrollTopAfter = await run("(() => { const v = document.querySelector('.content'); return v ? v.scrollTop : -1; })()");
    await shot('b3-04-exam-report-bottom');

    R.errors = errors.slice(0, 8);
    log(JSON.stringify(R, null, 2));
  } catch (err) {
    log('fatal: ' + (err && err.stack || err));
  }
  await sleep(300);
  app.quit();
});

app.on('window-all-closed', () => app.quit());
