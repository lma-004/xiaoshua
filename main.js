const { app, BrowserWindow, ipcMain, dialog, shell, Menu, protocol, nativeTheme } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const Core = require('./src/js/core.js');

// 固定应用名：软件对外叫「小刷」，但数据目录仍沿用 408-Quiz，
// 否则改名后 userData 换到新目录，老用户的学习记录 / 错题本 / AI 配置会像被清空
app.setName('408-Quiz');
try { app.setAppUserModelId('com.xiaoshua.quiz'); } catch (e) { /* 只在 Windows 有意义 */ }
// 标题栏默认浅色，等渲染层拿到用户选的主题后再同步（避免系统深色模式下挂一条黑边）
try { nativeTheme.themeSource = 'light'; } catch (e) { /* 忽略 */ }

// 题库图片走自定义协议，题库里的绝对路径在加载时改写成 quizimg://bank/...，换机器不裂图
protocol.registerSchemesAsPrivileged([{
  scheme: 'quizimg',
  privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true }
}]);

let win = null;
let BANK_DIR = '';
let STATE_FILE = '';
let SNAPSHOT_FILE = '';
let EVENTS_FILE = '';
let MARKER = '';
let PACK_STATE_FILE = '';
let BANK_URL_PREFIX = '';
let STATE = null;      // 主进程持有的权威状态
let SEQ = 0;           // 事件序号
let EVENTS_SINCE_SNAPSHOT = 0;
let AI_FILE = '';      // AI 配置（含 Key），与学习数据分开放，导出学习记录不会带出 Key
let USAGE_FILE = '';   // AI 用量账本

/* ---------------- 目录初始化 ---------------- */

function copyDefaults() {
  const def = path.join(__dirname, 'bank');
  if (!fs.existsSync(def)) return;
  fs.readdirSync(def).filter(f => f.toLowerCase().endsWith('.json')).forEach(f => {
    const dst = path.join(BANK_DIR, f);
    if (!fs.existsSync(dst)) fs.copyFileSync(path.join(def, f), dst);
  });
  // 题图（真卷的图片）也要一起铺过去，否则第一次装完题干图片全裂
  const copyDir = (from, to) => {
    fs.mkdirSync(to, { recursive: true });
    fs.readdirSync(from, { withFileTypes: true }).forEach((e) => {
      const a = path.join(from, e.name);
      const b = path.join(to, e.name);
      if (e.isDirectory()) copyDir(a, b);
      else if (!fs.existsSync(b)) fs.copyFileSync(a, b);
    });
  };
  const srcImg = path.join(def, 'images');
  if (fs.existsSync(srcImg)) {
    try { copyDir(srcImg, path.join(BANK_DIR, 'images')); } catch (e) { }
  }
  // 随包附带的题库包（例如行测示例），只补不覆盖用户自己导入的
  const srcPacks = path.join(def, 'packs');
  if (fs.existsSync(srcPacks)) {
    try { copyDir(srcPacks, path.join(BANK_DIR, 'packs')); } catch (e) { }
  }
}

function initDirs() {
  const userData = app.getPath('userData');
  BANK_DIR = path.join(userData, 'bank');
  STATE_FILE = path.join(userData, 'state.json');          // v1 旧文件，只读 + 迁移
  SNAPSHOT_FILE = path.join(userData, 'snapshot.json');    // v2 快照
  EVENTS_FILE = path.join(userData, 'events.jsonl');       // v2 作答事件日志
  AI_FILE = path.join(userData, 'ai.json');                // AI 配置（BYOK，含 Key，不进学习数据）
  USAGE_FILE = path.join(userData, 'ai-usage.json');       // AI 用量账本（只有 token 和钱，没有对话内容）
  MARKER = path.join(userData, '.initialized');
  PACK_STATE_FILE = path.join(userData, 'pack-state.json');  // 停用的题库包 id（与学习数据分开）
  BANK_URL_PREFIX = pathToFileURL(BANK_DIR).href;
  if (!fs.existsSync(BANK_DIR)) fs.mkdirSync(BANK_DIR, { recursive: true });
  if (!fs.existsSync(MARKER)) {
    copyDefaults();
    fs.writeFileSync(MARKER, new Date().toISOString(), 'utf8');
  } else {
    // 老用户升级：把新版本随包带的默认题库包补进去（只补缺的，不动用户自己的）
    try { copyDefaults(); } catch (e) { }
  }
}

/* ---------------- 题库读写 ---------------- */

/**
 * 把题库里写死的 file:///…/bank/… 图片地址换成 quizimg://bank/…
 * 这样题库在别人机器上、或换了数据目录也不会裂图。
 */
