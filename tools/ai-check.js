/* tools/ai-check.js —— 批次 2 联调：本地假接口 + 真实点击链路
 * 验证：浮钮显隐 / 未配置引导 / 上下文条 / 快捷问 / Markdown / 追问带历史 / 设置页供应商切换 / 测试连接
 * 用法：node tools/mock-openai.js 起假接口，然后 electron tools/ai-check.js
 */
'use strict';
const { app, BrowserWindow } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('disable-gpu');
require('../main.js');   // 复用真正的窗口、preload 与 IPC

const OUT = path.join(__dirname, 'shots');
const LOG_PATH = path.join(OUT, 'ai.log');
const REQ_LOG = path.join(OUT, 'ai-req.json');
try { fs.mkdirSync(OUT, { recursive: true }); } catch (e) { }
try { fs.unlinkSync(LOG_PATH); } catch (e) { }
const log = (m) => { try { fs.appendFileSync(LOG_PATH, m + '\n'); } catch (e) { } };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const AI_FILE = path.join(app.getPath('userData'), 'ai.json');
const BAK = AI_FILE + '.check-bak';

process.on('unhandledRejection', e => log('unhandled: ' + (e && e.message)));
process.on('uncaughtException', e => log('uncaught: ' + (e && e.message)));

app.whenReady().then(async () => {
  try {
    await sleep(1500);
    const win = BrowserWindow.getAllWindows()[0];
    if (!win) { log('NO WINDOW'); app.quit(); return; }
    win.setContentSize(1440, 900);

    const errors = [];
    win.webContents.on('console-message', (e, l, m) => {
      if (l && typeof l === 'object') { if (l.level === 'error') errors.push(l.message); return; }
      if (l >= 2) errors.push(m);
    });

    const run = async (code) => {
      try { return await win.webContents.executeJavaScript(code); }
      catch (e) { return 'ERR:' + e.message; }
    };
    const clickNav = (route) => run("(() => { const b = document.querySelector('[data-act=\"nav\"][data-route=\"" + route + "\"]'); if (b) b.click(); return !!b; })()");
    const confirmModal = () => run("(() => { const m = document.querySelector('.modal'); if (!m) return 'none'; const b = Array.from(m.querySelectorAll('button')).find(x => /退出|确定|确认/.test(x.textContent)); if (b) { b.click(); return 'ok'; } return 'no-btn'; })()");
    const go = async (route) => {
      await clickNav(route);
      await sleep(400);
      const r = await confirmModal();
      if (r !== 'none') { await sleep(450); await clickNav(route); await sleep(500); }
      await sleep(200);
    };

    const R = {};

    // 0. 备份并清掉已有 AI 配置，先验证"未配置"引导
    try {
      if (fs.existsSync(AI_FILE)) fs.copyFileSync(AI_FILE, BAK);
      if (fs.existsSync(AI_FILE)) fs.unlinkSync(AI_FILE);
    } catch (e) { }

    await win.webContents.reload();
    await sleep(1400);

    // 1. 进练习，答一题（选 A，多半是错的）
    await go('practice');
    R.countChips = await run("document.querySelectorAll('[data-act=\"set-count\"]').length");
    await run("(() => { const c = Array.from(document.querySelectorAll('[data-act=\"set-count\"]')).find(x => x.dataset.value === '1'); if (c) c.click(); return !!c; })()");
    await sleep(250);
    await run("(() => { const b = document.querySelector('[data-act=\"start-practice\"]'); if (b) b.click(); return !!b; })()");
    await sleep(700);
    await run("(() => { const o = document.querySelectorAll('[data-act=\"opt\"]'); if (o[0]) o[0].click(); return !!o.length; })()");
    await sleep(250);
    await run("(() => { const b = document.querySelector('[data-act=\"submit-answer\"]'); if (b) b.click(); return !!b; })()");
    await sleep(600);

    // 2. 做题页应该出现浮钮
    R.fabVisible = await run("(() => { const f = document.getElementById('aiFab'); return !!f && f.classList.contains('show'); })()");
    R.questionLoaded = await run("!!document.querySelector('.q-card')");

    // 3. 未配置时打开抽屉：给引导，不报错
    await run("document.getElementById('aiFab').click()");
    await sleep(500);
    R.drawerOpen = await run("!!document.querySelector('.ai-drawer.open')");
    R.emptyHint = await run("(() => { const b = document.getElementById('aiBody'); return b ? b.textContent.trim().slice(0, 30) : ''; })()");
    R.contextStrip = await run("(() => { const c = document.getElementById('aiContext'); return c ? c.textContent.trim().slice(0, 50) : ''; })()");
    R.hasSetupBtn = await run("!!document.querySelector('[data-act=\"ai-settings\"]')");
    await run("document.querySelector('[data-act=\"ai-close\"]').click()");
    await sleep(300);

    // 4. 配好假接口，问一次快捷问
    R.setCfg = await run("window.api.aiSetConfig({ provider: 'custom', baseUrl: 'http://127.0.0.1:18777/v1', model: 'mock-gpt', key: 'test-key-123' })");
    await run("window.Ai.refresh()");
    await sleep(500);
    await run("document.getElementById('aiFab').click()");
    await sleep(400);
    R.modelLabel = await run("document.getElementById('aiModel').textContent");
    await run("(() => { const c = document.querySelector('[data-act=\"ai-quick\"][data-mode=\"whereWrong\"]'); if (c) c.click(); return !!c; })()");
    await sleep(2600);
    R.bubbleCount = await run("document.querySelectorAll('.ai-msg').length");
    R.botText = await run("(() => { const b = document.querySelectorAll('.ai-msg.bot .ai-bubble'); return b.length ? b[b.length - 1].textContent.trim().slice(0, 40) : ''; })()");
    R.mdRendered = await run("!!document.querySelector('.ai-msg.bot .ai-bubble.md strong')");
    R.quickInUserBubble = await run("(() => { const u = document.querySelector('.ai-msg.user .ai-bubble'); return u ? u.textContent.trim().slice(0, 40) : ''; })()");

    // 5. 自由追问：历史应带进请求
    await run("(() => { const i = document.getElementById('aiInput'); i.value = '那如果插入的是 21 呢？'; i.dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('aiSend').click(); return true; })()");
    await sleep(2600);
    R.bubbleCount2 = await run("document.querySelectorAll('.ai-msg').length");
    let req = null;
    try { req = JSON.parse(fs.readFileSync(REQ_LOG, 'utf8')); } catch (e) { }
    if (req) {
      R.reqAuth = req.auth;
      R.reqUrl = req.url;
      R.reqModel = req.model;
      R.reqMsgCount = (req.messages || []).length;
      const u = (req.messages || []).filter(m => m.role === 'user').map(m => m.content).join('\n');
      R.reqHasStem = u.indexOf('题干') >= 0;
      R.reqHasOptions = u.indexOf('A. ') >= 0;
      R.reqHasAnswer = u.indexOf('正确答案') >= 0;
      R.reqHasExplanation = u.indexOf('题库解析') >= 0;
      R.reqHasPicked = u.indexOf('我的选择') >= 0;
      R.reqHasFollowUp = u.indexOf('那如果插入的是 21 呢') >= 0;
    } else {
      R.reqMissing = true;
    }
    await run("document.querySelector('[data-act=\"ai-close\"]').click()");
    await sleep(300);

    // 6. 设置页：六家供应商 + 切换自动填 + 测试连接 + 保存
    await go('settings');
    R.providerOptions = await run("document.querySelectorAll('#aiProvider option').length");
    await run("(() => { const s = document.getElementById('aiProvider'); s.value = 'qwen'; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()");
    await sleep(400);
    R.afterQwenBase = await run("document.getElementById('aiBaseUrl').value");
    R.afterQwenModel = await run("document.getElementById('aiModelInput').value");
    await run("(() => { document.getElementById('aiBaseUrl').value = 'http://127.0.0.1:18777/v1'; document.getElementById('aiModelInput').value = 'mock-gpt'; document.getElementById('aiKey').value = 'test-key-123'; document.querySelector('[data-act=\"ai-test\"]').click(); return true; })()");
    await sleep(2400);
    R.testToast = await run("document.getElementById('toast').textContent.trim()");
    await run("document.querySelector('[data-act=\"ai-save\"]').click()");
    await sleep(1200);
    R.saveToast = await run("document.getElementById('toast').textContent.trim()");
    R.savedFile = (function () {
      try { const j = JSON.parse(fs.readFileSync(AI_FILE, 'utf8')); return { provider: j.provider, model: j.model, keyLen: String(j.key || '').length }; }
      catch (e) { return 'ERR:' + e.message; }
    })();

    // 7. 收尾：恢复原配置
    try {
      if (fs.existsSync(BAK)) { fs.copyFileSync(BAK, AI_FILE); fs.unlinkSync(BAK); }
      else if (fs.existsSync(AI_FILE)) fs.unlinkSync(AI_FILE);
    } catch (e) { }

    R.errors = errors.slice(0, 8);
    log(JSON.stringify(R, null, 2));
  } catch (err) {
    log('fatal: ' + (err && err.stack || err));
  }
  await sleep(300);
  app.quit();
});

app.on('window-all-closed', () => app.quit());
