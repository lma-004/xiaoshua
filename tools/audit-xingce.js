/* tools/audit-xingce.js —— 质检行测题库：逐题复核「答案与解析是否一致、计算是否正确、有没有自相矛盾」
 *
 * 用法：
 *   node tools/audit-xingce.js --dry        只统计要审多少题、成本心里有数
 *   node tools/audit-xingce.js              审全部计算类（数量关系 / 资料分析）
 *   node tools/audit-xingce.js --subject 判断推理   额外审某科
 *   node tools/audit-xingce.js --apply      把判为不合格的题从题库里删掉（默认只报告）
 *
 * 结果：tools/shots/audit-xingce.log（逐题理由）
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const ROOT = path.join(__dirname, '..');
const DIR = path.join(ROOT, 'bank', 'packs', '行测题库');
const STATE_FILE = path.join(__dirname, '.gen-xingce-state.json');
const LOG = path.join(__dirname, 'shots', 'audit-xingce.log');
const AI_FILE = path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), '408-Quiz', 'ai.json');

const argv = process.argv.slice(2);
const flag = (name, def) => {
  const i = argv.indexOf('--' + name);
  if (i < 0) return def;
  const v = argv[i + 1];
  return (v && v.indexOf('--') !== 0) ? v : true;
};
const DRY = !!flag('dry', false);
const APPLY = !!flag('apply', false);
const SUBJECT = String(flag('subject', '') || '').trim();
const BATCH = Number(flag('batch', 5)) || 5;

const cfg = JSON.parse(fs.readFileSync(AI_FILE, 'utf8'));
const BASE = String(cfg.baseUrl || 'https://api.deepseek.com/v1').replace(/\/+$/, '');
const MODEL = cfg.model || 'deepseek-chat';
const KEY = cfg.key;

const BAD_PAT = /设计有误|题目有误|题干有误|原题有误|选项无|无正确选项|无解|没有正确选项|此题为错题/;

function load() {
  return JSON.parse(fs.readFileSync(path.join(DIR, 'items.json'), 'utf8'));
}

function pick(questions) {
  const targets = questions.filter(q => {
    if (SUBJECT) return q.subject === SUBJECT;
    return q.subject === '数量关系' || q.subject === '资料分析';
  });
  return targets;
}

function promptFor(list) {
  const body = list.map((q, i) => {
    return [
      '第' + (i + 1) + '题｜' + q.subject + '｜' + q.chapter,
      '题干：' + String(q.stem).replace(/\s+/g, ' ').slice(0, 700),
      (q.options || []).map(o => o.key + '. ' + o.text).join('　'),
      '标注答案：' + (q.answer || []).join(''),
      '解析：' + String(q.explanation).replace(/\s+/g, ' ').slice(0, 500)
    ].join('\n');
  }).join('\n\n');
  return [
    '你是公考行测的审题老师。下面几道题要逐题验收，判断标准只有四条：',
    '1. 题干信息是否自足（不需要图、不需要外部材料，数据齐全）；',
    '2. 标注答案是否与题干条件和解析结论一致（解析里算出 5 天却标 B 就是不一致）；',
    '3. 数量关系 / 资料分析的计算是否正确，选项里是否真的有该答案；',
    '4. 是否存在"题目设计有误""选项无正确答案"这类自相矛盾的说法。',
    '',
    '严格要求：只要有一条不满足就判 ok=false，并给一句 why（不超过 25 字）。不要因为"题目有点难"就判不合格。',
    '',
    body,
    '',
    '只输出 JSON 数组，例如 [{"i":1,"ok":true,"why":""},{"i":2,"ok":false,"why":"解析得5天但标答为B"}]，不要任何多余文字。'
  ].join('\n');
}

async function ask(text) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 120000);
  try {
    const res = await fetch(BASE + '/chat/completions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + KEY },
      body: JSON.stringify({
        model: MODEL,
        messages: [
          { role: 'system', content: '你是严谨的审题人，只输出 JSON。' },
          { role: 'user', content: text }
        ],
        temperature: 0.1,
        max_tokens: 1500
      }),
      signal: ctrl.signal
    });
    const raw = await res.text();
    if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + raw.slice(0, 120));
    const j = JSON.parse(raw);
    return (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || '';
  } finally { clearTimeout(timer); }
}

function parseJson(text) {
  let s = String(text || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
  const a = s.indexOf('[');
  const b = s.lastIndexOf(']');
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(s.slice(a, b + 1)); } catch (e) { return null; }
}

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function main() {
  const qs = load();
  const targets = pick(qs);
  console.log('待审 ' + targets.length + ' 题，共 ' + Math.ceil(targets.length / BATCH) + ' 批');
  if (DRY) return;

  const bad = [];
  // 先跑纯文本规则，省几毛钱
  targets.forEach(q => {
    if (BAD_PAT.test(String(q.explanation || ''))) bad.push({ q: q, why: '解析里自述题目有误' });
  });
  const flagged = new Set(bad.map(b => b.q.id));
  const rest = targets.filter(q => !flagged.has(q.id));

  for (let i = 0; i < rest.length; i += BATCH) {
    const chunk = rest.slice(i, i + BATCH);
    let done = false;
    for (let attempt = 0; attempt < 2 && !done; attempt++) {
      try {
        const text = await ask(promptFor(chunk));
        const arr = parseJson(text);
        if (!arr || !arr.length) throw new Error('输出不是数组');
        arr.forEach(r => {
          const q = chunk[Number(r.i) - 1];
          if (!q || r.ok) return;
          bad.push({ q: q, why: String(r.why || '审题不通过').slice(0, 40) });
        });
        done = true;
      } catch (e) {
        if (attempt === 1) console.log('[skip] 批 ' + (i / BATCH + 1) + '：' + e.message);
        else await sleep(1200);
      }
    }
    process.stdout.write('.');
  }
  console.log('');

  fs.mkdirSync(path.dirname(LOG), { recursive: true });
  fs.writeFileSync(LOG, bad.map(b => b.q.subject + '｜' + b.q.chapter + '｜' + b.why + '\n  ' + String(b.q.stem).replace(/\s+/g, ' ').slice(0, 120)).join('\n'), 'utf8');
  console.log('不合格 ' + bad.length + ' 题，详见 ' + LOG);

  if (!APPLY) { console.log('（只报告，没有改动题库；加 --apply 才会删除）'); return; }
  const badIds = new Set(bad.map(b => b.q.id));
  const kept = qs.filter(q => !badIds.has(q.id));
  fs.writeFileSync(path.join(DIR, 'items.json'), JSON.stringify(kept, null, 1), 'utf8');
  // 同步进度文件，避免下次重新生成时又把删掉的题算进去
  try {
    const st = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
    st.items = kept;
    fs.writeFileSync(STATE_FILE, JSON.stringify(st, null, 1), 'utf8');
  } catch (e) { }
  console.log('已删除 ' + (qs.length - kept.length) + ' 题，题库剩 ' + kept.length + ' 题');
}

main().catch(e => { console.error('fatal: ' + (e && e.stack || e)); process.exit(1); });
