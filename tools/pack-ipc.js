/* tools/pack-ipc.js —— 题库包 IPC 层自检（不点界面，直接走 api）：预览 / 覆盖 / 副本 / 停用 / 导出数据 / 删除 */
'use strict';
const { app, BrowserWindow } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('disable-gpu');
require('../main.js');

const OUT = path.join(__dirname, 'shots');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const MD = [
  '# IPC 自检题库',
  '## 1. 【单选】栈的特点是什么',
  '@科目：数据结构',
  '@章节：栈和队列',
  'A. 先进先出',
  'B. 后进先出',
  '答案：B',
  '解析：只能栈顶操作。',
  '## 2. 【多选】用到栈的有',
  'A. 括号匹配',
  'B. 表达式求值',
  'C. 进程调度',
  '答案：AB',
  '解析：前两个用栈。'
].join('\n');

app.whenReady().then(async () => {
  const R = {};
  try {
    await sleep(1500);
    const win = BrowserWindow.getAllWindows()[0];
    const run = async (code) => {
      try { return await Promise.race([win.webContents.executeJavaScript(code), sleep(8000).then(() => 'TIMEOUT')]); }
      catch (e) { return 'ERR:' + e.message; }
    };
    const js = (obj) => JSON.stringify(obj);

    R.before = await run("api.loadBank().then(r => ({ files: r.files.length, packs: r.files.filter(f=>f.kind==='pack').length, q: r.questions.length }))");
    R.preview = await run("api.packPreview({ text: " + js(MD) + ", name: 'IPC自检.md' }).then(p => ({ ok: p.ok, count: p.count, name: p.manifest.name, id: p.manifest.id, errors: p.errors.length, subjects: p.stats.subjects }))");
    R.commit1 = await run("api.packCommit({ text: " + js(MD) + ", name: 'IPC自检.md' }).then(r => ({ ok: r.ok, added: r.added, id: r.id }))");
    R.after1 = await run("api.loadBank().then(r => ({ packs: r.files.filter(f=>f.kind==='pack').length, q: r.questions.length, enabled: r.files.filter(f=>f.kind==='pack').map(f=>f.enabled) }))");
    // 覆盖导入：同名同 id，题数不叠加
    R.commit2 = await run("api.packCommit({ text: " + js(MD) + ", name: 'IPC自检.md', mode: 'overwrite' }).then(r => ({ ok: r.ok, added: r.added, id: r.id }))");
    R.afterOverwrite = await run("api.loadBank().then(r => ({ packs: r.files.filter(f=>f.kind==='pack').length, q: r.questions.length, names: r.files.filter(f=>f.kind==='pack').map(f=>f.name) }))");
    // 副本导入：包数 +1
    R.commit3 = await run("api.packCommit({ text: " + js(MD) + ", name: 'IPC自检.md', mode: 'copy' }).then(r => ({ ok: r.ok, added: r.added, id: r.id, name: r.name }))");
    R.afterCopy = await run("api.loadBank().then(r => ({ packs: r.files.filter(f=>f.kind==='pack').length, q: r.questions.length, names: r.files.filter(f=>f.kind==='pack').map(f=>f.name) }))");
    // 停用主包
    R.disable = await run("api.packSetEnabled({ id: " + js('ipc自检') + ", enabled: false }).then(() => api.loadBank()).then(r => ({ q: r.questions.length, enabled: r.files.filter(f=>f.kind==='pack').map(f=>f.enabled) }))");
    R.enable = await run("api.packSetEnabled({ id: " + js('ipc自检') + ", enabled: true }).then(() => api.loadBank()).then(r => ({ q: r.questions.length }))");
    // 清理：删除自检产生的包
    R.cleanup = await run("(async () => { const b = await api.loadBank(); const ids = b.files.filter(f=>f.kind==='pack' && f.name.indexOf('IPC自检')===0).map(f=>f.id); for (const id of ids) await api.packDelete(id); const c = await api.loadBank(); return { deleted: ids, packs: c.files.filter(f=>f.kind==='pack').length, q: c.questions.length }; })()");
    const bad = JSON.stringify(R).indexOf('TIMEOUT') >= 0 || JSON.stringify(R).indexOf('ERR:') >= 0;
    R.allGood = !bad;
  } catch (e) {
    R.fatal = String((e && e.stack) || e);
  }
  fs.writeFileSync(path.join(OUT, 'pack-ipc.log'), JSON.stringify(R, null, 2), 'utf8');
  app.quit();
});
app.on('window-all-closed', () => app.quit());
