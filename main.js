const { app, BrowserWindow, ipcMain, dialog, shell, Menu } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const Core = require('./src/js/core.js');

// 固定应用名，保证开发态与打包后学习数据落在同一目录（%APPDATA%/408-Quiz）
app.setName('408-Quiz');

let win = null;
let BANK_DIR = '';
let STATE_FILE = '';
let MARKER = '';

/* ---------------- 目录初始化 ---------------- */

function copyDefaults() {
  const def = path.join(__dirname, 'bank');
  if (!fs.existsSync(def)) return;
  fs.readdirSync(def).filter(f => f.toLowerCase().endsWith('.json')).forEach(f => {
    const dst = path.join(BANK_DIR, f);
    if (!fs.existsSync(dst)) fs.copyFileSync(path.join(def, f), dst);
  });
}

function initDirs() {
  const userData = app.getPath('userData');
  BANK_DIR = path.join(userData, 'bank');
  STATE_FILE = path.join(userData, 'state.json');
  MARKER = path.join(userData, '.initialized');
  if (!fs.existsSync(BANK_DIR)) fs.mkdirSync(BANK_DIR, { recursive: true });
  if (!fs.existsSync(MARKER)) {
    copyDefaults();
    fs.writeFileSync(MARKER, new Date().toISOString(), 'utf8');
  }
}

/* ---------------- 题库读写 ---------------- */

function normalizeList(list) {
  const out = [];
  const seen = new Set();
  (list || []).forEach(raw => {
    const r = Core.normalizeQuestion(raw);
    if (!r.question) return;
    if (seen.has(r.question.id)) return; // 去重
    seen.add(r.question.id);
    out.push(r.question);
  });
  return out;
}

function loadBank() {
  const files = [];
  const questions = [];
  const errors = [];
  if (fs.existsSync(BANK_DIR)) {
    fs.readdirSync(BANK_DIR).filter(f => f.toLowerCase().endsWith('.json')).forEach(f => {
      const full = path.join(BANK_DIR, f);
      try {
        const text = fs.readFileSync(full, 'utf8');
        const parsed = Core.parseBankText(text);
        const qs = normalizeList(parsed.questions);
        files.push({
          file: f,
          count: qs.length,
          size: fs.statSync(full).size,
          mtime: fs.statSync(full).mtime.toISOString(),
          subjects: Array.from(new Set(qs.map(q => q.subject)))
        });
        qs.forEach(q => { if (!questions.find(x => x.id === q.id)) questions.push(q); });
        parsed.errors.slice(0, 5).forEach(e => errors.push(f + '：' + e));
      } catch (e) {
        errors.push(f + ' 读取失败：' + e.message);
      }
    });
  }
  return { questions, files, errors, bankDir: BANK_DIR };
}

function saveStateAtomic(state) {
  const tmp = STATE_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmp, STATE_FILE);
}

/* ---------------- IPC ---------------- */

