/* tools/gen-xingce.js —— 用 DeepSeek 批量生成行测题库（批次 10 内容）
 *
 * 用法（项目根，普通 node 即可）：
 *   node tools/gen-xingce.js --dry                 只列任务，不调 API
 *   node tools/gen-xingce.js --only 判断 --tasks 2 --per 6   先试两批看质量
 *   node tools/gen-xingce.js                       全量跑（断点续跑，已完成的批次会跳过）
 *   node tools/gen-xingce.js --reset               清空进度重新跑
 *
 * 产出：bank/packs/行测题库/{manifest.json, items.json, groups.json}
 * 进度：tools/.gen-xingce-state.json（删掉即重跑；已入库的题按 stem 去重，不会重复）
 *
 * 声明：全部为仿照公考行测命题风格原创的 AI 题目，不是真题；解析同样由 AI 生成，仅供参考。
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');

const ROOT = path.join(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'bank', 'packs', '行测题库');
const STATE_FILE = path.join(__dirname, '.gen-xingce-state.json');
const AI_FILE = path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), '408-Quiz', 'ai.json');

const argv = process.argv.slice(2);
const flag = (name, def) => {
  const i = argv.indexOf('--' + name);
  if (i < 0) return def;
  const v = argv[i + 1];
  return (v && v.indexOf('--') !== 0) ? v : true;
};
const DRY = !!flag('dry', false);
const RESET = !!flag('reset', false);
const ONLY = String(flag('only', '') || '').trim();
const REDO = String(flag('redo', '') || '').trim();   // 重跑章节名包含该串的批次（即使已完成）
const TASK_LIMIT = Number(flag('tasks', 0)) || 0;
const PER = Number(flag('per', 10)) || 10;
const CONCURRENCY = Number(flag('concurrency', 4)) || 4;
const RETRY = Number(flag('retry', 2)) || 2;

/* ---------------- 配置 ---------------- */

if (RESET) { try { fs.unlinkSync(STATE_FILE); } catch (e) { } }
if (!fs.existsSync(AI_FILE)) { console.error('找不到 ai.json：' + AI_FILE); process.exit(1); }
const cfg = JSON.parse(fs.readFileSync(AI_FILE, 'utf8'));
const BASE = String(cfg.baseUrl || 'https://api.deepseek.com/v1').replace(/\/+$/, '');
const MODEL = cfg.model || 'deepseek-chat';
const KEY = cfg.key;
if (!KEY) { console.error('ai.json 里没有 Key'); process.exit(1); }

fs.mkdirSync(OUT_DIR, { recursive: true });

/* ---------------- 任务表：模块 × 主题 ---------------- */

function plan(subject, chapters, opts) {
  const o = opts || {};
  return chapters.map(c => ({
    subject: subject,
    chapter: c[0] || c,
    hint: c[1] || '',
    count: c[2] || PER,
    material: !!o.material          // 资料分析：一段材料带几道题
  }));
}

