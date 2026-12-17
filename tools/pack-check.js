/* tools/pack-check.js —— 批次 8 真实窗口自检：导入向导 / 列表 / 停用 / 删除
 * 用法：electron tools/pack-check.js
 */
'use strict';
const { app, BrowserWindow } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('disable-gpu');
require('../main.js');

const OUT = path.join(__dirname, 'shots');
const LOG = path.join(OUT, 'pack-check.log');
try { fs.mkdirSync(OUT, { recursive: true }); } catch (e) { }
try { fs.unlinkSync(LOG); } catch (e) { }
const log = (m) => { try { fs.appendFileSync(LOG, (typeof m === 'string' ? m : JSON.stringify(m, null, 2)) + '\n'); } catch (e) { } };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const MD = [
  '# 自检题库',
  '## 1. 【单选】栈的特点是什么',
  '@科目：数据结构',
  '@章节：栈和队列',
  'A. 先进先出',
  'B. 后进先出',
  '答案：B',
  '解析：只能在栈顶插入删除，所以后进先出。',
  '## 2. 【多选】下列用到栈的有',
  'A. 括号匹配',
  'B. 表达式求值',
  'C. 进程调度',
  '答案：AB',
  '解析：前两个典型用栈。'
].join('\n');

app.whenReady().then(async () => {
  const R = {};
  try {
    await sleep(1600);
    const win = BrowserWindow.getAllWindows()[0];
    const run = async (code) => { try { return await win.webContents.executeJavaScript(code); } catch (e) { return 'ERR:' + e.message; } };
    const shot = async (name) => {
      await run("new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))");
      await sleep(500);
      await win.webContents.capturePage().catch(() => { });
      await sleep(200);
      const img = await win.webContents.capturePage();
      fs.writeFileSync(path.join(OUT, name + '.png'), img.toPNG());
    };
    win.setContentSize(1440, 940);

    const waitFor = async (expr, ms) => {
      const t0 = Date.now();
      while (Date.now() - t0 < (ms || 8000)) {
        if (await run('(() => { try { return !!(' + expr + '); } catch (e) { return false; } })()') === true) return true;
        await sleep(200);
      }
      return false;
    };

    await waitFor("document.querySelector('[data-act=\"nav\"][data-route=\"bank\"]')", 15000);
    await run("document.querySelector('[data-act=\"nav\"][data-route=\"bank\"]').click()");
    await waitFor("document.querySelectorAll('.wizard-steps').length", 8000);
    await sleep(400);
    R.step0 = await run("(() => { const b=document.body.innerText; return { wizard: b.indexOf('导入题库包')>=0, steps: document.querySelectorAll('.wizard-steps .step').length, packs: document.querySelectorAll('.pack-row').length, legacy: document.querySelectorAll('[data-act=\"del-bank\"]').length }; })()");
    await shot('p8-1-wizard');

    // 用假文件选择替换对话框，喂一份 Markdown
    await run("Store.packPickFile = async () => ({ ok: true, name: '自检题库.md', path: 'C:/tmp/自检题库.md', text: " + JSON.stringify(MD) + " })");
    await run("document.querySelector('[data-act=\"pack-pick-file\"]').click()");
    await sleep(900);
    R.preview = await run("(() => { const v=document.getElementById('view'); const b=v.innerText; return { hasPreview: b.indexOf('预览：')>=0, count: (v.querySelector('.big-num')||{}).textContent, samples: v.querySelectorAll('.sample-item').length, ok: b.indexOf('校验通过')>=0, conflict: v.querySelectorAll('.conflict').length, confirmBtn: !!v.querySelector('[data-act=\"pack-confirm\"]') }; })()");
    await shot('p8-2-preview');

    await run("document.querySelector('[data-act=\"pack-confirm\"]').click()");
    await sleep(1500);
    R.done = await run("(() => { const v=document.getElementById('view'); const b=v.innerText; return { done: b.indexOf('导入完成')>=0, added: (b.match(/共 (\\d+) 题/)||[])[1] || '', toast: (document.querySelector('.toast')||{}).textContent || '' }; })()");
    await shot('p8-3-done');

    await run("document.querySelector('[data-act=\"nav\"][data-route=\"bank\"]').click()");
    await sleep(700);
    R.list = await run("(() => { const rows=[...document.querySelectorAll('.pack-row')]; return { packs: rows.length, names: rows.map(r=>r.querySelector('.t').innerText.trim().split('\\n')[0]), enabled: rows.map(r=>!!r.querySelector('.switch.on')), total: document.getElementById('sidebarFoot').textContent }; })()");
    await shot('p8-4-list');

    // 停用第一个包
    await run("(() => { const r=document.querySelector('.pack-row .switch'); if (r) r.click(); return true; })()");
    await sleep(1200);
    R.afterToggle = await run("(() => { const rows=[...document.querySelectorAll('.pack-row')]; const r=rows[0]; return { off: !!r.querySelector('.switch:not(.on)'), tag: r.innerText.indexOf('已停用')>=0, total: document.getElementById('sidebarFoot').textContent }; })()");
    await shot('p8-5-disabled');

    // 再启用回来
    await run("(() => { const r=document.querySelector('.pack-row .switch'); if (r) r.click(); return true; })()");
    await sleep(1000);
    R.afterEnable = await run("document.getElementById('sidebarFoot').textContent");

    // 删除（跳过确认框）
    await run("UI.confirmBox = async () => true");
    await run("(() => { const b=document.querySelector('.pack-row [data-act=\"pack-del\"]'); if (b) b.click(); return !!b; })()");
    await sleep(1200);
    R.afterDelete = await run("(() => ({ packs: document.querySelectorAll('.pack-row').length, total: document.getElementById('sidebarFoot').textContent }))()");
    await shot('p8-6-deleted');

    // ---- 冲突处理：同一个包再导一次 ----
    log('step: conflict-phase-start');
    await run("Store.packPickFile = async () => ({ ok: true, name: '自检题库.md', path: 'C:/tmp/自检题库.md', text: " + JSON.stringify(MD) + " })");
    await run("document.querySelector('[data-act=\"nav\"][data-route=\"bank\"]').click()");
    await waitFor("document.querySelector('[data-act=\"pack-pick-file\"]')", 8000);
    log('step: click pick (2nd)');
    await run("document.querySelector('[data-act=\"pack-pick-file\"]').click()");
    log('step: wait conflict');
    await waitFor("document.querySelector('.conflict')", 10000);
    log('step: conflict ready');
    R.conflict = await run("(() => { const c=document.querySelector('.conflict'); return { shown: !!c, text: c ? c.innerText.replace(/\\s+/g,' ').slice(0,60) : '', radios: document.querySelectorAll('input[name=\"packMode\"]').length }; })()");
    await shot('p8-7-conflict');

    // 选“覆盖更新”再导入：包数不变、题数不变
    await run("(() => { const r=document.querySelector('input[name=\"packMode\"][value=\"overwrite\"]'); if (r) r.click(); return true; })()");
    await run("document.querySelector('[data-act=\"pack-confirm\"]').click()");
    await sleep(1600);
    await run("document.querySelector('[data-act=\"nav\"][data-route=\"bank\"]').click()");
    await waitFor("document.querySelectorAll('.pack-row').length", 6000);
    R.overwrite = await run("(() => ({ packs: document.querySelectorAll('.pack-row').length, total: document.getElementById('sidebarFoot').textContent }))()");

    // 再导一次，这次选“作为新包导入”
    await run("document.querySelector('[data-act=\"pack-pick-file\"]').click()");
    await waitFor("document.querySelector('.conflict')", 8000);
    await run("(() => { const r=document.querySelector('input[name=\"packMode\"][value=\"copy\"]'); if (r) r.click(); return true; })()");
    await run("document.querySelector('[data-act=\"pack-confirm\"]').click()");
    await sleep(1600);
    await run("document.querySelector('[data-act=\"nav\"][data-route=\"bank\"]').click()");
    await waitFor("document.querySelectorAll('.pack-row').length", 6000);
    R.copy = await run("(() => ({ packs: document.querySelectorAll('.pack-row').length, names: [...document.querySelectorAll('.pack-row .t')].map(e=>e.innerText.trim().split('\\n')[0]), total: document.getElementById('sidebarFoot').textContent }))()");
    await shot('p8-8-copy');

    // 收尾：删掉自检产生的包
    await run("UI.confirmBox = async () => true");
    for (let i = 0; i < 4; i++) {
      const has = await run("!!document.querySelector('.pack-row [data-act=\"pack-del\"]')");
      if (!has) break;
      await run("document.querySelector('.pack-row [data-act=\"pack-del\"]').click()");
      await sleep(1200);
    }
    R.cleanup = await run("(() => ({ packs: document.querySelectorAll('.pack-row').length, total: document.getElementById('sidebarFoot').textContent }))()");

    R.consoleErrors = await run("(window.__errs || []).length");
    log(R);
  } catch (err) {
    log('fatal: ' + ((err && err.stack) || err));
  }
  await sleep(200);
  app.quit();
});

app.on('window-all-closed', () => app.quit());