function registerIpc() {
  ipcMain.handle('app:info', () => ({
    version: require('./package.json').version,
    userData: app.getPath('userData'),
    bankDir: BANK_DIR,
    stateFile: STATE_FILE,
    electron: process.versions.electron,
    platform: process.platform
  }));

  ipcMain.handle('bank:load', () => loadBank());

  ipcMain.handle('bank:import', (e, payload) => {
    const p = payload || {};
    const parsed = Core.parseBankText(p.text || '');
    const qs = normalizeList(parsed.questions);
    if (!qs.length) return { ok: false, added: 0, errors: parsed.errors.slice(0, 20) };
    const stamp = new Date();
    const pad = n => (n < 10 ? '0' + n : '' + n);
    const name = 'import_' + stamp.getFullYear() + pad(stamp.getMonth() + 1) + pad(stamp.getDate()) +
      '_' + pad(stamp.getHours()) + pad(stamp.getMinutes()) + pad(stamp.getSeconds()) + '.json';
    const full = path.join(BANK_DIR, name);
    fs.writeFileSync(full, JSON.stringify({ source: p.source || '本程序导入', importedAt: stamp.toISOString(), questions: qs }, null, 2), 'utf8');
    return { ok: true, added: qs.length, file: name, errors: parsed.errors.slice(0, 20) };
  });

  ipcMain.handle('bank:delete', (e, file) => {
    const safe = path.basename(String(file || ''));
    const full = path.join(BANK_DIR, safe);
    if (!safe || !fs.existsSync(full)) return { ok: false, error: '文件不存在' };
    fs.unlinkSync(full);
    return { ok: true };
  });

  ipcMain.handle('bank:open', async () => {
    await shell.openPath(BANK_DIR);
    return { ok: true };
  });

  ipcMain.handle('bank:pick', async () => {
    const r = await dialog.showOpenDialog(win, {
      title: '选择题库文件',
      filters: [{ name: '题库文件', extensions: ['json', 'csv', 'txt'] }],
      properties: ['openFile']
    });
    if (r.canceled || !r.filePaths.length) return { ok: false };
    const file = r.filePaths[0];
    return { ok: true, name: path.basename(file), text: fs.readFileSync(file, 'utf8') };
  });

  ipcMain.handle('state:load', () => {
    try {
      if (!fs.existsSync(STATE_FILE)) return Core.ensureState({});
      const s = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
      return Core.ensureState(s);
    } catch (e) {
      return Core.ensureState({});
    }
  });

  ipcMain.handle('state:save', (e, state) => {
    try {
      saveStateAtomic(Core.ensureState(state));
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('state:export', async (e, state) => {
    const r = await dialog.showSaveDialog(win, {
      title: '导出学习数据',
      defaultPath: '408刷题_备份_' + Core.dateStr() + '.json',
      filters: [{ name: 'JSON', extensions: ['json'] }]
    });
    if (r.canceled || !r.filePath) return { ok: false };
    fs.writeFileSync(r.filePath, JSON.stringify(state, null, 2), 'utf8');
    return { ok: true, path: r.filePath };
  });

  ipcMain.handle('state:reset', () => {
    try {
      if (fs.existsSync(STATE_FILE)) fs.unlinkSync(STATE_FILE);
      return { ok: true };
    } catch (e) { return { ok: false, error: e.message }; }
  });

  ipcMain.handle('template:save', async (e, kind) => {
    const isCsv = kind !== 'json';
    const r = await dialog.showSaveDialog(win, {
      title: '保存题库模板',
      defaultPath: isCsv ? '题库模板.csv' : '题库模板.json',
      filters: [{ name: isCsv ? 'CSV' : 'JSON', extensions: [isCsv ? 'csv' : 'json'] }]
    });
    if (r.canceled || !r.filePath) return { ok: false };
    fs.writeFileSync(r.filePath, '\uFEFF' + templateText(kind), 'utf8');
    return { ok: true, path: r.filePath };
  });
}

function templateText(kind) {
  if (kind === 'json') {
    const sample = [
      {
        id: 'DS-0001', subject: '数据结构', chapter: '线性表', type: 'single',
        stem: '在长度为 n 的顺序表中，删除第 i 个元素（1≤i≤n）需要移动的元素个数是（　）。',
        options: ['n-i', 'n-i+1', 'n-i-1', 'i'],
        answer: 'A',
        explanation: '删除第 i 个元素后，其后的第 i+1 ~ n 个元素需前移一位，共 n-i 个。',
        difficulty: 1, score: 2, tags: ['顺序表', '时间复杂度']
      },
      {
        subject: '操作系统', chapter: '内存管理', type: 'essay',
        stem: '某系统采用分页存储管理，页大小 4KB，…… 求页表项数与物理地址位数。',
        answer: '写出完整解答过程：……',
        explanation: '考点：页表长度、地址结构划分。', difficulty: 3, score: 10
      }
    ];
    return JSON.stringify({ questions: sample }, null, 2);
  }
  const header = '科目,章节,题型,题干,选项A,选项B,选项C,选项D,答案,解析,难度,分值,标签';
  const row1 = '数据结构,线性表,单选,在长度为n的顺序表中删除第i个元素需要移动多少个元素,n-i,n-i+1,n-i-1,i,A,删除后第i+1到第n个元素前移一位共n-i个,1,2,"顺序表;时间复杂度"';
  const row2 = '操作系统,内存管理,主观,某系统页大小4KB、逻辑地址32位，求页表项数并划分地址结构,,,,,写出完整解答过程,考查页表长度计算,3,10,分页';
  return [header, row1, row2].join('\n');
}

/* ---------------- 窗口 ---------------- */

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 1040,
    minHeight: 700,
    backgroundColor: '#f5f7fb',
    title: '408 刷题',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false
    }
  });
  win.loadFile(path.join(__dirname, 'src', 'index.html'));
  // 外链一律用系统浏览器打开
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.on('closed', () => { win = null; });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
  });
  app.whenReady().then(() => {
    initDirs();
    registerIpc();
    Menu.setApplicationMenu(null);
    createWindow();
    app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
  });
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
}
