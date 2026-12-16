/* tools/fill-explain.js —— 用 DeepSeek 把「只有考点、没有解析」的题目补上真解析
 *
 * 用法（在项目根跑，普通 node 即可，不需要 electron）：
 *   node tools/fill-explain.js --dry              只看有多少题要补、要花多少钱
 *   node tools/fill-explain.js --limit 3          先试 3 题，看质量
 *   node tools/fill-explain.js                    全量补（写回题库，先自动备份）
 *   node tools/fill-explain.js --only T2009-01,T2009-02
 *   node tools/fill-explain.js --force            连已有解析的也重写（慎用）
 *
 * 写回规则：保留原来那句「考点：…」，在下面接 AI 解析；
 * 同时写 explanationSource='ai' / explanationAt，界面上会标「AI 解析 · 仅供参考」。
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const BANK_DIR = path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), '408-Quiz', 'bank');
const AI_FILE = path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), '408-Quiz', 'ai.json');

const argv = process.argv.slice(2);
const flag = (name, def) => {
  const i = argv.indexOf('--' + name);
  if (i < 0) return def;
  const v = argv[i + 1];
  return (v && v.indexOf('--') !== 0) ? v : true;
};
const DRY = !!flag('dry', false);
const FORCE = !!flag('force', false);
const LIMIT = Number(flag('limit', 0)) || 0;
const ONLY = String(flag('only', '') || '').split(',').map(s => s.trim()).filter(Boolean);
const CONCURRENCY = Number(flag('concurrency', 5)) || 5;
const SCAN = !!flag('scan', false);   // 只扫描可疑解析（undefined / 信息不全），不调 API
const ONLY_BAD = !!flag('only-bad', false); // 只重写“含 undefined / 信息不全”的解析
const BAD_RE = /undefined|信息不全/;

const cfg = JSON.parse(fs.readFileSync(AI_FILE, 'utf8'));
const BASE = String(cfg.baseUrl || 'https://api.deepseek.com/v1').replace(/\/+$/, '');
const MODEL = cfg.model || 'deepseek-chat';
const KEY = cfg.key;
if (!KEY) { console.error('ai.json 里没有 Key'); process.exit(1); }

console.log('题库目录：' + BANK_DIR);
console.log('模型：' + MODEL + ' @ ' + BASE);

/* ---------------- 读题库 ---------------- */

const files = fs.readdirSync(BANK_DIR).filter(f => f.toLowerCase().endsWith('.json'));
const banks = files.map(f => {
  const full = path.join(BANK_DIR, f);
  return { file: f, full: full, json: JSON.parse(fs.readFileSync(full, 'utf8')) };
});

const TYPE_LABEL = {
  single: '单项选择题', multiple: '多项选择题', essay: '综合应用题',
  judge: '判断题', blank: '填空题', calc: '计算题', short: '简答题', card: '记忆卡'
};

/** 解析太薄：空、少于 40 字、或者只有「考点：…」 */
function isThin(q) {
  const ex = String(q.explanation || '').trim();
  if (!ex) return true;
  const stripped = ex.replace(/^\s*(考点|【考点】)\s*[:：]?[^\n]*\n?/g, '').trim();
  if (!stripped) return true;
  return stripped.length < 40;
}

const targets = [];
for (const b of banks) {
  (b.json.questions || []).forEach((q, idx) => {
    const key = b.file + '#' + idx;
    if (ONLY.length && ONLY.indexOf(key) < 0 && ONLY.indexOf(String(q.id || '')) < 0) return;
    if (ONLY_BAD && !BAD_RE.test(String(q.explanation || ''))) return;
    if (!ONLY.length && !ONLY_BAD && !FORCE && !isThin(q)) return;
    targets.push({ bank: b, idx: idx, q: q, key: key });
  });
}

/* ---------------- 扫描可疑解析 ---------------- */
if (SCAN) {
  const bad = /undefined|信息不全|无法判断|没有给出|缺失/;
  let n = 0;
  for (const b of banks) {
    (b.json.questions || []).forEach((q, idx) => {
      const ex = String(q.explanation || '');
      if (!bad.test(ex)) return;
      n++;
      console.log(b.file + '#' + idx + '  ' + ex.replace(/\s+/g, ' ').slice(0, 70));
    });
  }
  console.log('可疑解析共 ' + n + ' 题');
  process.exit(0);
}
const todo = LIMIT ? targets.slice(0, LIMIT) : targets;
console.log('要补解析：' + todo.length + ' 题（题库共 ' + banks.reduce((n, b) => n + (b.json.questions || []).length, 0) + ' 题）');

/* ---------------- 提问 ---------------- */