/** 单批超过这个题量容易被 max_tokens 截断，自动拆成几批 */
const MAX_PER_TASK = 24;
const TASKS = (function () {
  const raw = [].concat(
  plan('常识判断', [
    ['政治与时政常识', '宪法制度、国家机构、党的基本理论、近两年重要会议与政策提法（不要涉及时效性过强的人事变动）', 24],
    ['法律常识', '民法、刑法、行政法、劳动法里最常考的基础规则与责任划分', 24],
    ['经济常识', '宏观经济指标、财政与货币政策、常见经济学概念', 20],
    ['科技常识', '物理化学生物基础、信息技术、航天与能源、生活中的科学', 24],
    ['人文历史', '中国古代史脉络、文学常识、成语典故、世界史大事件', 24],
    ['地理国情', '中国地形气候河流、行政区划与资源、世界地理常识', 20],
    ['生活常识', '食品营养、安全急救、日常物理化学现象、体育与节气', 16]
  ]),
  plan('言语理解与表达', [
    ['逻辑填空·实词', '近义实词辨析，重点考搭配对象、语义轻重、感情色彩', 30],
    ['逻辑填空·成语', '常见易混成语，重点考使用对象、褒贬、望文生义陷阱', 30],
    ['片段阅读·主旨概括', '一段 150-250 字的议论性或说明性文字，问主旨/主要观点', 30],
    ['片段阅读·意图判断', '一段社会现象或科普文字，问作者意图、意在说明', 24],
    ['片段阅读·细节理解', '一段带具体数据或条件的信息类文字，问符合/不符合文意的一项', 24],
    ['语句表达·语句排序', '给 5-6 个打乱顺序的句子，选出语序最恰当的一项', 20],
    ['语句表达·语句填空', '文段中留一处横线，选出填入后最连贯的一项', 20],
    ['标题填入与下文推断', '给一段文字选最合适的标题，或推断下文最可能讲什么', 16]
  ]),
  plan('数量关系', [
    ['工程问题', '赋值总量或效率，含合作、轮流、中途加入', 16],
    ['行程问题', '相遇追及、流水行船、火车过桥、平均速度', 16],
    ['利润问题', '成本售价折扣利润率、分段计价', 14],
    ['排列组合与概率', '分类分步、捆绑插空、至少至多、古典概型', 18],
    ['几何问题', '平面图形周长面积、立体体积表面积、相似与勾股', 16],
    ['容斥与集合', '两集合三集合容斥、至少满足一个', 12],
    ['浓度与经济混合', '溶液混合、十字交叉法、平均数混合', 12],
    ['数字推理与数列', '等差等比、递推、幂次数列、多级数列', 16],
    ['最值与构造', '抽屉原理、最不利原则、统筹安排', 12],
    ['年龄日期与周期', '年龄差不变、星期推算、周期循环', 12]
  ]),
  plan('判断推理', [
    ['定义判断', '给一个社会科学或自然科学概念的定义，选出最符合/最不符合的一项；定义要严谨，选项要有迷惑性', 60],
    ['类比推理', '两词或三词类比，考种属、组成、功能、条件、语义关系，选项要有二级辨析', 50],
    ['逻辑判断·翻译推理', '含"如果…那么""只有…才""除非…否则"的命题，考逆否与推理链', 30],
    ['逻辑判断·真假推理', '几人各说一句话，已知只有一真/一假，推出结论', 20],
    ['逻辑判断·加强削弱', '给一段论证，问最能加强或最能削弱的一项', 30],
    ['逻辑判断·原因解释', '给一个看似矛盾的现象，选出最能解释的一项', 18],
    ['逻辑判断·日常结论', '给一组前提，问可以推出/不能推出的一项', 22]
  ]),
  plan('资料分析', [
    ['增长率·同比环比', '同比增长率、环比增长率的直接计算与比较', 5],
    ['增长率·隔年与混合', '隔年增长率、两期混合增长率（十字交叉）', 5],
    ['增长量比较', '增长量的计算与大小排序，注意现期大不等于增长量大', 5],
    ['现期比重', '部分占整体的比重、比重之和、多个部分比较', 5],
    ['基期比重与比重变化', '基期比重、比重比上年上升还是下降、变化几个百分点', 5],
    ['倍数与翻番', 'A是B的几倍、A比B多几倍、翻一番', 5],
    ['平均数', '平均单价、人均、亩产、单位面积产量', 5],
    ['平均数增长率', '总量增长率与份数增长率推平均数增长率', 5],
    ['综合·三次产业', '一产二产三产增加值与结构', 5],
    ['综合·进出口与消费', '进出口总额、顺差逆差、社会消费品零售总额', 5]
  ], { material: true })
  );
  // 大批次拆开，避免一次性输出太长被截断
  const out = [];
  raw.forEach(t => {
    const n = Math.ceil(t.count / MAX_PER_TASK);
    if (n <= 1) { out.push(t); return; }
    const base = Math.floor(t.count / n);
    for (let i = 0; i < n; i++) {
      out.push(Object.assign({}, t, {
        count: i === n - 1 ? t.count - base * (n - 1) : base,
        part: i,
        hint: (t.hint ? t.hint + '；' : '') + '本次是第 ' + (i + 1) + '/' + n + ' 批，考点和素材要与其他批次错开'
      }));
    }
  });
  return out;
})();