function localizeMedia(q) {
  const fix = (s) => {
    let t = String(s == null ? '' : s);
    if (!t || t.indexOf('file://') < 0) return t;
    t = t.split(BANK_URL_PREFIX + '/').join('quizimg://bank/');
    t = t.split(BANK_URL_PREFIX).join('quizimg://bank');
    // 兼容 /bank/images 被重复拼的情况
    return t.replace(/quizimg:\/\/bank\/bank\//g, 'quizimg://bank/');
  };
  q.stem = fix(q.stem);
  q.explanation = fix(q.explanation);
  q.answerText = fix(q.answerText);
  q.images = (q.images || []).map(fix);
  (q.options || []).forEach(o => { o.text = fix(o.text); });
  return q;
}

function normalizeList(list, bankId) {
  const out = [];
  const seen = new Set();
  (list || []).forEach(raw => {
    const r = Core.normalizeQuestion(raw, { bankId: bankId });
    if (!r.question) return;
    if (seen.has(r.question.id)) return; // 去重
    seen.add(r.question.id);
    out.push(localizeMedia(r.question));
  });
  return out;
}

/* ---------------- 题库包（packs/<id>/…） ---------------- */

function packsDir() { return path.join(BANK_DIR, 'packs'); }

function listPackDirs() {
  const d = packsDir();
  if (!fs.existsSync(d)) return [];
  try {
    return fs.readdirSync(d, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => path.join(d, e.name));
  } catch (e) { return []; }
}

function readJsonl(file, def) {
  try {
    if (!fs.existsSync(file)) return def;
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) { return def; }
}

function readPackAt(dir) {
  return {
    dir: dir,
    manifest: readJsonl(path.join(dir, 'manifest.json'), {}),
    items: readJsonl(path.join(dir, 'items.json'), []),
    groups: readJsonl(path.join(dir, 'groups.json'), [])
  };
}

function walkFiles(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  const walk = (d) => {
    fs.readdirSync(d, { withFileTypes: true }).forEach(e => {
      const full = path.join(d, e.name);
      if (e.isDirectory()) walk(full);
      else out.push(full);
    });
  };
  try { walk(dir); } catch (e) { }
  return out;
}

function countAssets(dir) { return walkFiles(path.join(dir, 'assets')).length; }

function packSize(dir) {
  return walkFiles(dir).reduce((n, f) => { try { return n + fs.statSync(f).size; } catch (e) { return n; } }, 0);
}

function packMtime(dir) {
  try {
    const f = path.join(dir, 'manifest.json');
    return fs.statSync(fs.existsSync(f) ? f : dir).mtime.toISOString();
  } catch (e) { return new Date().toISOString(); }
}

/** 包内相对图片 assets/x.png → quizimg://bank/packs/<id>/assets/x.png */
function fixPackMedia(q, packId) {
  const base = 'quizimg://bank/packs/' + encodeURIComponent(packId) + '/';
  const fix = (s) => {
    let t = String(s == null ? '' : s);
    if (!t || t.indexOf('assets/') < 0) return t;
    t = t.replace(/(!\[[^\]]*\]\()assets\//g, '$1' + base + 'assets/');
    t = t.replace(/(["'(])assets\//g, '$1' + base + 'assets/');
    return t;
  };
  q.stem = fix(q.stem);
  q.explanation = fix(q.explanation);
  q.answerText = fix(q.answerText);
  q.images = (q.images || []).map(x => (String(x).indexOf('assets/') === 0 ? base + x : fix(x)));
  (q.options || []).forEach(o => { o.text = fix(o.text); });
  return q;
}

/** 停用的题库包 id 列表：单独存一个文件，避免被渲染层的整份 state 覆盖 */
function readPackState() {
  const j = readJsonSafe(PACK_STATE_FILE);
  if (j && Array.isArray(j.disabled)) return j.disabled.map(String);
  // 早期版本把停用列表放在 settings 里，读一次做迁移
  const legacy = (STATE && STATE.settings && Array.isArray(STATE.settings.bankDisabled)) ? STATE.settings.bankDisabled.map(String) : [];
  if (legacy.length) writePackState(legacy);
  return legacy;
}

function writePackState(list) {
  try {
    fs.writeFileSync(PACK_STATE_FILE, JSON.stringify({ disabled: Array.from(new Set(list || [])) }, null, 2), 'utf8');
    return true;
  } catch (e) { return false; }
}

function disabledPacks() { return readPackState(); }

function setPackEnabled(packId, enabled) {
  const list = new Set(readPackState());
  if (enabled) list.delete(packId); else list.add(packId);
  writePackState(Array.from(list));
  return { ok: true, enabled: enabled, disabled: Array.from(list) };
}

/** 把一份解析好的包写到 bank/packs/<id>/，返回写了多少题 */
function writePack(payload) {
  const p = payload || {};
  const text = String(p.text || '');
  const dirSrc = p.dir ? String(p.dir) : '';
  let parsed;
  if (dirSrc) {
    const pack = readPackAt(dirSrc);
    const man = Core.normalizeManifest(pack.manifest, { name: path.basename(dirSrc) });
    const r = Core.packToQuestions(pack.items, man, pack.groups);
    parsed = { manifest: man, questions: r.questions, groups: pack.groups, items: pack.items, errors: r.errors, kind: 'dir' };
  } else {
    parsed = Core.parsePack(text, { name: p.name || '导入题库' });
  }
  if (!parsed.questions.length) {
    return { ok: false, added: 0, errors: (parsed.errors || []).slice(0, 20), message: '没有可导入的题目' };
  }
  let man = Core.normalizeManifest(parsed.manifest || {}, { name: p.name || '导入题库' });
  if (p.mode === 'copy') man = Core.normalizeManifest(Object.assign({}, man, { id: man.id + '-' + Date.now().toString(36), name: man.name + '（副本）' }), {});
  man.importedAt = new Date().toISOString();
  if (p.source) man.source = String(p.source);
  const dir = path.join(packsDir(), man.id.replace(/[\\/:*?"<>|]/g, '_'));
  fs.mkdirSync(dir, { recursive: true });

  // items：优先写回原始 items（保留 groupId 等自定义字段），否则用归一化后的题目
  let items;
  if (dirSrc && Array.isArray(parsed.items)) {
    items = parsed.items.map(it => Object.assign({}, it));
  } else {
    items = parsed.questions.map(q => ({
      id: q.id, subject: q.subject, chapter: q.chapter, type: q.type, stem: q.stem,
      options: q.options.map(o => ({ key: o.key, text: o.text })),
      answer: q.answer, answerText: q.answerText || '', explanation: q.explanation || '',
      difficulty: q.difficulty, score: q.score, tags: q.tags || []
    }));
  }
  const groups = Array.isArray(parsed.groups) ? parsed.groups : [];
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(man, null, 2), 'utf8');
  fs.writeFileSync(path.join(dir, 'items.json'), JSON.stringify(items, null, 2), 'utf8');
  fs.writeFileSync(path.join(dir, 'groups.json'), JSON.stringify(groups, null, 2), 'utf8');
  if (dirSrc) {
    const srcAssets = path.join(dirSrc, 'assets');
    if (fs.existsSync(srcAssets)) {
      const copyDir = (from, to) => {
        fs.mkdirSync(to, { recursive: true });
        fs.readdirSync(from, { withFileTypes: true }).forEach(e => {
          const a = path.join(from, e.name), b = path.join(to, e.name);
          if (e.isDirectory()) copyDir(a, b); else fs.copyFileSync(a, b);
        });
      };
      try { copyDir(srcAssets, path.join(dir, 'assets')); } catch (e) { }
    }
  }
  // 重新启用（覆盖导入时如果之前被停用，导入即视为要用）
  setPackEnabled(man.id, true);
  return { ok: true, added: parsed.questions.length, id: man.id, name: man.name, errors: (parsed.errors || []).slice(0, 20) };
}

/** 预览摘要：题数、科目/题型分布、前 5 道样题、错误 */
function previewOf(parsed, extra) {
  const qs = (parsed && parsed.questions) || [];
  const stats = Core.packStats(qs);
  const sample = qs.slice(0, 5).map(q => ({
    stem: String(q.stem || '').replace(/\s+/g, ' ').slice(0, 80),
    subject: q.subject, chapter: q.chapter, type: q.type,
    answer: (q.answer || []).join('') || String(q.answerText || '').slice(0, 20),
    options: (q.options || []).length
  }));
  return {
    ok: qs.length > 0,
    kind: parsed && parsed.kind,
    manifest: (parsed && parsed.manifest) || null,
    name: (extra && extra.name) || '',
    count: qs.length,
    stats: stats,
    sample: sample,
    errors: ((parsed && parsed.errors) || []).slice(0, 20),
    warnings: ((parsed && parsed.warnings) || []).slice(0, 20)
  };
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
        const bankId = f.replace(/\.json$/i, '');
        const qs = normalizeList(parsed.questions, bankId);
        files.push({
          file: f,
          kind: 'file',
          bankId: bankId,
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
  // 题库包：bank/packs/<包 id>/{manifest,items,groups}.json + assets/
  const disabled = disabledPacks();
  listPackDirs().forEach(dir => {
    const name = path.basename(dir);
    try {
      const pack = readPackAt(dir);
      const man = Core.normalizeManifest(pack.manifest, { name: name, id: name });
      const parsed = Core.packToQuestions(pack.items, man, pack.groups);
      const qs = parsed.questions.map(q => localizeMedia(fixPackMedia(q, name)));
      const enabled = disabled.indexOf(man.id) < 0;
      files.push({
        file: name,
        kind: 'pack',
        bankId: man.id,
        id: man.id,
        name: man.name,
        version: man.version,
        author: man.author,
        description: man.description,
        bankVersion: man.bankVersion,
        count: qs.length,
        size: packSize(dir),
        assets: countAssets(dir),
        mtime: packMtime(dir),
        subjects: Array.from(new Set(qs.map(q => q.subject))),
        scene: man.scene || (qs.length ? Core.sceneOfSubject(qs[0].subject) : ''),
        enabled: enabled
      });
      if (enabled) qs.forEach(q => { if (!questions.find(x => x.id === q.id)) questions.push(q); });
      parsed.errors.slice(0, 5).forEach(e => errors.push(man.name + '：' + e));
    } catch (e) {
      errors.push(name + ' 题库包读取失败：' + e.message);
    }
  });
  // 场景归类：题库包声明的优先，否则按科目推断（便于按考试切换题库）
  questions.forEach(q => {
    q.scene = q.scene || Core.sceneOfSubject(q.subject);
  });
  return { questions, files, errors, bankDir: BANK_DIR, packsDir: packsDir() };
}

function saveStateAtomic(state) {
  const tmp = SNAPSHOT_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmp, SNAPSHOT_FILE);
}

/* ---------------- 状态引擎：快照 + 事件日志 ---------------- */

function readJsonSafe(file) {
  try {
    if (!fs.existsSync(file)) return null;
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) { return null; }
}

/** 迁移前备份旧 state.json，只备份一次，不覆盖上一次备份 */
function backupLegacy() {
  try {
    if (!fs.existsSync(STATE_FILE)) return;
    const bak = STATE_FILE + '.bak';
    if (!fs.existsSync(bak)) fs.copyFileSync(STATE_FILE, bak);
  } catch (e) { /* 备份失败不阻塞启动 */ }
}

function writeSnapshot() {
  try {
    STATE = Core.ensureState(STATE);
    saveStateAtomic(STATE);
    EVENTS_SINCE_SNAPSHOT = 0;
    return true;
  } catch (e) {
    return false;
  }
}

/** 事件里自带的题目快照，重放时用来还原判分所需字段 */
function qFromEvent(evt) {
  return {
    id: evt.qid,
    subject: evt.subject || '未分类',
    chapter: evt.chapter || '未分章',
    type: evt.type || 'single',
    answer: Array.isArray(evt.answer) ? evt.answer : [],
    answerText: evt.answerText || '',
    score: Number(evt.score) || 2
  };
}

/** 重放事件日志：只处理快照之后（seq 更大）且未被计入的作答 */
function replayEvents() {
  if (!fs.existsSync(EVENTS_FILE)) return;
  let lines = [];
  try { lines = fs.readFileSync(EVENTS_FILE, 'utf8').split('\n'); } catch (e) { return; }
  let applied = 0, skipped = 0;
  lines.forEach(line => {
    const t = line.trim();
    if (!t) return;
    let evt;
    try { evt = JSON.parse(t); } catch (e) { return; }
    if (!evt || evt.t !== 'answer' || !evt.qid) return;
    if (Number(evt.seq || 0) <= Number(STATE.meta.seq || 0)) { skipped++; return; }
    // 幂等：同一题同一时刻的作答已存在就跳过（快照已包含）
    const p = STATE.progress[evt.qid];
    if (p && Array.isArray(p.log) && p.log.some(l => l.ts === evt.ts)) {
      STATE.meta.seq = Math.max(Number(STATE.meta.seq || 0), Number(evt.seq || 0));
      skipped++;
      return;
    }
    const resp = { choice: evt.choice || [], self: evt.self, ms: evt.ms };
    Core.applyAnswer(STATE, qFromEvent(evt), resp, evt.score, evt.ts);
    STATE.meta.seq = Math.max(Number(STATE.meta.seq || 0), Number(evt.seq || 0));
    applied++;
  });
  if (applied) writeSnapshot();
  return { applied: applied, skipped: skipped };
}

/**
 * 启动时装载状态：
 * 1) 有 snapshot.json 直接读；2) 否则读旧 state.json 并迁移；3) 都用事件日志补齐
 */
function loadStateEngine() {
  const snap = readJsonSafe(SNAPSHOT_FILE);
  if (snap) {
    STATE = Core.ensureState(snap);
  } else {
    const legacy = readJsonSafe(STATE_FILE);
    if (legacy) {
      backupLegacy();
      STATE = Core.migrateState(legacy);
    } else {
      STATE = Core.migrateState({});
    }
    writeSnapshot();
  }
  SEQ = Number(STATE.meta.seq || 0);
  replayEvents();
  SEQ = Number(STATE.meta.seq || 0);
  return STATE;
}

/** 追加一条作答事件：先落盘日志，再更新内存状态 */
function appendAnswer(evt) {
  const e = evt || {};
  if (!e.qid) return { ok: false, error: '缺少题目 ID' };
  const ts = e.ts || new Date().toISOString();
  const seq = ++SEQ;
  const record = {
    v: 2, t: 'answer', seq: seq, ts: ts,
    qid: e.qid, bankId: e.bankId || '', subject: e.subject || '', chapter: e.chapter || '',
    type: e.type || 'single', score: Number(e.score) || 2,
    answer: Array.isArray(e.answer) ? e.answer : [],
    answerText: e.answerText || '',
    choice: Array.isArray(e.choice) ? e.choice : [],
    self: e.self == null ? null : Number(e.self),
    ms: Number(e.ms) > 0 ? Number(e.ms) : null
  };
  try {
    fs.appendFileSync(EVENTS_FILE, JSON.stringify(record) + '\n', 'utf8');
  } catch (err) {
    return { ok: false, error: '写入日志失败：' + err.message };
  }
  const resp = { choice: record.choice, self: record.self, ms: record.ms };
  const out = Core.applyAnswer(STATE, qFromEvent(record), resp, record.score, ts);
  STATE = out.state;
  STATE.meta.seq = seq;
  EVENTS_SINCE_SNAPSHOT++;
  if (EVENTS_SINCE_SNAPSHOT >= 50) writeSnapshot();
  return { ok: true, seq: seq, result: out.result };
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

  // 窗口标题栏（Windows 的深色/浅色）跟随软件自己的主题走，
  // 否则系统是深色、软件用浅色主题时，顶上会挂一条突兀的黑条
  ipcMain.on('ui:native-theme', (e, mode) => {
    try {
      nativeTheme.themeSource = mode === 'dark' ? 'dark' : (mode === 'system' ? 'system' : 'light');
    } catch (err) { /* 忽略 */ }
  });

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

  ipcMain.handle('pack:pickFile', async () => {
    const r = await dialog.showOpenDialog(win, {
      title: '选择题库文件（JSON / CSV / Markdown）',
      filters: [{ name: '题库文件', extensions: ['json', 'csv', 'md', 'markdown', 'txt'] }],
      properties: ['openFile']
    });
    if (r.canceled || !r.filePaths.length) return { ok: false };
    const file = r.filePaths[0];
    return { ok: true, path: file, name: path.basename(file), text: fs.readFileSync(file, 'utf8') };
  });

  ipcMain.handle('pack:pickDir', async () => {
    const r = await dialog.showOpenDialog(win, {
      title: '选择题库包文件夹（里面有 manifest.json / items.json）',
      properties: ['openDirectory']
    });
    if (r.canceled || !r.filePaths.length) return { ok: false };
    return { ok: true, path: r.filePaths[0], name: path.basename(r.filePaths[0]) };
  });

  ipcMain.handle('pack:preview', (e, payload) => {
    const p = payload || {};
    const parsed = Core.parsePack(String(p.text || ''), { name: p.name || '导入题库' });
    return previewOf(parsed, { name: p.name });
  });

  ipcMain.handle('pack:previewDir', (e, dir) => {
    const src = String(dir || '');
    if (!src || !fs.existsSync(src)) return { ok: false, error: '文件夹不存在' };
    const pack = readPackAt(src);
    const man = Core.normalizeManifest(pack.manifest, { name: path.basename(src) });
    const r = Core.packToQuestions(pack.items, man, pack.groups);
    const parsed = { kind: 'dir', manifest: man, questions: r.questions, groups: pack.groups, errors: r.errors };
    const out = previewOf(parsed, { name: path.basename(src) });
    out.assets = walkFiles(path.join(src, 'assets')).length;
    return out;
  });

  ipcMain.handle('pack:commit', (e, payload) => writePack(payload || {}));

  ipcMain.handle('pack:setEnabled', (e, payload) => {
    const p = payload || {};
    if (!p.id) return { ok: false, error: '缺少包 id' };
    return setPackEnabled(String(p.id), p.enabled !== false);
  });

  ipcMain.handle('pack:delete', (e, id) => {
    const dir = path.join(packsDir(), String(id || '').replace(/[\\/:*?"<>|]/g, '_'));
    if (!fs.existsSync(dir)) return { ok: false, error: '题库包不存在' };
    fs.rmSync(dir, { recursive: true, force: true });
    writePackState(readPackState().filter(x => x !== id));
    return { ok: true };
  });

  ipcMain.handle('pack:export', async (e, id) => {
    const dir = path.join(packsDir(), String(id || '').replace(/[\\/:*?"<>|]/g, '_'));
    if (!fs.existsSync(dir)) return { ok: false, error: '题库包不存在' };
    const pack = readPackAt(dir);
    const man = Core.normalizeManifest(pack.manifest, { name: path.basename(dir) });
    const out = { manifest: man, groups: pack.groups, items: pack.items };
    const r = await dialog.showSaveDialog(win, {
      title: '导出题库包',
      defaultPath: (man.name || '题库包') + '-' + man.version + '.json',
      filters: [{ name: 'JSON', extensions: ['json'] }]
    });
    if (r.canceled || !r.filePath) return { ok: false };
    fs.writeFileSync(r.filePath, JSON.stringify(out, null, 2), 'utf8');
    return { ok: true, path: r.filePath };
  });

  ipcMain.handle('pack:openDir', async () => {
    fs.mkdirSync(packsDir(), { recursive: true });
    await shell.openPath(packsDir());
    return { ok: true };
  });

  ipcMain.handle('state:load', () => {
    try {
      if (!STATE) loadStateEngine();
      return STATE;
    } catch (e) {
      return Core.migrateState({});
    }
  });

  // 作答走事件日志（高频），其余改动（收藏、设置、交卷）仍走整体快照（低频）
  ipcMain.handle('answer:log', (e, evt) => appendAnswer(evt));

  ipcMain.handle('state:save', (e, state) => {
    try {
      const incoming = Core.ensureState(state || {});
      const seq = Math.max(Number(STATE && STATE.meta && STATE.meta.seq ? STATE.meta.seq : 0), Number(incoming.meta.seq || 0));
      incoming.meta = Object.assign({}, incoming.meta, { seq: seq });
      STATE = incoming;
      writeSnapshot();
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  // 导入学习记录：先备份当前快照，再迁移校验后替换
  ipcMain.handle('state:import', async () => {
    const r = await dialog.showOpenDialog(win, {
      title: '导入学习记录',
      filters: [{ name: 'JSON', extensions: ['json'] }],
      properties: ['openFile']
    });
    if (r.canceled || !r.filePaths.length) return { ok: false, canceled: true };
    const file = r.filePaths[0];
    const raw = readJsonSafe(file);
    if (!raw) return { ok: false, error: '文件不是有效的 JSON' };
    const payload = raw.state && typeof raw.state === 'object' ? raw.state : raw;
    if (!payload || typeof payload !== 'object' || (!payload.progress && !payload.daily)) {
      return { ok: false, error: '这不像是本程序导出的学习记录' };
    }
    try {
      if (fs.existsSync(SNAPSHOT_FILE)) {
        fs.copyFileSync(SNAPSHOT_FILE, SNAPSHOT_FILE + '.before-import');
      }
      STATE = Core.migrateState(payload);
      STATE.meta = Object.assign({}, STATE.meta, { seq: SEQ });
      writeSnapshot();
      const counts = {
        progress: Object.keys(STATE.progress || {}).length,
        wrong: Object.keys(STATE.wrong || {}).length,
        fav: Object.keys(STATE.fav || {}).length,
        days: Object.keys(STATE.daily || {}).length
      };
      return { ok: true, counts: counts, from: payload.version || 1 };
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
    const s = Core.ensureState(state || STATE || {});
    const payload = {
      app: '408-Quiz',
      schemaVersion: Core.SCHEMA_VERSION,
      bankVersion: (s.meta && s.meta.bankVersion) || '',
      exportedAt: new Date().toISOString(),
      questionCount: Object.keys(s.progress || {}).length,
      state: s
    };
    fs.writeFileSync(r.filePath, JSON.stringify(payload, null, 2), 'utf8');
    return { ok: true, path: r.filePath };
  });

  ipcMain.handle('state:reset', () => {
    try {
      [SNAPSHOT_FILE, EVENTS_FILE, STATE_FILE].forEach(f => {
        if (f && fs.existsSync(f)) fs.unlinkSync(f);
      });
      STATE = Core.migrateState({});
      SEQ = 0;
      writeSnapshot();
      return { ok: true };
    } catch (e) { return { ok: false, error: e.message }; }
  });

  /* ---- AI 小助手：配置只在本机，请求走主进程（渲染层不直接联网） ---- */

  ipcMain.handle('ai:config:get', () => readAiConfig());

  ipcMain.handle('ai:config:set', (e, cfg) => saveAiConfig(cfg));

  ipcMain.handle('ai:test', async (e, cfg) => {
    const incoming = cfg || {};
    const old = readJsonSafe(AI_FILE) || {};
    // 设置页的 Key 框留空 = 用已保存的那把；只比较 Base URL，避免切供应商时误用旧 Key
    const merged = Object.assign({}, old, incoming);
    if (!String(incoming.key || '').trim() && old.key &&
      (!incoming.baseUrl || String(incoming.baseUrl).replace(/\/+$/, '') === String(old.baseUrl || '').replace(/\/+$/, ''))) {
      merged.key = old.key;
    }
    const check = Core.checkAiConfig(merged);
    if (!check.ok) return { ok: false, errors: check.errors };
    const t0 = Date.now();
    const r = await aiPost(check.config, Core.aiRequestBody(check.config, [
      { role: 'user', content: '只回复两个字：可以' }
    ]), 25000);
    if (!r.ok) return { ok: false, error: r.error, status: r.status };
    return { ok: true, text: r.text.slice(0, 40), ms: Date.now() - t0, model: check.config.model };
  });

  ipcMain.handle('ai:chat', async (e, payload) => {
    const p = payload || {};
    const saved = readJsonSafe(AI_FILE) || {};
    const check = Core.checkAiConfig(p.config || saved);
    if (!check.ok) return { ok: false, needsConfig: true, errors: check.errors };
    const messages = Array.isArray(p.messages) ? p.messages.slice(-6) : [];
    if (!messages.length) return { ok: false, error: '没有要问的内容' };
    // 每次请求都从磁盘读配置，设置页改完立刻生效，不用重启
    const r = await aiPost(check.config, Core.aiRequestBody(check.config, messages), check.config.timeoutMs);
    if (r.ok) {
      const rec = recordAiUsage(check.config, r.usage);
      r.cost = rec.ok ? rec.cost : null;
      r.tokens = rec.ok ? rec.tokens : null;
    }
    return Object.assign({ model: check.config.model }, r);
  });

  // 流式版本：边算边推 delta，渲染层能看着字一个个出来
  ipcMain.handle('ai:stream', async (e, payload) => {
    const p = payload || {};
    const saved = readJsonSafe(AI_FILE) || {};
    const check = Core.checkAiConfig(p.config || saved);
    if (!check.ok) return { ok: false, needsConfig: true, errors: check.errors };
    const messages = Array.isArray(p.messages) ? p.messages.slice(-6) : [];
    if (!messages.length) return { ok: false, error: '没有要问的内容' };
    const body = Core.aiRequestBody(check.config, messages, { stream: true });
    const r = await aiStreamPost(check.config, body, {
      sender: e.sender, id: String(p.id || ''), timeoutMs: check.config.timeoutMs
    });
    if (r.ok) {
      const rec = recordAiUsage(check.config, r.usage);
      r.cost = rec.ok ? rec.cost : null;
      r.tokens = rec.ok ? rec.tokens : null;
    }
    return Object.assign({ model: check.config.model }, r);
  });

  ipcMain.handle('ai:usage:get', () => aiUsageReport());

  ipcMain.handle('ai:usage:reset', () => {
    try {
      if (fs.existsSync(USAGE_FILE)) fs.unlinkSync(USAGE_FILE);
      return { ok: true };
    } catch (e) { return { ok: false, error: e.message }; }
  });

  ipcMain.handle('shell:open', async (e, url) => {
    if (!/^https?:\/\//i.test(String(url || ''))) return { ok: false };
    await shell.openExternal(String(url));
    return { ok: true };
  });

  ipcMain.handle('template:save', async (e, kind) => {
    const map = {
      csv: { name: '题库模板.csv', ext: 'csv' },
      json: { name: '题库模板.json', ext: 'json' },
      pack: { name: '题库包模板.json', ext: 'json' },
      markdown: { name: '题库模板.md', ext: 'md' }
    };
    const m = map[kind] || map.csv;
    const r = await dialog.showSaveDialog(win, {
      title: '保存题库模板',
      defaultPath: m.name,
      filters: [{ name: m.ext.toUpperCase(), extensions: [m.ext] }]
    });
    if (r.canceled || !r.filePath) return { ok: false };
    fs.writeFileSync(r.filePath, '\uFEFF' + templateText(kind), 'utf8');
    return { ok: true, path: r.filePath };
  });
}

function templateText(kind) {
  if (kind === 'pack') {
    const pack = {
      manifest: {
        id: 'my-pack', name: '我的题库', version: '1', subject: '数据结构',
        author: '我', description: '一句话说明这份题库是什么', tags: ['自建']
      },
      groups: [{ id: 'g1', material: '两道题共用的一段材料（可选）' }],
      items: [
        {
          subject: '数据结构', chapter: '线性表', type: 'single',
          stem: '在长度为 n 的顺序表中，删除第 i 个元素需要移动的元素个数是（　）。',
          options: ['n-i', 'n-i+1', 'n-i-1', 'i'], answer: 'A',
          explanation: '删除后第 i+1～n 个元素前移一位，共 n-i 个。', difficulty: 1, score: 2, tags: ['顺序表']
        },
        {
          groupId: 'g1', subject: '操作系统', chapter: '内存管理', type: 'multiple',
          stem: '关于分页存储管理，下列说法正确的是（　）。',
          options: ['页内地址位数由页大小决定', '页表项数由逻辑地址空间和页大小决定', '页表一定常驻内存'],
          answer: 'AB', explanation: '页表可以部分在内存外（多级页表/虚拟内存）。', difficulty: 2, score: 2
        }
      ]
    };
    return JSON.stringify(pack, null, 2);
  }
  if (kind === 'markdown') {
    return [
      '# 我的题库（Markdown）',
      '',
      '## 1. 【单选】在长度为 n 的顺序表中，删除第 i 个元素需要移动的元素个数是（　）',
      '@科目：数据结构',
      '@章节：线性表',
      'A. n-i',
      'B. n-i+1',
      'C. n-i-1',
      'D. i',
      '答案：A',
      '解析：删除后第 i+1～n 个元素前移一位，共 n-i 个。',
      '',
      '## 2. 【多选】关于分页存储管理，下列说法正确的是（　）',
      '@科目：操作系统',
      '@章节：内存管理',
      'A. 页内地址位数由页大小决定',
      'B. 页表项数由逻辑地址空间和页大小决定',
      'C. 页表一定常驻内存',
      '答案：AB',
      '解析：页表可以部分在外存，多级页表按需调入。',
      '',
      '## 3. 【综合】简述进程与线程的区别（至少三点）',
      '@科目：操作系统',
      '@章节：进程与线程',
      '参考答案：①资源分配单位与调度单位不同；②地址空间共享关系不同；③切换开销不同。',
      '解析：评分看是否提到资源、地址空间、切换代价三点。'
    ].join('\n');
  }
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

/* ---------------- AI 小助手（BYOK，Key 只存本机 ai.json） ---------------- */

function readAiConfig() {
  const raw = readJsonSafe(AI_FILE) || {};
  const cfg = Core.normalizeAiConfig(raw);
  return { ok: true, config: cfg, hasKey: !!String(raw.key || '').trim(), file: AI_FILE };
}

function saveAiConfig(incoming) {
  const old = readJsonSafe(AI_FILE) || {};
  const check = Core.checkAiConfig(incoming || {});
  const cfg = check.config;
  // 用户留空表示"不修改已保存的 Key"，避免每次保存都要重填
  if (!cfg.key && old.key && String(old.baseUrl || '') === cfg.baseUrl) cfg.key = old.key;
  const recheck = Core.checkAiConfig(cfg);
  if (!recheck.ok) return { ok: false, errors: recheck.errors, warnings: recheck.warnings };
  cfg.updatedAt = new Date().toISOString();
  try {
    fs.writeFileSync(AI_FILE, JSON.stringify(cfg, null, 2), 'utf8');
    return { ok: true, config: cfg, warnings: recheck.warnings };
  } catch (e) {
    return { ok: false, errors: ['写入配置失败：' + e.message] };
  }
}

/* ---- AI 用量账本：按天累计调用次数 / token / 估算花费，只存数字不存对话 ---- */

function readUsage() {
  const raw = readJsonSafe(USAGE_FILE) || {};
  return {
    version: 1,
    days: (raw.days && typeof raw.days === 'object') ? raw.days : {},
    total: raw.total || null,
    byModel: (raw.byModel && typeof raw.byModel === 'object') ? raw.byModel : {}
  };
}

function emptyBucket() {
  return { calls: 0, prompt: 0, completion: 0, cacheHit: 0, total: 0, cost: 0, unknownCost: 0 };
}

function addToBucket(bucket, rec) {
  const b = bucket || emptyBucket();
  b.calls += 1;
  b.prompt += rec.tokens.prompt || 0;
  b.completion += rec.tokens.completion || 0;
  b.cacheHit += rec.tokens.cacheHit || 0;
  b.total += rec.tokens.total || 0;
  if (rec.cost == null) b.unknownCost += 1;
  else b.cost = Math.round((b.cost + rec.cost) * 1e6) / 1e6;
  return b;
}

/** 记录一次成功调用。usage 为空（某些网关不返）时只记次数 */
function recordAiUsage(cfg, usage) {
  try {
    const ledger = readUsage();
    const cost = Core.aiCost(cfg, usage || {});
    const rec = { tokens: cost.tokens, cost: cost.cost, provider: cfg.provider, model: cfg.model };
    const day = new Date().toISOString().slice(0, 10);
    ledger.days[day] = addToBucket(ledger.days[day], rec);
    ledger.total = addToBucket(ledger.total, rec);
    const key = cfg.provider + '/' + cfg.model;
    ledger.byModel[key] = addToBucket(ledger.byModel[key], rec);
    // 只留最近 120 天，避免文件无限长
    const keep = Object.keys(ledger.days).sort().slice(-120);
    const days = {};
    keep.forEach(k => { days[k] = ledger.days[k]; });
    ledger.days = days;
    fs.writeFileSync(USAGE_FILE, JSON.stringify(ledger, null, 2), 'utf8');
    return { ok: true, cost: cost.cost, tokens: cost.tokens };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

function aiUsageReport() {
  const ledger = readUsage();
  const today = new Date().toISOString().slice(0, 10);
  const saved = readJsonSafe(AI_FILE) || {};
  const cfg = Core.normalizeAiConfig(saved);
  return {
    ok: true,
    today: today,
    day: ledger.days[today] || emptyBucket(),
    total: ledger.total || emptyBucket(),
    byModel: ledger.byModel,
    recent: Object.keys(ledger.days).sort().slice(-14).map(d => Object.assign({ date: d }, ledger.days[d])),
    price: Core.aiPrice(cfg),
    file: USAGE_FILE
  };
}

function aiErrorMessage(status, detail) {  const d = String(detail || '').slice(0, 200);
  if (status === 401 || status === 403) return 'Key 不对或没有该模型的权限（HTTP ' + status + '）' + (d ? '：' + d : '');
  if (status === 402) return '账户余额不足（HTTP 402），去供应商后台充值，或换个免费模型';
  if (status === 400) return '请求被拒（HTTP 400），多半是模型名写错或这题太长' + (d ? '：' + d : '');
  if (status === 404) return 'Base URL 或模型名不对（HTTP 404）' + (d ? '：' + d : '');
  if (status === 429) return '免费额度用完了或请求太频繁（HTTP 429），等一会儿或换个供应商';
  if (status >= 500) return '模型服务端出错（HTTP ' + status + '），稍后重试';
  return '请求失败（HTTP ' + status + '）' + (d ? '：' + d : '');
}

/** 把错误响应体转成人话 */
function aiErrorFromText(status, raw) {
  const body = String(raw || '');
  let json = null;
  try { json = JSON.parse(body); } catch (e) { /* 有些网关直接返纯文本 */ }
  const detail = (json && ((json.error && (json.error.message || json.error.code)) || json.message)) || body;
  return { ok: false, status: status, error: aiErrorMessage(status, detail) };
}

async function aiErrorFromResponse(res) {
  let raw = '';
  try { raw = await res.text(); } catch (e) { raw = ''; }
  return aiErrorFromText(res.status, raw);
}

async function aiPost(cfg, body, timeoutMs) {
  const ms = timeoutMs || 60000;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  const headers = { 'content-type': 'application/json' };
  if (cfg.key) headers.authorization = 'Bearer ' + cfg.key;
  try {
    const res = await fetch(cfg.baseUrl + '/chat/completions', {
      method: 'POST', headers: headers, body: JSON.stringify(body), signal: ctrl.signal
    });
    const raw = await res.text();
    if (!res.ok) return aiErrorFromText(res.status, raw);
    let json = null;
    try { json = JSON.parse(raw); } catch (e) { /* 有些网关返回纯文本错误 */ }
    const content = Core.parseAiResponse(json);
    if (!content) return { ok: false, status: res.status, error: '模型没有返回内容：' + String(raw).slice(0, 160) };
    return { ok: true, text: Core.cleanAiText(content), usage: (json && json.usage) || null };
  } catch (e) {
    if (e && (e.name === 'AbortError' || e.name === 'TimeoutError')) {
      return { ok: false, error: '等了 ' + Math.round(ms / 1000) + ' 秒没有响应，可能是网络卡住或模型排队，换个模型或稍后再试' };
    }
    return { ok: false, error: '连不上 ' + cfg.baseUrl + '：' + (e && e.message ? e.message : '未知网络错误') };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 流式请求：SSE 边收边把增量塞给渲染层（sender.send('ai:stream', …)），最后返回整段。
 * 和 aiPost 共用错误话术；一旦收到内容就先把内容显示出来，卡住也只影响尾巴。
 */
async function aiStreamPost(cfg, body, opts) {
  const o = opts || {};
  const ms = o.timeoutMs || 60000;
  const sender = o.sender || null;
  const reqId = o.id || '';
  const push = (payload) => {
    try { if (sender && !sender.isDestroyed()) sender.send('ai:stream', Object.assign({ id: reqId }, payload)); } catch (e) { /* 窗口关了就算了 */ }
  };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  const headers = { 'content-type': 'application/json', accept: 'text/event-stream' };
  if (cfg.key) headers.authorization = 'Bearer ' + cfg.key;
  let text = '';
  try {
    const res = await fetch(cfg.baseUrl + '/chat/completions', {
      method: 'POST', headers: headers, body: JSON.stringify(body), signal: ctrl.signal
    });
    const ctype = String(res.headers.get('content-type') || '');
    if (!res.ok) {
      const err = await aiErrorFromResponse(res);
      push({ type: 'error', error: err.error });
      return err;
    }
    // 有些中转网关不理 stream=true，直接回整段 JSON
    if (ctype.indexOf('text/event-stream') < 0) {
      const raw = await res.text();
      let json = null;
      try { json = JSON.parse(raw); } catch (e) { }
      const content = Core.parseAiResponse(json);
      if (!content) {
        const err = { ok: false, error: '模型没有返回内容：' + String(raw).slice(0, 160) };
        push({ type: 'error', error: err.error });
        return err;
      }
      text = Core.cleanAiText(content);
      push({ type: 'delta', text: text });
      push({ type: 'done', text: text, usage: (json && json.usage) || null });
      return { ok: true, text: text, usage: (json && json.usage) || null };
    }

    const reader = res.body.getReader();
    const dec = new TextDecoder('utf-8');
    let buf = '', usage = null, reasoningSent = false;
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      buf += dec.decode(chunk.value, { stream: true });
      let idx;
      while ((idx = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, idx).trim();
        buf = buf.slice(idx + 1);
        if (!line || line.indexOf('data:') !== 0) continue;
        const data = line.slice(5).trim();
        if (!data || data === '[DONE]') continue;
        let json = null;
        try { json = JSON.parse(data); } catch (e) { continue; }
        if (json.usage) usage = json.usage;
        if (json.error) {
          const err = { ok: false, error: aiErrorMessage(500, json.error.message || json.error) };
          push({ type: 'error', error: err.error });
          return err;
        }
        const d = Core.parseAiDelta(json);
        if (d.text) {
          text += d.text;
          push({ type: 'delta', text: d.text });
        } else if (d.reasoning && !text && !reasoningSent) {
          reasoningSent = true;
          push({ type: 'thinking' });
        }
      }
    }
    const clean = Core.cleanAiText(text);
    if (!clean) {
      const err = { ok: false, error: '模型这次没有返回内容，换个问法或换个模型试试' };
      push({ type: 'error', error: err.error });
      return err;
    }
    push({ type: 'done', text: clean, usage: usage });
    return { ok: true, text: clean, usage: usage };
  } catch (e) {
    const aborted = e && (e.name === 'AbortError' || e.name === 'TimeoutError');
    // 已经吐了一部分内容：当作成功，别把半截答案丢了
    if (text && Core.cleanAiText(text)) {
      const clean = Core.cleanAiText(text);
      push({ type: 'done', text: clean, truncated: true });
      return { ok: true, text: clean, truncated: true };
    }
    const err = {
      ok: false,
      error: aborted
        ? '等了 ' + Math.round(ms / 1000) + ' 秒没有响应，可能是网络卡住或模型排队，换个模型或稍后再试'
        : '连不上 ' + cfg.baseUrl + '：' + (e && e.message ? e.message : '未知网络错误')
    };
    push({ type: 'error', error: err.error });
    return err;
  } finally {
    clearTimeout(timer);
  }
}



/* ---------------- 自定义协议：quizimg://bank/… ---------------- */

function mimeOf(file) {
  const ext = path.extname(file).toLowerCase();
  const map = {
    '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
    '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml',
    '.bmp': 'image/bmp'
  };
  return map[ext] || 'application/octet-stream';
}

function registerProtocol() {
  protocol.handle('quizimg', (request) => {
    try {
      const u = new URL(request.url);
      const rel = decodeURIComponent(u.pathname || '/').replace(/^\/+/, '');
      const full = path.normalize(path.join(BANK_DIR, rel));
      if (!full.startsWith(path.normalize(BANK_DIR))) {
        return new Response('forbidden', { status: 403 });
      }
      if (!fs.existsSync(full)) return new Response('not found', { status: 404 });
      const data = fs.readFileSync(full);
      return new Response(data, { headers: { 'content-type': mimeOf(full) } });
    } catch (e) {
      return new Response('error', { status: 500 });
    }
  });
}

/* ---------------- 窗口 ---------------- */

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 1040,
    minHeight: 700,
    backgroundColor: '#f5f7fb',
    title: '小刷',
    icon: path.join(__dirname, 'build', 'icon.ico'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false
    }
  });
  win.loadFile(path.join(__dirname, 'src', 'index.html'));
  // Chromium 会按 origin 记住窗口缩放（调试脚本缩过就会一直很小），每次启动强制回 100%
  const resetZoom = () => {
    try {
      win.webContents.setZoomLevel(0);
      win.webContents.setZoomFactor(1);
    } catch (e) { /* 窗口可能已经关了 */ }
  };
  win.webContents.on('did-finish-load', resetZoom);
  win.webContents.on('dom-ready', resetZoom);
  resetZoom();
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
    registerProtocol();
    loadStateEngine();
    registerIpc();
    Menu.setApplicationMenu(null);
    createWindow();
    app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
  });
  app.on('before-quit', () => { try { writeSnapshot(); } catch (e) { /* 忽略 */ } });
  app.on('window-all-closed', () => {
    try { writeSnapshot(); } catch (e) { /* 忽略 */ }
    if (process.platform !== 'darwin') app.quit();
  });
}