function buildPrompt(q) {
  // 选项兼容两种写法：字符串 "A. 栈" 或对象 { key, text }
  const optText = (o, i) => {
    if (o == null) return '';
    if (typeof o === 'string') return o.replace(/\s+/g, ' ').trim();
    const k = o.key || String.fromCharCode(65 + i);
    const t = o.text != null ? o.text : (o.value != null ? o.value : (o.label != null ? o.label : ''));
    return k + '. ' + String(t).replace(/\s+/g, ' ').trim();
  };
  const opts = (q.options || []).map(optText).filter(Boolean).join('\n');
  const ans = Array.isArray(q.answer) ? q.answer.join('') : String(q.answer || '').trim();
  // 题图在题库里是 ![](路径) 标记，模型看不到图，替换成提示避免它抱怨
  const stem = String(q.stem || '').replace(/!\[[^\]]*\]\([^)]*\)/g, '（此处有题图）').replace(/\s+/g, ' ').trim();
  const lines = [
    '你在为一本考研 408 真题解析书写单题解析，读者是要考 408 的学生。',
    '题目信息：',
    '科目：' + (q.subject || '') + '｜章节：' + (q.chapter || '') + '｜题型：' + (TYPE_LABEL[q.type] || q.type || ''),
    '题干：' + stem,
    opts ? '选项：\n' + opts : '选项：题库未存选项文本（不必提这一点）',
    ans ? '标准答案：' + ans : (q.answerText ? '参考答案：' + String(q.answerText).slice(0, 400) : ''),
    q.point ? '考点：' + q.point : '',
    '',
    '请写这段解析，要求：',
    '1. 直接开始写解析，不要复述题干，不要写“考点：”“解析：”这种标签，不要开场客套。',
    '2. 先说为什么这个答案对：把判定依据和关键一步说透（有计算就写算式和中间值，有过程就写触发条件和顺序）。',
    '3. 再逐条说错误选项错在哪：是哪个概念被偷换、哪一步算错、哪个前提不成立。选项多时可合并同类项，但不能只说“不符合”。',
    '4. 120–260 字，中文，可用 2–3 个短段落或短列表；公式用 $...$ 包住，分数写 \\frac{a}{b}。',
    '5. 绝对不要写“undefined”“选项文本均为 undefined”“信息不全”这类话。若题干带“（此处有题图）”，就按选项与标准答案讲清这类题的判定方法和常见坑，不要编造图中具体数字。',
    '6. 只有当题干和选项都完全没有信息时，才用一句话说明本题依赖原题图/材料，然后用两三句讲这类题的通用解法。'
  ];
  return lines.filter(Boolean).join('\n');
}

async function ask(q) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 70000);
  try {
    const res = await fetch(BASE + '/chat/completions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + KEY },
      body: JSON.stringify({
        model: MODEL,
        messages: [
          { role: 'system', content: '你是考研 408 解析作者，写得准、写得短，不编造数据。' },
          { role: 'user', content: buildPrompt(q) }
        ],
        temperature: 0.2
      }),
      signal: ctrl.signal
    });
    const raw = await res.text();
    if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + raw.slice(0, 120));
    const json = JSON.parse(raw);
    let text = (json.choices && json.choices[0] && json.choices[0].message && json.choices[0].message.content) || '';
    text = String(text).trim().replace(/^```(?:markdown|md)?\s*/i, '').replace(/```\s*$/, '').trim();
    return { text: text, usage: json.usage || null };
  } finally {
    clearTimeout(timer);
  }
}

/* ---------------- 写回 ---------------- */

function withTimeout(p, ms, onTimeout) {
  return Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
}

(async () => {
  if (!todo.length) { console.log('没有需要补的题'); return; }
  if (DRY) {
    // 粗估：每题输入 ~450 tokens、输出 ~350 tokens，DeepSeek 未命中 2 元 / 输出 3 元每百万
    const cost = todo.length * (450 * 2 + 350 * 3) / 1e6;
    console.log('预估花费 ≈ ¥' + cost.toFixed(3) + '（按 deepseek-chat 官网价粗估）');
    return;
  }

  const result = new Map();   // file#idx -> {text, usage}
  let done = 0, failed = [];
  const queue = todo.slice();
  const workers = new Array(Math.min(CONCURRENCY, queue.length)).fill(0).map(async () => {
    while (queue.length) {
      const item = queue.shift();
      const q = item.q;
      let ok = false;
      for (let attempt = 0; attempt < 2 && !ok; attempt++) {
        try {
          const r = await withTimeout(ask(q), 80000);
          if (!r.text || r.text.trim().length < 60) throw new Error('太短或空');
          result.set(item.key, r);
          ok = true;
        } catch (e) {
          if (attempt === 1) failed.push({ id: item.key, err: e.message });
          else await new Promise(r => setTimeout(r, 1200));
        }
      }
      done++;
      if (done % 20 === 0 || done === todo.length) console.log('  进度 ' + done + '/' + todo.length + '（失败 ' + failed.length + '）');
    }
  });
  await Promise.all(workers);

  // 合并写回
  let changed = 0;
  for (const b of banks) {
    let dirty = false;
    (b.json.questions || []).forEach((q, idx) => {
      const r = result.get(b.file + '#' + idx);
      if (!r) return;
      const old = String(q.explanation || '').trim();
      const keepHead = /^\s*(考点|【考点】)/.test(old) ? old.split('\n')[0].trim() : '';
      q.explanation = (keepHead ? keepHead + '\n\n' : '') + r.text.trim();
      q.explanationSource = 'ai';
      q.explanationModel = MODEL;
      q.explanationAt = new Date().toISOString();
      changed++;
      dirty = true;
    });
    if (dirty) {
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const backupDir = path.join(BANK_DIR, '.backup-explain-' + stamp);
      fs.mkdirSync(backupDir, { recursive: true });
      fs.copyFileSync(b.full, path.join(backupDir, b.file));
      fs.writeFileSync(b.full, JSON.stringify(b.json, null, 2), 'utf8');
    }
  }
  console.log('已写回 ' + changed + ' 题；失败 ' + failed.length + ' 题' + (failed.length ? '：' + failed.map(f => f.id + '(' + f.err + ')').join(', ') : ''));
  console.log('备份在 ' + BANK_DIR + '\\.backup-explain-*');
  if (changed) console.log('提醒：回设置页点一下「刷新」，或重开程序，界面才会读到新解析。');
})();