/* ---------------- 提示词 ---------------- */

function promptFor(task) {
  const head = [
    '你在为一款公考行测刷题软件出原创练习题。风格要贴近国考/联考行测，但不要声称是某年真题，也不要编造"2023 年国考第 X 题"这类出处。',
    '本次任务：科目「' + task.subject + '」，章节「' + task.chapter + '」。',
    task.hint ? '命题要求：' + task.hint + '。' : '',
    '共出 ' + task.count + ' 道' + (task.material ? '（同一段材料下的一组题）' : '') + '，全部为单项选择题（四个选项 A/B/C/D，只有一个正确答案）。',
    ''
  ];
  const body = task.material
    ? [
      '资料分析题格式要求：先给一段材料（可以是一段文字里嵌 3-5 行数据的表格，用竖线分隔列，数字要自洽），然后围绕同一段材料出 ' + task.count + ' 道题；每题只问一个指标，计算量控制在 2-3 步，允许用估算。',
      '材料里的所有数字必须能相互验算（比如增长率、比重、合计要能对上），出完题自己先算一遍，答案与解析里的数字必须一致。',
      '',
      '输出严格 JSON（不要 markdown 代码块、不要多余文字）：',
      '{"material":"材料原文（含表格，用 \\n 换行）","items":[{"stem":"题干","options":{"A":"…","B":"…","C":"…","D":"…"},"answer":"B","explanation":"解析","difficulty":3}]}'
    ]
    : [
      '输出严格 JSON 数组（不要 markdown 代码块、不要多余文字），每个元素：',
      '{"stem":"题干","options":{"A":"…","B":"…","C":"…","D":"…"},"answer":"B","explanation":"解析","difficulty":2}',
      'difficulty 取 1-5。'
    ];
  const tail = [
    '',
    '硬性要求：',
    '1. 题干必须自足：不依赖图片、不引用"上图""如下表"；确实需要数据就在题干里写清楚。',
    '2. 四个选项都要像真的：错误项要对应典型错法（算错一步、偷换概念、范围扩大、因果倒置），不要出现"以上都对""以上都不对"。',
    '3. answer 必须与解析结论一致；数量关系、资料分析要把算式和中间值写进解析，并核对一遍数字。',
    '4. 同一批题目不要重复考点和数字，选项顺序不要总是 A。',
    '5. explanation 写 80-220 字：先说正确项为什么对（关键一步/算式），再点出主要干扰项错在哪。',
    '6. 全部用简体中文。'
  ];
  const numeric = /数量关系|资料分析/.test(task.subject);
  if (numeric) {
    tail.push(
      '7. 先算后出题：先设计好数字、把答案算出一个精确值，再写题干和选项；如果算出来不是整数，就改题干里的数字，直到答案是整数。',
      '8. 四个选项里必须有一个与解析算出的值完全相等；其余三项是对应典型错法的具体数值，不能是随手编的。',
      '9. 严禁出现"约等于""最接近""选项无正确答案""题目设计有误"这类表述，也不许自己在解析里更正题干。',
      '10. 解析最后一句必须是"故选X"，其中 X 与 answer 完全一致。'
    );
    if (task.material) {
      tail.push('11. 每道题问的指标都必须在材料里查得到原数据，不能问材料里没有的数字；材料里的主要数据至少被一道题用到。');
    }
  }
  return head.concat(body, tail).filter(Boolean).join('\n');
}

/* ---------------- API ---------------- */

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function ask(task) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 180000);
  try {
    const res = await fetch(BASE + '/chat/completions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + KEY },
      body: JSON.stringify({
        model: MODEL,
        messages: [
          { role: 'system', content: '你是公考行测命题老师，出题严谨、数字自洽、解析到位。只输出要求的 JSON。' },
          { role: 'user', content: promptFor(task) }
        ],
        temperature: task.material ? 0.6 : 0.85,
        max_tokens: 8000
      }),
      signal: ctrl.signal
    });
    const raw = await res.text();
    if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + raw.slice(0, 160));
    const json = JSON.parse(raw);
    const text = (json.choices && json.choices[0] && json.choices[0].message && json.choices[0].message.content) || '';
    return { text: text, usage: json.usage || null };
  } finally {
    clearTimeout(timer);
  }
}

/** 从模型输出里抠 JSON：去掉 ``` 围栏，取第一个 { 或 [ 到最后一个 } 或 ] */
function extractJson(text) {
  let s = String(text || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
  const a = s.search(/[[{]/);
  if (a < 0) return null;
  const open = s[a];
  const close = open === '{' ? '}' : ']';
  const b = s.lastIndexOf(close);
  if (b <= a) return null;
  try { return JSON.parse(s.slice(a, b + 1)); } catch (e) { return null; }
}

/* ---------------- 校验与入库 ---------------- */

const state = (() => {
  try { return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')); } catch (e) { return { done: {}, groups: [], items: [] }; }
})();
state.done = state.done || {};
state.groups = state.groups || [];
state.items = state.items || [];

function saveState() {
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 1), 'utf8');
}

const seenStem = new Set(state.items.map(q => String(q.stem).replace(/\s+/g, '')));

function normalize(raw, task) {
  const opt = raw.options || {};
  const keys = Object.keys(opt);
  if (keys.length !== 4) return { error: '选项不是 4 个' };
  const options = ['A', 'B', 'C', 'D'].map(k => ({ key: k, text: String(opt[k] == null ? '' : opt[k]).trim() }));
  if (options.some(o => !o.text || o.text.length < 1)) return { error: '有空选项' };
  const texts = options.map(o => o.text.replace(/\s+/g, ''));
  if (new Set(texts).size !== 4) return { error: '选项重复' };
  const ans = String(raw.answer || '').trim().toUpperCase().replace(/[^A-D]/g, '');
  if (ans.length !== 1) return { error: '答案不是单个字母' };
  const stem = String(raw.stem || '').replace(/\r/g, '').trim();
  // 类比推理的题干本身就是「A∶B」这种短词组，门槛要低一些
  const minStem = /类比/.test(task.chapter) ? 3 : 8;
  if (stem.length < minStem) return { error: '题干太短' };
  const explanation = String(raw.explanation || '').replace(/\r/g, '').trim();
  if (explanation.length < 40) return { error: '解析太短' };
  const key = stem.replace(/\s+/g, '');
  if (seenStem.has(key)) return { error: '题干重复' };
  return {
    q: {
      stem: stem,
      options: options,
      answer: [ans],
      explanation: explanation,
      difficulty: Math.min(5, Math.max(1, Number(raw.difficulty) || 3)),
      subject: task.subject,
      chapter: task.chapter,
      type: 'single',
      score: 1
    },
    stemKey: key
  };
}

function hash(s) { return crypto.createHash('sha1').update(String(s)).digest('hex').slice(0, 10); }

function addItems(list, task, material) {
  let added = 0, rejected = [];
  list.forEach((raw, i) => {
    const r = normalize(raw, task);
    if (r.error) { rejected.push('#' + (i + 1) + ' ' + r.error); return; }
    const q = r.q;
    q.id = 'gk-' + task.subject.slice(0, 2) + '-' + hash(q.stem + i);
    if (material) q.groupId = material.id;
    seenStem.add(r.stemKey);
    state.items.push(q);
    added++;
  });
  return { added: added, rejected: rejected };
}

/* ---------------- 主流程 ---------------- */

async function runTask(task, idx) {
  let lastErr = '';
  for (let attempt = 0; attempt <= RETRY; attempt++) {
    try {
      const r = await ask(task);
      const data = extractJson(r.text);
      if (!data) throw new Error('输出不是合法 JSON');
      let list = Array.isArray(data) ? data : (data.items || []);
      if (!list.length) throw new Error('没有题目');
      let material = null;
      if (task.material) {
        const text = String((data && data.material) || '').trim();
        if (!text) throw new Error('资料分析缺材料');
        material = { id: 'mat-' + hash(text + idx), title: task.chapter, material: text };
        state.groups.push(material);
      }
      const res = addItems(list, task, material);
      if (!res.added) throw new Error('全部未通过校验：' + res.rejected.slice(0, 3).join(' / '));
      state.done[task.key] = { at: new Date().toISOString(), added: res.added, rejected: res.rejected };
      saveState();
      return { ok: true, added: res.added, rejected: res.rejected, usage: r.usage };
    } catch (e) {
      lastErr = e.message;
      await sleep(1500 + attempt * 2000);
    }
  }
  state.done[task.key] = { error: lastErr, at: new Date().toISOString() };
  saveState();
  return { ok: false, error: lastErr };
}

async function main() {
  const tasks = TASKS.map((t, i) => Object.assign({}, t, { key: t.subject + '|' + t.chapter + (t.part ? '#' + t.part : ''), idx: i }))
    .filter(t => !ONLY || t.subject.indexOf(ONLY) >= 0 || t.chapter.indexOf(ONLY) >= 0)
    .filter(t => REDO ? (t.chapter.indexOf(REDO) >= 0 || t.subject.indexOf(REDO) >= 0) : (!state.done[t.key] || state.done[t.key].error));
  if (REDO) {
    Object.keys(state.done).forEach(k => { if (k.indexOf(REDO) >= 0) delete state.done[k]; });
  }

  console.log('模型 ' + MODEL + ' @ ' + BASE);
  console.log('待跑任务 ' + tasks.length + ' 个，已有题目 ' + state.items.length + ' 道');
  if (DRY) {
    tasks.forEach(t => console.log('  - ' + t.subject + ' / ' + t.chapter + ' × ' + t.count));
    return;
  }
  const list = TASK_LIMIT ? tasks.slice(0, TASK_LIMIT) : tasks;
  let cursor = 0, okCount = 0, failCount = 0, addedTotal = 0;
  const worker = async () => {
    while (cursor < list.length) {
      const t = list[cursor++];
      const r = await runTask(t, t.idx);
      if (r.ok) {
        okCount++; addedTotal += r.added;
        console.log('[ok] ' + t.subject + ' / ' + t.chapter + ' +' + r.added +
          (r.rejected.length ? '（丢弃 ' + r.rejected.length + '：' + r.rejected.slice(0, 2).join('；') + '）' : '') +
          '  累计 ' + state.items.length + ' 题');
      } else {
        failCount++;
        console.log('[fail] ' + t.subject + ' / ' + t.chapter + '：' + r.error);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, list.length || 1) }, worker));
  writeOutput();
  console.log('完成：成功 ' + okCount + ' 批，失败 ' + failCount + ' 批，新增 ' + addedTotal + ' 题，题库共 ' + state.items.length + ' 题');
}

function writeOutput() {
  const manifest = {
    schemaVersion: 1,
    id: '行测题库',
    name: '行测题库',
    version: String(1 + Math.floor(state.items.length / 200)) + '.' + (state.items.length % 200),
    scene: 'gongkao',
    author: 'AI 生成（仿公考行测风格）',
    description: '常识 / 言语 / 数量 / 判断 / 资料五大模块的原创练习题，共 ' + state.items.length + ' 道，全部带解析。题目由 AI 仿照公考行测风格命题，不是真题，仅供练习。',
    tags: ['考公', '行测', 'AI 生成'],
    bankVersion: 'gk-' + new Date().toISOString().slice(0, 10).replace(/-/g, '.'),
    createdAt: '2026-12-17T00:00:00.000Z'
  };
  fs.writeFileSync(path.join(OUT_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
  fs.writeFileSync(path.join(OUT_DIR, 'items.json'), JSON.stringify(state.items, null, 1), 'utf8');
  fs.writeFileSync(path.join(OUT_DIR, 'groups.json'), JSON.stringify(state.groups, null, 1), 'utf8');
}

main().catch(e => { console.error('fatal: ' + (e && e.stack || e)); process.exit(1); });
