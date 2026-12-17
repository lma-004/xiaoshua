/* core.js —— 纯逻辑层（无 DOM、无 fs 依赖）
 * 负责：题库解析与校验、组卷、判分、统计聚合
 * 浏览器中挂载为 window.Core；Node 中可 require（供主进程与单元测试使用）
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Core = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* ---------------- 常量 ---------------- */

  const SUBJECTS = [
    { name: '数据结构', code: 'DS', color: '#2f6fed', score: 45, objective: 11 },
    { name: '计算机组成原理', code: 'CO', color: '#8b5cf6', score: 45, objective: 11 },
    { name: '操作系统', code: 'OS', color: '#0ea5a5', score: 35, objective: 10 },
    { name: '计算机网络', code: 'CN', color: '#f59e0b', score: 25, objective: 8 }
  ];
  const SUBJECT_NAMES = SUBJECTS.map(s => s.name);
  const TYPE_LABELS = {
    single: '单项选择', multiple: '多项选择', essay: '综合应用',
    judge: '判断题', blank: '填空题', calc: '计算题', short: '简答题', card: '记忆卡'
  };
  /** 盒子模型复习间隔（天）；mastery 为层数，答错回退到 0 */
  const BOX_INTERVALS = [1, 2, 4, 7, 15, 30];
  /** 已掌握抽查间隔（天） */
  const CHECK_INTERVAL = 30;
  /** 错因标签（批次 1） */
  const REASONS = [
    { key: 'concept', label: '概念混淆' },
    { key: 'calc', label: '计算失误' },
    { key: 'memory', label: '记忆偏差' },
    { key: 'read', label: '审题不清' },
    { key: 'never', label: '完全没学' }
  ];
  const REASON_LABEL = REASONS.reduce((o, r) => (o[r.key] = r.label, o), {});
  const SCHEMA_VERSION = 2;
  const DEFAULT_SCENE = 'kaoyan';
  const DEFAULT_BANK = 'default';

  /* ---------------- 批次 9：考试场景 ---------------- */

  /** 内置场景：科目、组卷结构、术语都挂在场景上，界面按当前场景取 */
  const SCENES = [
    {
      id: 'kaoyan',
      name: '考研 · 408',
      short: '408',
      logo: '408',
      tag: '计算机统考 11408',
      desc: '数据结构 / 计组 / 操作系统 / 计网，40 单选 + 7 综合，180 分钟',
      subjects: SUBJECTS.map(s => ({ name: s.name, short: ({ '数据结构': '数结', '计算机组成原理': '计组', '操作系统': 'OS', '计算机网络': '计网' })[s.name] || s.name.slice(0, 2), code: s.code, color: s.color })),
      exam: {
        title: '按 408 真题结构组卷',
        desc: '单项选择题 40 题 × 2 分 = 80 分；综合应用题 7 题 = 70 分；考试时间 180 分钟',
        minutes: 180, objectiveCount: 40, objectiveScore: 2, includeEssay: true, scoreLine: 150,
        ratio: { '数据结构': 11, '计算机组成原理': 11, '操作系统': 10, '计算机网络': 8 },
        essayRatio: { '数据结构': 2, '计算机组成原理': 2, '操作系统': 2, '计算机网络': 1 }
      }
    },
    {
      id: 'gongkao',
      name: '考公 · 行测',
      short: '行测',
      logo: '公',
      tag: '公务员 · 行政职业能力测验',
      desc: '常识 / 言语 / 数量 / 判断 / 资料，130 题，120 分钟',
      subjects: [
        { name: '常识判断', short: '常识', code: 'CS', color: '#2f6fed' },
        { name: '言语理解与表达', short: '言语', code: 'YY', color: '#8b5cf6' },
        { name: '数量关系', short: '数量', code: 'SL', color: '#0ea5a5' },
        { name: '判断推理', short: '判断', code: 'PD', color: '#f59e0b' },
        { name: '资料分析', short: '资料', code: 'ZL', color: '#ef4444' }
      ],
      exam: {
        title: '按行测结构组卷',
        desc: '常识 20 · 言语 40 · 数量 15 · 判断 35 · 资料 20，共 130 题，120 分钟；每题按 1 分计',
        minutes: 120, objectiveCount: 130, objectiveScore: 1, includeEssay: false, scoreLine: 130,
        ratio: { '常识判断': 20, '言语理解与表达': 40, '数量关系': 15, '判断推理': 35, '资料分析': 20 },
        essayRatio: {}
      }
    },
    {
      id: 'custom',
      name: '自定义 · 其他考试',
      short: '其他',
      logo: '自',
      tag: '法考 / 教资 / 期末 / 自建题库',
      desc: '不限定科目，按你导入的题库自动列科目，组卷按现有科目平均抽题',
      subjects: [],           // 空 = 用题库里的实际科目
      exam: {
        title: '按题库现有科目组卷',
        desc: '从每个科目平均抽 10 题（不超过题量），120 分钟；每题按 2 分计',
        minutes: 120, objectiveCount: 50, objectiveScore: 2, includeEssay: false, scoreLine: 100,
        ratio: {}, essayRatio: {}
      }
    }
  ];
  const SCENE_MAP = SCENES.reduce((o, s) => (o[s.id] = s, o), {});

  function sceneById(id) { return SCENE_MAP[id] || SCENE_MAP[DEFAULT_SCENE]; }

  /** 科目属于哪个场景；不认识的科目算「通用」，在哪个场景都可见 */
  function sceneOfSubject(subject) {
    const name = String(subject || '');
    if (!name) return 'custom';
    if (SCENE_MAP.kaoyan.subjects.some(s => s.name === name)) return 'kaoyan';
    if (SCENE_MAP.gongkao.subjects.some(s => s.name === name)) return 'gongkao';
    return 'custom';
  }

  /** 题目的场景：优先用题库包声明的，其次按科目推断 */
  function questionScene(q) {
    if (!q) return 'custom';
    return q.scene || sceneOfSubject(q.subject);
  }

  /**
   * 按场景筛题。
   * @param {Array} questions 全部题目
   * @param {string} sceneId 当前场景；'all' 表示全部
   */
  function filterByScene(questions, sceneId) {
    const list = Array.isArray(questions) ? questions : [];
    if (!sceneId || sceneId === 'all') return list.slice();
    return list.filter(q => {
      const s = questionScene(q);
      return s === sceneId || s === 'custom';
    });
  }

  /** 场景里的科目：内置场景给固定顺序，自定义场景按题库实际科目 */
  function sceneSubjects(sceneId, questions) {
    const sc = sceneById(sceneId);
    if (sc.subjects.length) return sc.subjects.slice();
    const seen = [];
    (questions || []).forEach(q => { if (q.subject && !seen.includes(q.subject)) seen.push(q.subject); });
    return seen.sort().map((name, i) => ({ name: name, code: 'S' + (i + 1), color: '#64748b' }));
  }

  /* ---------------- 通用工具 ---------------- */

  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  /** 本地日期 YYYY-MM-DD，offset 为天数偏移 */
  function dateStr(d, offset) {
    const x = new Date(d ? d.getTime() : Date.now());
    if (offset) x.setDate(x.getDate() + offset);
    return x.getFullYear() + '-' + pad(x.getMonth() + 1) + '-' + pad(x.getDate());
  }
  function nowISO() { return new Date().toISOString(); }

  /** FNV-1a 32bit，用于生成稳定题目 ID（同一题干重复导入仍是同一题） */
  function hash(str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
    }
    return ('0000000' + h.toString(36)).slice(-7);
  }

  function shuffle(arr, rnd) {
    const a = arr.slice();
    const r = rnd || Math.random;
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      const t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function subjectMeta(name) {
    const hit = SUBJECTS.find(s => s.name === name);
    if (hit) return hit;
    // 其他场景的科目也认，别都变成灰色 XX
    let extra = null;
    SCENES.forEach(sc => { (sc.subjects || []).forEach(s => { if (s.name === name) extra = extra || s; }); });
    if (extra) return { name: extra.name, code: extra.code, color: extra.color, score: 0, objective: 0 };
    return { name: name || '未分类', code: 'XX', color: '#94a3b8', score: 0, objective: 0 };
  }

  /** 题型归一化：兼容中文与英文写法；未知题型回落为单选 */
  function normalizeType(t) {
    const s = String(t || '').trim().toLowerCase();
    if (!s) return 'single';
    if (/多选|多项|multi/.test(s)) return 'multiple';
    if (/判断|对错|judge|true.?false/.test(s)) return 'judge';
    if (/填空|blank|fill/.test(s)) return 'blank';
    if (/记忆卡|卡片|抽认|card|flash/.test(s)) return 'card';
    if (/计算|calc/.test(s)) return 'calc';
    if (/简答|short/.test(s)) return 'short';
    if (/主观|综合|大题|简答|论述|essay|算法/.test(s)) return 'essay';
    return 'single';
  }

  /** 选项归一化：支持 ["文本"] / [{key,text}] / {A:"文本"} */
  function normalizeOptions(raw) {
    if (!raw) return [];
    if (Array.isArray(raw)) {
      return raw.map((o, i) => {
        if (o && typeof o === 'object') {
          const key = String(o.key || o.label || String.fromCharCode(65 + i)).trim().toUpperCase();
          return { key: key, text: String(o.text || o.value || o.content || '').trim() };
        }
        return { key: String.fromCharCode(65 + i), text: String(o == null ? '' : o).trim() };
      }).filter(o => o.text !== '');
    }
    if (typeof raw === 'object') {
      return Object.keys(raw).map(k => ({ key: String(k).trim().toUpperCase(), text: String(raw[k]).trim() }))
        .filter(o => o.text !== '');
    }
    return [];
  }

  /** 答案归一化：返回 {answer:['A'], answerText:''} */
  function normalizeAnswer(raw) {
    if (raw == null) return { answer: [], answerText: '' };
    if (Array.isArray(raw)) {
      const arr = raw.map(x => String(x).trim().toUpperCase()).filter(Boolean);
      return { answer: arr, answerText: arr.join('') };
    }
    const s = String(raw).trim();
    if (/^[A-Fa-f]([,，\s]*[A-Fa-f])*$/.test(s)) {
      const arr = s.toUpperCase().replace(/[,，\s]/g, '').split('');
      return { answer: arr, answerText: arr.join('') };
    }
    return { answer: [], answerText: s };
  }

  /**
   * 单题校验与归一化
   * @returns {{question:Object|null, errors:string[]}}
   */
  function normalizeQuestion(raw, ctx) {
    const errors = [];
    const src = raw || {};
    const stem = String(src.stem || src.question || src.title || src['题干'] || '').trim();
    // 科目不再限定四科：未知科目原样保留（多题库 / 多场景需要）
    const subjectRaw = String(src.subject || src['科目'] || (ctx && ctx.subject) || '').trim();
    const subject = subjectRaw || '未分类';
    const chapter = String(src.chapter || src['章节'] || src.knowledge || '未分章').trim();
    const type = normalizeType(src.type || src['题型']);
    const options = normalizeOptions(src.options || src['选项']);
    const ans = normalizeAnswer(src.answer != null ? src.answer : src['答案']);
    // 已归一化过的题目（answer 为空数组）要靠 answerText 还原，保证重复处理幂等
    const answerText = String(src.answerText || '').trim() || ans.answerText;
    const explanation = String(src.explanation || src.analyze || src['解析'] || '').trim();
    const difficulty = Math.min(3, Math.max(1, parseInt(src.difficulty || src['难度'] || 2, 10) || 2));
    const score = Number(src.score || src['分值']) > 0 ? Number(src.score || src['分值']) : (type === 'essay' ? 10 : 2);
    const tags = Array.isArray(src.tags)
      ? src.tags.map(String)
      : String(src.tags || src['标签'] || '').split(/[,，;；\s]+/).filter(Boolean);
    // 多题库 / 多场景预埋字段
    const bankId = String(src.bankId || (ctx && ctx.bankId) || '').trim();
    const groupId = String(src.groupId || src['材料'] || '').trim();
    // 解析来源（批量 AI 补解析时写入，界面据此标注“仅供参考”）
    const explanationSource = String(src.explanationSource || '').trim();

    if (!stem) errors.push('缺少题干');

    let answer = ans.answer;
    if (type === 'essay' || type === 'calc' || type === 'short') {
      answer = [];
      if (!answerText) errors.push('主观题缺少参考答案');
    } else if (type === 'blank' || type === 'card') {
      // 填空 / 记忆卡：答案可以是文字，也可以是选项字母
      if (!ans.answer.length && !answerText) errors.push('缺少答案');
    } else {
      if (options.length < 2) errors.push('选择题至少需要 2 个选项');
      if (!ans.answer.length) errors.push('缺少正确答案');
      else {
        const keys = options.map(o => o.key);
        const bad = ans.answer.filter(k => !keys.includes(k));
        if (bad.length) errors.push('答案 ' + bad.join('') + ' 不在选项范围内');
        if (type === 'single' && ans.answer.length > 1) errors.push('单选题答案只能有一个');
      }
    }

    const id = String(src.id || '').trim() || (subjectMeta(subject).code + '-' + hash(subject + '|' + chapter + '|' + stem));

    const images = Array.isArray(src.images)
      ? src.images.map(String).filter(Boolean)
      : (src.image ? [String(src.image)] : []);

    const question = {
      id: id,
      bankId: bankId,
      groupId: groupId,
      subject: subject,
      chapter: chapter,
      type: type,
      stem: stem,
      images: images,
      options: (type === 'essay' || type === 'calc' || type === 'short' || type === 'card') ? [] : options,
      answer: answer,
      answerText: answerText,
      explanation: explanation,
      explanationSource: explanationSource,
      difficulty: difficulty,
      score: score,
      tags: tags
    };
    return { question: errors.length ? null : question, errors: errors, partial: question };
  }

  /* ---------------- CSV / JSON 解析 ---------------- */

  /** 解析 CSV 文本为二维数组（支持引号包裹、双引号转义、字段内换行、BOM） */
  function parseCSV(text) {
    let s = String(text || '').replace(/^\uFEFF/, '');
    const rows = [];
    let row = [], field = '', inQuotes = false;
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (inQuotes) {
        if (c === '"') {
          if (s[i + 1] === '"') { field += '"'; i++; }
          else inQuotes = false;
        } else field += c;
      } else if (c === '"') {
        inQuotes = true;
      } else if (c === ',') {
        row.push(field); field = '';
      } else if (c === '\n' || c === '\r') {
        if (c === '\r' && s[i + 1] === '\n') i++;
        row.push(field); field = '';
        rows.push(row); row = [];
      } else field += c;
    }
    row.push(field);
    rows.push(row);
    return rows.filter(r => r.some(v => String(v).trim() !== ''));
  }

  const CSV_ALIAS = {
    subject: ['科目', '学科', 'subject'],
    chapter: ['章节', '章', '知识点', 'chapter'],
    type: ['题型', '类型', 'type'],
    stem: ['题干', '题目', '内容', 'stem', 'question'],
    answer: ['答案', '正确答案', 'answer'],
    explanation: ['解析', '答案解析', 'explanation'],
    difficulty: ['难度', 'difficulty'],
    score: ['分值', '分数', 'score'],
    tags: ['标签', '考点', 'tags'],
    id: ['编号', '题号', 'id']
  };

  function csvToQuestions(text) {
    const rows = parseCSV(text);
    if (!rows.length) return { questions: [], errors: ['文件为空'] };
    const header = rows[0].map(h => String(h).trim());
    const idx = {};
    Object.keys(CSV_ALIAS).forEach(k => {
      const i = header.findIndex(h => CSV_ALIAS[k].some(a => h.toLowerCase() === a.toLowerCase()));
      if (i >= 0) idx[k] = i;
    });
    // 选项列：选项A / A / optionA
    const optIdx = [];
    header.forEach((h, i) => {
      const m = h.match(/^(?:选项|option)?\s*([A-Fa-f])$/i);
      if (m) optIdx.push({ key: m[1].toUpperCase(), i: i });
    });
    if (idx.stem == null) return { questions: [], errors: ['表头缺少「题干」列，请先下载模板对照格式'] };

    const questions = [], errors = [];
    for (let r = 1; r < rows.length; r++) {
      const row = rows[r];
      const get = k => (idx[k] != null ? String(row[idx[k]] || '').trim() : '');
      const options = optIdx
        .filter(o => String(row[o.i] || '').trim() !== '')
        .map(o => ({ key: o.key, text: String(row[o.i]).trim() }));
      const raw = {
        id: get('id'), subject: get('subject'), chapter: get('chapter'), type: get('type'),
        stem: get('stem'), options: options, answer: get('answer'),
        explanation: get('explanation'), difficulty: get('difficulty'),
        score: get('score'), tags: get('tags')
      };
      const res = normalizeQuestion(raw);
      if (res.question) questions.push(res.question);
      else errors.push('第 ' + (r + 1) + ' 行：' + res.errors.join('；') + (raw.stem ? '（' + raw.stem.slice(0, 18) + '…）' : ''));
    }
    return { questions: questions, errors: errors };
  }

  /**
   * 解析题库文本（自动识别 JSON / CSV）
   * JSON 支持：数组、{questions:[]}、{data:[]}、{科目名:[...]} 四种写法
   */
  function parseBankText(text) {
    const s = String(text || '').trim();
    if (!s) return { questions: [], errors: ['内容为空'] };
    if (s[0] === '{' || s[0] === '[') {
      let data;
      try { data = JSON.parse(s); }
      catch (e) { return { questions: [], errors: ['JSON 格式错误：' + e.message] }; }
      let list = [];
      if (Array.isArray(data)) list = data;
      else if (Array.isArray(data.questions)) list = data.questions;
      else if (Array.isArray(data.data)) list = data.data;
      else list = Object.keys(data).filter(k => Array.isArray(data[k])).flatMap(k => data[k].map(q => Object.assign({ subject: k }, q)));
      if (!list.length) return { questions: [], errors: ['没有在 JSON 中找到题目数组'] };
      const questions = [], errors = [];
      list.forEach((raw, i) => {
        const res = normalizeQuestion(raw);
        if (res.question) questions.push(res.question);
        else errors.push('第 ' + (i + 1) + ' 题：' + res.errors.join('；'));
      });
      return { questions: questions, errors: errors };
    }
    return csvToQuestions(s);
  }

  /* ---------------- 组卷 ---------------- */

  /**
   * 练习组卷：按科目 + 章节 + 数量抽题
   * @param {Array} all 全部题目
   * @param {Object} opt {subjects:[], chapters:[], count, order:'random'|'sequence', types:[]}
   */
  function pickQuestions(all, opt) {
    const o = opt || {};
    let pool = all.filter(q => {
      if (o.subjects && o.subjects.length && !o.subjects.includes(q.subject)) return false;
      if (o.chapters && o.chapters.length &&
        !o.chapters.includes(q.chapter) && !o.chapters.includes(q.subject + '|' + q.chapter)) return false;
      if (o.types && o.types.length && !o.types.includes(q.type)) return false;
      if (o.excludeIds && o.excludeIds.includes(q.id)) return false;
      return true;
    });
    if (o.order !== 'sequence') pool = shuffle(pool);
    else pool = pool.slice().sort((a, b) => String(a.id).localeCompare(String(b.id)));
    const n = Math.max(1, parseInt(o.count, 10) || pool.length);
    return pool.slice(0, Math.min(n, pool.length));
  }

  /**
   * 模拟考试组卷：按 408 真题配比抽题
   * @param {Array} all
   * @param {Object} cfg {objectiveCount, ratio:{科目:题数}, includeEssay, essayPerSubject, objectiveScore}
   */
  function buildPaper(all, cfg) {
    const c = Object.assign({
      objectiveCount: 40,
      ratio: { '数据结构': 11, '计算机组成原理': 11, '操作系统': 10, '计算机网络': 8 },
      includeEssay: true,
      essayRatio: { '数据结构': 2, '计算机组成原理': 2, '操作系统': 2, '计算机网络': 1 },
      objectiveScore: 2,
      shuffleOptions: true,
      seed: null
    }, cfg || {});

    const rnd = c.seed == null ? Math.random : mulberry32(c.seed);
    const warnings = [];
    const objectivePool = all.filter(q => q.type === 'single' || q.type === 'multiple');
    const essayPool = all.filter(q => q.type === 'essay');
    const used = new Set();
    const items = [];

    // 场景可以把科目顺序和配比整体换掉（考公行测就是另一套科目）
    const subjects = (Array.isArray(c.subjects) && c.subjects.length) ? c.subjects : SUBJECT_NAMES;
    // 没给配比时按科目平均分题量（自定义/其他考试的兜底）
    let ratio = c.ratio;
    const ratioEmpty = !ratio || !Object.keys(ratio).length;
    if (ratioEmpty && subjects.length) {
      const per = Math.max(1, Math.floor(c.objectiveCount / subjects.length));
      ratio = {};
      subjects.forEach(n => { ratio[n] = per; });
    }

    const take = (pool, subject, n, type) => {
      const cand = shuffle(pool.filter(q => q.subject === subject && !used.has(q.id)), rnd).slice(0, n);
      cand.forEach(q => { used.add(q.id); items.push({ qid: q.id, score: type === 'essay' ? q.score : c.objectiveScore, type: q.type }); });
      return cand.length;
    };

    let objectiveTotal = 0;
    subjects.forEach(name => {
      const want = ratio && ratio[name] != null ? Number(ratio[name]) : 0;
      if (!want) return;
      const got = take(objectivePool, name, want, 'single');
      objectiveTotal += got;
      if (got < want) warnings.push(name + ' 选择题不足：需要 ' + want + ' 题，实际 ' + got + ' 题');
    });

    // 客观题不足时用其余科目回填
    if (objectiveTotal < c.objectiveCount) {
      const rest = shuffle(objectivePool.filter(q => !used.has(q.id)), rnd);
      const need = c.objectiveCount - objectiveTotal;
      rest.slice(0, need).forEach(q => {
        used.add(q.id);
        items.push({ qid: q.id, score: c.objectiveScore, type: q.type });
        objectiveTotal++;
      });
      if (objectiveTotal < c.objectiveCount) warnings.push('题库客观题总量不足，本次仅组出 ' + objectiveTotal + ' 道客观题');
    }

    if (c.includeEssay) {
      subjects.forEach(name => {
        const want = c.essayRatio && c.essayRatio[name] != null ? Number(c.essayRatio[name]) : 0;
        if (!want) return;
        const got = take(essayPool, name, want, 'essay');
        if (got < want) warnings.push(name + ' 综合应用题不足：需要 ' + want + ' 题，实际 ' + got + ' 题');
      });
    }

    // 排序：客观题在前（按科目顺序），主观题在后
    const order = new Map(subjects.map((n, i) => [n, i]));
    const qmap = new Map(all.map(q => [q.id, q]));
    items.sort((x, y) => {
      const a = qmap.get(x.qid), b = qmap.get(y.qid);
      const ae = a.type === 'essay' ? 1 : 0, be = b.type === 'essay' ? 1 : 0;
      if (ae !== be) return ae - be;
      const as = order.get(a.subject) == null ? 9 : order.get(a.subject);
      const bs = order.get(b.subject) == null ? 9 : order.get(b.subject);
      return as - bs;
    });

    const maxScore = items.reduce((s, it) => s + it.score, 0);
    return { items: items, maxScore: maxScore, warnings: warnings, config: c };
  }

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---------------- 判分 ---------------- */

  /** 答案集合比较（多选必须完全一致） */
  function sameSet(a, b) {
    const x = (a || []).slice().map(String).sort().join('');
    const y = (b || []).slice().map(String).sort().join('');
    return x !== '' && x === y;
  }

  /**
   * @param {Object} q 题目
   * @param {Object} resp {choice:[], self:0|0.5|1, text:''} self 仅主观题
   * @param {Number} fullScore
   * @returns {{status:'correct'|'wrong'|'partial'|'blank', gained:number, full:number}}
   */
  function judge(q, resp, fullScore) {
    const full = Number(fullScore || q.score || 2);
    const r = resp || {};
    if (q.type === 'essay') {
      const self = r.self;
      if (self == null) return { status: 'blank', gained: 0, full: full };
      const s = Number(self);
      return {
        status: s >= 1 ? 'correct' : (s > 0 ? 'partial' : 'wrong'),
        gained: Math.round(full * s * 100) / 100,
        full: full
      };
    }
    const picked = r.choice || [];
    if (!picked.length) return { status: 'blank', gained: 0, full: full };
    const ok = sameSet(picked, q.answer);
    return { status: ok ? 'correct' : 'wrong', gained: ok ? full : 0, full: full };
  }

  /* ---------------- 统计聚合 ---------------- */

  function ensureState(state) {
    const s = state && typeof state === 'object' ? state : {};
    s.version = SCHEMA_VERSION;
    s.scene = s.scene || DEFAULT_SCENE;
    s.createdAt = s.createdAt || nowISO();
    s.updatedAt = nowISO();
    s.settings = Object.assign({
      dailyGoal: 30,
      objectiveScore: 2,
      instantFeedback: true,
      examMinutes: 180,
      reviewCheck: true,
      targetScore: TARGET_SCORE_DEFAULT,
      shuffleOptions: false,
      bankDisabled: [],
      scenes: [DEFAULT_SCENE],     // 已启用的场景（可多选）
      sceneOnboarded: false        // 是否已做过「选择你的考试」引导
    }, s.settings || {});
    if (!Array.isArray(s.settings.bankDisabled)) s.settings.bankDisabled = [];
    if (!Array.isArray(s.settings.scenes) || !s.settings.scenes.length) s.settings.scenes = [s.scene || DEFAULT_SCENE];
    s.settings.scenes = s.settings.scenes.filter(id => !!SCENE_MAP[id]);
    if (!s.settings.scenes.length) s.settings.scenes = [DEFAULT_SCENE];
    if (s.settings.scenes.indexOf(s.scene) < 0) s.scene = s.settings.scenes[0];
    s.progress = s.progress || {};
    s.wrong = s.wrong || {};
    s.fav = s.fav || {};
    s.daily = s.daily || {};
    s.exams = Array.isArray(s.exams) ? s.exams : [];
    s.meta = Object.assign({ seq: 0, bankVersion: '', migratedFrom: null }, s.meta || {});
    return s;
  }

  /**
   * v1 → v2 迁移：把"只有计数"的旧记录补成带明细/熟练度/复习日的新结构。
   * 幂等：对已是 v2 的数据重复调用不改变内容。
   */
  function migrateState(raw) {
    const s = raw && typeof raw === 'object' ? raw : {};
    const from = Number(s.version || 1);
    if (from >= SCHEMA_VERSION) return ensureState(s);

    Object.keys(s.progress || {}).forEach(id => {
      const p = s.progress[id];
      if (!p || typeof p !== 'object') { delete s.progress[id]; return; }
      if (!Array.isArray(p.log)) {
        // 用旧的计数还原出一条明细，保证后续统计有据可依
        p.log = [];
        const n = Number(p.attempts || 0);
        for (let i = 0; i < Math.min(n, 20); i++) {
          p.log.push({
            ts: p.firstAt || p.lastAt || nowISO(),
            choice: [],
            status: i < Number(p.correct || 0) ? 'correct' : 'wrong',
            ms: null,
            legacy: true
          });
        }
      }
      if (p.firstCorrect == null) p.firstCorrect = Number(p.wrong || 0) === 0 && Number(p.correct || 0) > 0;
      if (p.mastery == null) p.mastery = p.firstCorrect ? 2 : 0;
      if (p.due == null) p.due = null;
      if (!Array.isArray(p.tags)) p.tags = [];
      p.bankId = p.bankId || '';
      p.scene = p.scene || s.scene || DEFAULT_SCENE;
    });

    s.version = SCHEMA_VERSION;
    s.meta = Object.assign({ seq: 0, bankVersion: '', migratedFrom: from }, s.meta || {});
    return ensureState(s);
  }

  /** 根据熟练度算下次复习日（盒子模型；批次 1 会在此基础上加手动信号与抽查） */
  function nextDue(mastery, from) {
    const m = Math.max(0, Math.min(BOX_INTERVALS.length - 1, Number(mastery) || 0));
    const d = new Date(from ? new Date(from).getTime() : Date.now());
    d.setDate(d.getDate() + BOX_INTERVALS[m]);
    return dateStr(d);
  }

  /**
   * 记录一次作答，返回更新后的 state（原地修改并返回）
   * @param {Object} state
   * @param {Object} q 题目
   * @param {Object} resp {choice:[], self:0|0.5|1, text:'', ms:毫秒}
   */
  function applyAnswer(state, q, resp, fullScore, at) {
    const s = ensureState(state);
    const day = dateStr(at ? new Date(at) : null);
    const res = judge(q, resp, fullScore);
    const ts = at || nowISO();
    const r = resp || {};

    const p = s.progress[q.id] || {
      attempts: 0, correct: 0, wrong: 0, streak: 0,
      firstAt: ts, log: [], firstCorrect: null, mastery: 0, due: null, tags: []
    };
    if (!Array.isArray(p.log)) p.log = [];
    p.attempts += 1;
    p.lastAt = ts;
    p.lastStatus = res.status;

    // 明细只留最近 50 条，避免单题记录无限膨胀
    p.log.push({
      ts: ts,
      choice: Array.isArray(r.choice) ? r.choice.slice() : [],
      self: r.self == null ? null : Number(r.self),
      status: res.status,
      ms: Number(r.ms) > 0 ? Number(r.ms) : null
    });
    if (p.log.length > 50) p.log = p.log.slice(-50);

    if (res.status === 'correct' || res.status === 'partial') {
      p.correct += res.status === 'correct' ? 1 : 0;
      p.streak = (p.streak || 0) + (res.status === 'correct' ? 1 : 0);
    } else {
      p.wrong += 1;
      p.streak = 0;
    }
    if (p.firstCorrect == null) p.firstCorrect = res.status === 'correct';

    // 熟练度：答对升一层、答错回到第一层；据此排下次复习
    const okAnswer = res.status === 'correct' || res.status === 'partial';
    p.mastery = okAnswer
      ? Math.min(BOX_INTERVALS.length - 1, (p.mastery || 0) + 1)
      : 0;
    p.due = nextDue(p.mastery, ts);
    p.check = false;

    // 已掌握（连对两次）→ 30 天后抽查一次；抽查答对再顺延 30 天，答错直接回到第一层
    const meta0 = s.wrong[q.id];
    const masteredNow = (p.streak || 0) >= 2 || (meta0 && meta0.mastered === 2 && okAnswer);
    if (masteredNow && s.settings.reviewCheck !== false) {
      p.check = true;
      p.due = dateStr(new Date(ts), CHECK_INTERVAL);
    }
    if (!okAnswer && meta0 && meta0.mastered === 2) meta0.mastered = 0;

    p.subject = q.subject;
    p.chapter = q.chapter;
    p.scene = s.scene;
    s.progress[q.id] = p;

    if (res.status === 'wrong' || res.status === 'blank') {
      if (q.type !== 'essay' && q.type !== 'calc' && q.type !== 'short') {
        const w = s.wrong[q.id] || { addedAt: ts, wrongCount: 0, mastered: 0 };
        w.wrongCount += 1;
        w.lastAt = ts;
        // 连续答对两次自动标记为已掌握
        if (p.streak >= 2) w.mastered = 2;
        s.wrong[q.id] = w;
      }
    } else if (s.wrong[q.id] && p.streak >= 2) {
      s.wrong[q.id].mastered = 2;
    }

    const d = s.daily[day] || { count: 0, correct: 0, objective: 0 };
    d.count += 1;
    d.objective += (q.type === 'essay' || q.type === 'calc' || q.type === 'short') ? 0 : 1;
    if (res.status === 'correct') d.correct += 1;
    s.daily[day] = d;

    return { state: s, result: res };
  }

  /* ---------------- 复习闭环（批次 1） ---------------- */

  /**
   * 手动信号：太难 / 太简单
   * hard → 熟练度退一层（复习更密）；easy → 升一层（更疏）
   */
  function applySignal(state, qid, kind, at) {
    const s = ensureState(state);
    const p = s.progress[qid];
    if (!p) return null;
    const ts = at || nowISO();
    if (kind === 'hard') p.mastery = Math.max(0, (p.mastery || 0) - 1);
    else if (kind === 'easy') p.mastery = Math.min(BOX_INTERVALS.length - 1, (p.mastery || 0) + 1);
    else return null;
    p.due = nextDue(p.mastery, ts);
    p.check = false;
    p.lastSignal = kind;
    p.signalAt = ts;
    return p;
  }

  /** 给错题打错因标签（批次 1）；传空值表示清除 */
  function setReason(state, qid, reasonKey, at) {
    const s = ensureState(state);
    const ts = at || nowISO();
    const w = s.wrong[qid] || { addedAt: ts, wrongCount: 0, mastered: 0 };
    if (reasonKey && !REASON_LABEL[reasonKey]) return null;
    if (reasonKey) { w.reason = reasonKey; w.reasonAt = ts; }
    else { delete w.reason; delete w.reasonAt; }
    s.wrong[qid] = w;
    if (s.progress[qid]) s.progress[qid].reason = reasonKey || '';
    return w;
  }

  /** 手动标记/取消「已掌握」；标记后进入 30 天抽查队列 */
  function markMastered(state, qid, on, at) {
    const s = ensureState(state);
    const ts = at || nowISO();
    const w = s.wrong[qid] || { addedAt: ts, wrongCount: 0, mastered: 0 };
    w.mastered = on ? 2 : 0;
    s.wrong[qid] = w;
    const p = s.progress[qid];
    if (p) {
      if (on) {
        p.check = s.settings.reviewCheck !== false;
        p.due = dateStr(new Date(ts), CHECK_INTERVAL);
        p.mastery = Math.max(p.mastery || 0, BOX_INTERVALS.length - 1);
      } else {
        p.check = false;
        p.mastery = 0;
        p.due = nextDue(0, ts);
      }
    }
    return w;
  }

  /**
   * 从错题本里彻底移除一题（错题记录 + 复习排程），作答次数、正确次数等历史统计保留。
   * 用于"这题我认了/题库里是废题"的情况，不动学习总量。
   */
  function forgetQuestion(state, qid) {
    const s = ensureState(state);
    delete s.wrong[qid];
    const p = s.progress[qid];
    if (p) {
      p.due = '';
      p.mastery = 0;
      p.check = false;
      delete p.reason;
    }
    return s;
  }


  /** 逾期天数：今天到期返回 0，逾期返回正数，未到期返回负数 */
  function dueDiff(due, today) {
    if (!due) return null;
    const a = new Date(due + 'T00:00:00').getTime();
    const b = new Date((today || dateStr()) + 'T00:00:00').getTime();
    return Math.round((b - a) / 86400000);
  }

  /**
   * 今日复习队列：逾期 + 今天 + 未来 7 天
   * @returns {{overdue:Array, today:Array, week:Array, items:Array, total:number}}
   */
  function reviewQueue(state, questions, opts) {
    const s = ensureState(state);
    const o = opts || {};
    const today = dateStr();
    const qmap = new Map((questions || []).map(q => [q.id, q]));
    const overdue = [], due = [], week = [];

    Object.keys(s.progress).forEach(id => {
      const p = s.progress[id];
      if (!p || !p.due) return;
      const q = qmap.get(id);
      if (!q) return;
      if (o.subjects && o.subjects.length && !o.subjects.includes(q.subject)) return;
      const w = s.wrong[id];
      const item = {
        id: id,
        q: q,
        due: p.due,
        days: dueDiff(p.due, today),
        mastery: p.mastery || 0,
        check: !!p.check,
        reason: (w && w.reason) || '',
        wrongCount: (w && w.wrongCount) || 0,
        mastered: !!(w && w.mastered === 2)
      };
      if (p.due < today) overdue.push(item);
      else if (p.due === today) due.push(item);
      else if (item.days != null && item.days <= -1 && item.days >= -7) week.push(item);
    });

    const byDue = (a, b) => String(a.due).localeCompare(String(b.due));
    overdue.sort(byDue); due.sort(byDue); week.sort(byDue);
    return {
      overdue: overdue,
      today: due,
      week: week,
      items: overdue.concat(due),
      total: overdue.length + due.length,
      checkCount: overdue.concat(due).filter(x => x.check).length
    };
  }

  /**
   * 章节掌握度：分值权重 × (1 - 得分率) → 薄弱度
   * @returns {Array} 按 weakScore 降序
   */
  function chapterStats(state, questions) {
    const s = ensureState(state);
    const qmap = new Map((questions || []).map(q => [q.id, q]));
    const groups = new Map();

    (questions || []).forEach(q => {
      const key = q.subject + '|' + q.chapter;
      const g = groups.get(key) || {
        subject: q.subject, chapter: q.chapter,
        total: 0, points: 0, answered: 0, attempts: 0, correct: 0, wrongCount: 0
      };
      g.total += 1;
      g.points += Number(q.score) || 0;
      groups.set(key, g);
    });

    Object.keys(s.progress).forEach(id => {
      const p = s.progress[id];
      const q = qmap.get(id);
      if (!q) return;
      const key = q.subject + '|' + q.chapter;
      const g = groups.get(key);
      if (!g) return;
      g.answered += 1;
      g.attempts += p.attempts || 0;
      g.correct += p.correct || 0;
      g.wrongCount += p.wrong || 0;
    });

    const list = Array.from(groups.values()).map(g => {
      const rate = g.attempts ? g.correct / g.attempts : null;
      const untouched = g.answered === 0;
      const gapRate = untouched ? 1 : (1 - rate);
      return Object.assign(g, {
        rate: rate,
        untouched: untouched,
        gapPoints: Math.round(g.points * gapRate * 10) / 10,
        weakScore: Math.round(g.points * gapRate * 10) / 10
      });
    });

    // 已作答的章节按缺口分排前，未开始的排在后面（按分值）
    list.sort((a, b) => {
      if (a.untouched !== b.untouched) return a.untouched ? 1 : -1;
      if (b.weakScore !== a.weakScore) return b.weakScore - a.weakScore;
      return b.points - a.points;
    });
    return list;
  }

  /** 按薄弱章节补题：优先未做 / 错过，按章节缺口分依次取满 n 题 */
  function pickSupplement(all, chapters, n, seed) {
    const rnd = seed == null ? Math.random : mulberry32(seed);
    const want = Math.max(1, parseInt(n, 10) || 20);
    const order = (chapters || []).slice();
    const used = new Set();
    const picked = [];
    for (let i = 0; i < order.length && picked.length < want; i++) {
      const ch = order[i];
      const pool = (all || []).filter(q => q.subject === ch.subject && q.chapter === ch.chapter && !used.has(q.id));
      const shuffled = shuffle(pool, rnd);
      for (let k = 0; k < shuffled.length && picked.length < want; k++) {
        used.add(shuffled[k].id);
        picked.push(shuffled[k]);
      }
    }
    return picked;
  }

  /** 错因分布统计 */
  function reasonStats(state) {
    const s = ensureState(state);
    const out = REASONS.map(r => ({ key: r.key, label: r.label, count: 0 }));
    const idx = out.reduce((o, r) => (o[r.key] = r, o), {});
    let untagged = 0;
    Object.keys(s.wrong).forEach(id => {
      const r = s.wrong[id].reason;
      if (r && idx[r]) idx[r].count += 1;
      else untagged += 1;
    });
    return { list: out, untagged: untagged, total: Object.keys(s.wrong).length };
  }

  /** 汇总统计 */
  function computeStats(state, questions) {
    const s = ensureState(state);
    const qmap = new Map((questions || []).map(q => [q.id, q]));
    const pool = (questions || []);
    // 多场景下只统计当前场景池里的题（池为空时退化成全量统计）
    const inPool = (id) => !pool.length || qmap.has(id);
    const answered = Object.keys(s.progress).filter(inPool);

    let attempts = 0, correct = 0;
    const bySubject = {};
    // 科目先按题库实际出现的顺序建，避免考公场景里冒出 408 的四科
    pool.forEach(q => {
      if (!bySubject[q.subject]) bySubject[q.subject] = { name: q.subject, answered: 0, attempts: 0, correct: 0, total: 0 };
      bySubject[q.subject].total += 1;
    });
    if (!pool.length) SUBJECT_NAMES.forEach(n => { bySubject[n] = { name: n, answered: 0, attempts: 0, correct: 0, total: 0 }; });
    answered.forEach(id => {
      const p = s.progress[id];
      const q = qmap.get(id);
      const subj = (q && q.subject) || p.subject || '未分类';
      if (!bySubject[subj]) bySubject[subj] = { name: subj, answered: 0, attempts: 0, correct: 0, total: 0 };
      bySubject[subj].answered += 1;
      bySubject[subj].attempts += p.attempts;
      bySubject[subj].correct += p.correct;
      attempts += p.attempts;
      correct += p.correct;
    });

    const wrongIds = Object.keys(s.wrong).filter(inPool);
    const mastered = { 0: 0, 1: 0, 2: 0 };
    wrongIds.forEach(id => {
      const m = s.wrong[id].mastered || 0;
      mastered[m] = (mastered[m] || 0) + 1;
    });

    const days = Object.keys(s.daily).sort();
    let streak = 0;
    const today = dateStr();
    const cursor = new Date();
    if (!s.daily[today]) cursor.setDate(cursor.getDate() - 1); // 今天还没刷，从昨天开始算连续
    for (let i = 0; i < 400; i++) {
      const k = dateStr(cursor);
      if (s.daily[k] && s.daily[k].count > 0) { streak++; cursor.setDate(cursor.getDate() - 1); }
      else break;
    }

    const last14 = [];
    for (let i = 13; i >= 0; i--) {
      const k = dateStr(new Date(), -i);
      last14.push({ date: k, count: (s.daily[k] && s.daily[k].count) || 0, correct: (s.daily[k] && s.daily[k].correct) || 0 });
    }

    const examScores = s.exams.filter(e => e.finishedAt).map(e => ({ id: e.id, at: e.finishedAt, score: e.totalScore, max: e.maxScore }));

    // 首次作答口径：不受二刷、三刷影响
    let firstTotal = 0, firstRight = 0;
    answered.forEach(id => {
      const p = s.progress[id];
      if (p.firstCorrect == null) return;
      firstTotal += 1;
      if (p.firstCorrect) firstRight += 1;
    });

    // 今天到期/逾期的复习量（批次 1：按盒子模型对所有做过的题排程，不只错题）
    const todayStr = dateStr();
    let dueToday = 0, overdue = 0, checkDue = 0;
    Object.keys(s.progress).filter(inPool).forEach(id => {
      const p = s.progress[id];
      if (!p || !p.due) return;
      if (p.due > todayStr) return;
      if (p.due < todayStr) overdue += 1;
      else dueToday += 1;
      if (p.check) checkDue += 1;
    });

    return {
      totalQuestions: (questions || []).length,
      answeredUnique: answered.length,
      attempts: attempts,
      correct: correct,
      accuracy: attempts ? correct / attempts : 0,
      firstAccuracy: firstTotal ? firstRight / firstTotal : 0,
      firstTotal: firstTotal,
      dueToday: dueToday,
      overdue: overdue,
      reviewTotal: dueToday + overdue,
      checkDue: checkDue,
      coverRate: (questions || []).length ? answered.length / (questions || []).length : 0,
      bySubject: Object.keys(bySubject).map(k => bySubject[k]),
      wrongCount: wrongIds.length,
      mastered: mastered,
      favCount: Object.keys(s.fav).length,
      todayCount: (s.daily[today] && s.daily[today].count) || 0,
      todayCorrect: (s.daily[today] && s.daily[today].correct) || 0,
      goal: s.settings.dailyGoal || 30,
      streak: streak,
      activeDays: days.length,
      last14: last14,
      exams: examScores
    };
  }

  /* ---------------- AI 小助手（批次 2，BYOK） ---------------- */

  /**
   * 预置供应商：全部走 OpenAI 兼容的 /chat/completions，
   * 软件本身不带任何 Key，用户在设置页自填。
   */
  const AI_PROVIDERS = [
    {
      id: 'deepseek', name: 'DeepSeek（深度求索）', baseUrl: 'https://api.deepseek.com/v1',
      model: 'deepseek-chat', keyUrl: 'https://platform.deepseek.com/api_keys',
      models: ['deepseek-chat', 'deepseek-reasoner'],
      note: 'deepseek-chat 又快又便宜，解析够用；deepseek-reasoner 会先想再答，难题更稳但更慢'
    },
    {
      id: 'zhipu', name: '智谱 GLM', baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
      model: 'glm-4-flash', keyUrl: 'https://bigmodel.cn/',
      models: ['glm-4-flash', 'glm-4-air', 'glm-4-plus'],
      note: 'GLM-4-Flash 免费额度，注册即有'
    },
    {
      id: 'qwen', name: '通义千问', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      model: 'qwen-flash', keyUrl: 'https://bailian.console.aliyun.com/',
      models: ['qwen-flash', 'qwen-turbo', 'qwen-plus'],
      note: 'qwen-flash 有免费额度，百炼控制台取 Key'
    },
    {
      id: 'ark', name: '豆包方舟', baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
      model: 'doubao-seed-1-6-flash-250715', keyUrl: 'https://console.volcengine.com/ark',
      models: ['doubao-seed-1-6-flash-250715', 'doubao-seed-1-6-250615'],
      note: '模型名可填接入点 ID（ep-xxxx）'
    },
    {
      id: 'siliconflow', name: '硅基流动', baseUrl: 'https://api.siliconflow.cn/v1',
      model: 'Qwen/Qwen2.5-7B-Instruct', keyUrl: 'https://cloud.siliconflow.cn/',
      models: ['Qwen/Qwen2.5-7B-Instruct', 'deepseek-ai/DeepSeek-V3'],
      note: '小模型免费，适合只问解析'
    },
    {
      id: 'ollama', name: '本地 Ollama', baseUrl: 'http://127.0.0.1:11434/v1',
      model: 'qwen2.5:7b', keyUrl: 'https://ollama.com/',
      models: ['qwen2.5:7b', 'llama3.1:8b'],
      note: '离线兜底，不需要 Key'
    },
    {
      id: 'custom', name: '自定义（中转/自建）', baseUrl: '', model: '', keyUrl: '', models: [],
      note: '填 OpenAI 兼容的 Base URL，同学可共用中转'
    }
  ];
  const AI_PROVIDER_MAP = AI_PROVIDERS.reduce((o, p) => (o[p.id] = p, o), {});

  /** 快捷问：每个都自带"怎么问"，避免用户自己组织语言 */
  const AI_MODES = [
    { key: 'detail', label: '讲细一点', ask: '把这道题讲细一点：先讲考点，再一步步推导为什么选这个答案，最后说清其他选项错在哪。' },
    { key: 'whereWrong', label: '我选的错在哪', ask: '我选的答案是错的，请只针对我的选择分析：我可能是在哪一步想错了，为什么会掉进这个坑，下次怎么避免。' },
    { key: 'example', label: '换个例子', ask: '用一道更小的例子或一个生活化的类比重新解释这个考点，让我先建立直觉，再回到本题。' },
    { key: 'related', label: '考什么知识点', ask: '这道题在考纲里对应哪个知识点？这个知识点还常怎么出题？我该优先补哪一小块。' }
  ];
  const AI_MODE_MAP = AI_MODES.reduce((o, m) => (o[m.key] = m, o), {});

  const AI_SYSTEM_PROMPT = [
    '你是考研 408（数据结构、计算机组成原理、操作系统、计算机网络）的助教，服务对象是正在刷真题的学生。',
    '回答要求：',
    '1. 结论先行：第一句直接给出答案或判断，不要客套。',
    '2. 讲原理不讲套话：涉及计算必须写出算式和每一步的中间值，涉及过程必须说清触发条件和顺序（如缺页、中断、拥塞窗口、流水线冲突）。',
    '3. 纠错要具体：如果学生的选择是错的，指出他在哪一步、用了哪个错误前提，而不是笼统说"概念不清"。',
    '4. 篇幅克制：默认 200 字以内；学生要求"讲细一点"时才展开，可用小标题和列表。',
    '5. 只谈本题相关的知识；不确定的内容明说"这题解析没写清，需要查教材"，不要编造教材页码或数据。',
    '6. 用 Markdown 输出，不要输出 HTML。公式用 $...$ 包住（行内）或 $$...$$（独占一行），分数写 \\frac{a}{b}、上下标写 ^{} 与 _{}；不要用 \\begin{cases}、\\begin{matrix} 这类环境，分段讨论写成列表。表格用标准 | … | 加分隔行。'
  ].join('\n');

  function aiClip(text, n) {
    const t = String(text == null ? '' : text);
    const max = n || 1200;
    return t.length > max ? t.slice(0, max) + '…（后略）' : t;
  }

  /** 把一道题摊平成给模型看的纯文本（不含 Markdown 图片标记以外的装饰） */
  function questionToText(q) {
    if (!q) return '';
    const lines = [];
    lines.push('科目：' + (q.subject || '未分类') + '　章节：' + (q.chapter || '未分章') +
      '　题型：' + (TYPE_LABELS[q.type] || q.type) + '　分值：' + (q.score || 0));
    lines.push('题干：' + aiClip(q.stem, 1500));
    if (Array.isArray(q.options) && q.options.length) {
      lines.push('选项：');
      q.options.forEach(o => lines.push('  ' + o.key + '. ' + aiClip(o.text, 300)));
      if (q.optionsShuffled) {
        lines.push('（注意：界面这次打乱了选项顺序，题库解析里若提到 A/B/C/D 可能仍是原顺序，请按选项文字判断，不要直接引用解析里的字母。）');
      }
    }
    if (Array.isArray(q.answer) && q.answer.length) lines.push('正确答案：' + q.answer.join(''));
    if (q.answerText) lines.push('参考答案：' + aiClip(q.answerText, 1500));
    if (q.explanation) lines.push('题库解析：' + aiClip(q.explanation, 1500));
    return lines.join('\n');
  }

  /**
   * 组装发给模型的 messages。自动附带当前题的题干/选项/答案/解析、我选了什么、判定结果。
   * @param {object} ctx {question, picked, judged, mode, text}
   */
  function buildAiMessages(ctx) {
    const c = ctx || {};
    const q = c.question || null;
    const mode = AI_MODE_MAP[c.mode] || null;
    const parts = [];
    if (q) parts.push('【当前题目】\n' + questionToText(q));
    const picked = Array.isArray(c.picked) ? c.picked : [];
    if (picked.length) {
      let line = '【我的选择】' + picked.join('');
      if (c.judged) {
        const j = c.judged;
        const st = j.status === 'correct' ? '答对' : (j.status === 'partial' ? '部分正确' : (j.status === 'blank' ? '未作答' : '答错'));
        line += '（判定：' + st + '，得 ' + j.gained + '/' + j.full + ' 分）';
      }
      parts.push(line);
    } else if (q && c.judged) {
      parts.push('【我的选择】未作答（判定：' + (c.judged.status || '未判定') + '）');
    }
    const asks = [];
    if (mode) asks.push(mode.ask);
    const extra = String(c.text || '').trim();
    if (extra) asks.push(extra);
    if (!asks.length) asks.push('讲讲这道题。');
    parts.push('【我的问题】' + asks.join('\n'));
    return [
      { role: 'system', content: AI_SYSTEM_PROMPT },
      { role: 'user', content: parts.join('\n\n') }
    ];
  }

  /** 规范化 AI 配置：缺字段按供应商默认值补齐，Key 去空格 */
  function normalizeAiConfig(cfg) {
    const c = cfg || {};
    const preset = AI_PROVIDER_MAP[c.provider] || AI_PROVIDER_MAP.zhipu;
    return {
      provider: preset.id,
      baseUrl: String(c.baseUrl || preset.baseUrl || '').trim().replace(/\/+$/, ''),
      model: String(c.model || preset.model || '').trim(),
      key: String(c.key || '').trim(),
      temperature: c.temperature == null ? 0.3 : Number(c.temperature),
      timeoutMs: c.timeoutMs == null ? 60000 : Number(c.timeoutMs),
      // 自定义单价（元/百万 tokens）：null = 用内置官方价
      priceIn: (c.priceIn == null || c.priceIn === '') ? null : Number(c.priceIn),
      priceOut: (c.priceOut == null || c.priceOut === '') ? null : Number(c.priceOut),
      updatedAt: c.updatedAt || ''
    };
  }

  /** 保存/发起请求前校验，返回人话错误 */
  function checkAiConfig(cfg) {
    const c = normalizeAiConfig(cfg);
    const errors = [];
    const warnings = [];
    if (!/^https?:\/\//i.test(c.baseUrl)) errors.push('Base URL 要以 http:// 或 https:// 开头');
    if (!c.model) errors.push('模型名不能为空');
    const isLocal = /^(https?:\/\/)?(127\.0\.0\.1|localhost)(:|\/|$)/i.test(c.baseUrl);
    if (!c.key && !isLocal) errors.push('还没填 API Key');
    if (!isLocal && /_KEY|YOUR_KEY|xxx/i.test(c.key)) errors.push('Key 看起来还是占位符');
    if (/\/chat\/completions$/.test(c.baseUrl)) warnings.push('Base URL 填到 /v1 就行，不用带 /chat/completions');
    if (c.provider === 'ark' && !/^(ep-|doubao-)/.test(c.model)) warnings.push('方舟的模型名一般以 ep-（接入点 ID）或 doubao- 开头');
    return { ok: errors.length === 0, errors: errors, warnings: warnings, config: c };
  }

  /** OpenAI 兼容请求体；opts.stream=true 时让服务端边算边吐（SSE） */
  function aiRequestBody(cfg, messages, opts) {
    const c = normalizeAiConfig(cfg);
    const o = opts || {};
    const body = {
      model: c.model,
      messages: messages || [],
      temperature: Number.isFinite(c.temperature) ? c.temperature : 0.3,
      stream: !!o.stream
    };
    // 流式默认不带 usage，得显式要；DeepSeek/智谱/通义都认这个开关，不认的会忽略
    if (body.stream) body.stream_options = { include_usage: true };
    return body;
  }

  /** 解析 SSE 单条增量：{text, reasoning, done}；兼容 reasoning_content（deepseek-reasoner） */
  function parseAiDelta(json) {
    if (!json || typeof json !== 'object') return { text: '', reasoning: '', done: false };
    const ch = (json.choices && json.choices[0]) || {};
    const d = ch.delta || ch.message || {};
    let text = d.content;
    if (Array.isArray(text)) text = text.map(p => (typeof p === 'string' ? p : (p && p.text) || '')).join('');
    return {
      text: String(text == null ? '' : text),
      reasoning: String(d.reasoning_content == null ? '' : d.reasoning_content),
      done: !!ch.finish_reason,
      usage: json.usage || null
    };
  }

  /** 从接口响应里取正文；兼容 reasoning_content / 数组式 content */
  function parseAiResponse(json) {
    if (!json || typeof json !== 'object') return '';
    const choice = (json.choices && json.choices[0]) || null;
    const msg = choice && (choice.message || choice.delta) || null;
    let text = msg && msg.content;
    if (Array.isArray(text)) text = text.map(p => (typeof p === 'string' ? p : (p && p.text) || '')).join('');
    if (!text && msg && msg.reasoning_content) text = msg.reasoning_content;
    if (!text && typeof json.output_text === 'string') text = json.output_text;
    if (!text && Array.isArray(json.output) && json.output[0] && Array.isArray(json.output[0].content)) {
      text = json.output[0].content.map(p => p.text || '').join('');
    }
    return String(text || '').trim();
  }

  /** 模型偶尔会带 ``` 包裹或"好的，以下是"这类开场，清洗一下 */
  function cleanAiText(text) {
    let t = String(text || '').trim();
    t = t.replace(/^```(?:markdown|md|text)?\s*/i, '').replace(/```\s*$/, '');
    t = t.replace(/^(好的|当然|没问题)[，,。!！]\s*/,'');
    return t.trim();
  }

  /* ---------------- AI 计价（元 / 百万 tokens，按官网公开价） ---------------- */

  /**
   * 单价表：单位是「元 / 百万 tokens」。
   * 只收录能确认的官方价，其它一律返回 null，界面就只显示 token 不猜钱。
   * 用户也可以在设置里自己填单价覆盖。
   */
  const AI_PRICE_TABLE = {
    deepseek: {
      default: { input: 2, cached: 0.2, output: 3, note: 'DeepSeek 官网价：输入 0.2（缓存命中）/ 2（未命中）、输出 3 元每百万 tokens' }
    },
    zhipu: {
      models: {
        'glm-4-flash': { input: 0, cached: 0, output: 0, note: 'GLM-4-Flash 官方免费' }
      }
    },
    ollama: {
      default: { input: 0, cached: 0, output: 0, note: '本地运行，不产生费用' }
    }
  };

  /** 取当前配置对应的单价；返回 null 表示没收录 */
  function aiPrice(cfg) {
    const c = normalizeAiConfig(cfg);
    // 用户自定义单价优先（填了 0 也算填了）
    if (c.priceIn != null || c.priceOut != null) {
      const pin = c.priceIn == null ? 0 : Number(c.priceIn);
      const pout = c.priceOut == null ? 0 : Number(c.priceOut);
      return { input: pin, cached: pin, output: pout, note: '自定义单价', custom: true, currency: 'CNY' };
    }
    const row = AI_PRICE_TABLE[c.provider];
    if (!row) return null;
    const hit = (row.models && row.models[c.model]) || row.default || null;
    if (!hit) return null;
    return Object.assign({ custom: false, currency: 'CNY', model: c.model }, hit);
  }

  /**
   * 按 usage 算钱。DeepSeek 会返回 prompt_cache_hit_tokens / prompt_cache_miss_tokens，
   * 命中部分便宜一个数量级，所以分开算；没有这两个字段就按全部未命中算。
   */
  function aiCost(cfg, usage) {
    const u = usage || {};
    const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);
    const prompt = num(u.prompt_tokens);
    const completion = num(u.completion_tokens);
    let hit = 0;
    if (u.prompt_cache_hit_tokens != null) hit = num(u.prompt_cache_hit_tokens);
    else if (u.prompt_cache_miss_tokens != null) hit = Math.max(0, prompt - num(u.prompt_cache_miss_tokens));
    else if (u.cached_tokens != null) hit = num(u.cached_tokens);
    hit = Math.min(hit, prompt);
    const miss = Math.max(0, prompt - hit);
    const tokens = {
      prompt: prompt,
      completion: completion,
      total: num(u.total_tokens) || (prompt + completion),
      cacheHit: hit,
      cacheMiss: miss
    };
    const price = aiPrice(cfg);
    if (!price) return { tokens: tokens, cost: null, priced: false, currency: 'CNY', price: null };
    const cost = (hit * price.cached + miss * price.input + completion * price.output) / 1e6;
    return {
      tokens: tokens, cost: Math.round(cost * 1e6) / 1e6, priced: true,
      currency: price.currency || 'CNY', price: price
    };
  }

  /** 1200 → 1.2k；不用科学计数法，读着顺 */
  function fmtTokens(n) {
    const v = Number(n) || 0;
    if (v < 1000) return String(v);
    if (v < 100000) return (v / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
    return Math.round(v / 1000) + 'k';
  }

  /** 金额：太小就别显示成一堆 0，直接说不到一分 */
  function fmtCost(c) {
    if (c == null) return '';
    const v = Number(c);
    if (!Number.isFinite(v)) return '';
    if (v === 0) return '免费';
    if (v < 0.0001) return '<¥0.0001';
    if (v < 1) return '¥' + v.toFixed(4);
    return '¥' + v.toFixed(2);
  }

  /* ---------------- 批次 3：洗牌 / 模考分析 ---------------- */

  /** 目标分（卷面 150 分制，默认按 120 分冲） */
  const TARGET_SCORE_DEFAULT = 120;
  /** 超时题判定：超过卷面平均每题用时 SLOW_FACTOR 倍，不低于 SLOW_MIN_SEC 秒，也不高于 SLOW_MAX_SEC 秒 */
  const SLOW_FACTOR = 2;
  const SLOW_MIN_SEC = 90;
  const SLOW_MAX_SEC = 180;

  /**
   * 歧义题：选项里出现"以上都对 / 都不对 / 均正确"这类，选项顺序本身就是答案语义的一部分，
   * 打乱会把"以上都对"变成错误表述，所以整题不洗牌。
   */
  const AMBIGUOUS_RE = /以上(的)?(均|都|全|说法|选项)?(正确|对|错|不对|错误|是)|^(均|都)(正确|不对|错误)|以上(均|都)不|无法确定|无法判断|全部正确|全部错误/;

  function isAmbiguous(q) {
    if (!q) return false;
    if ((q.tags || []).some(t => /歧义/.test(String(t)))) return true;
    if (q.type === 'card' || q.type === 'essay') return false;
    return (q.options || []).some(o => AMBIGUOUS_RE.test(String(o.text || '')));
  }

  /**
   * 打乱选项顺序，并把答案 key 重映射到新顺序上。
   * 返回 { question, shuffled, skipped }；skipped 说明为什么没洗（ambiguous / no-options）。
   */
  function shuffleOptions(q, rand) {
    if (!q || !Array.isArray(q.options) || q.options.length < 2) {
      return { question: q, shuffled: false, skipped: 'no-options' };
    }
    if (isAmbiguous(q)) return { question: q, shuffled: false, skipped: 'ambiguous' };
    const keys = q.options.map(o => o.key);
    const order = shuffle(q.options, rand);
    const same = order.every((o, i) => o === q.options[i]);
    const options = order.map((o, i) => ({ key: keys[i], text: o.text }));
    const answer = (q.answer || []).map(k => {
      const pos = order.findIndex(o => o.key === k);
      return pos >= 0 ? keys[pos] : k;
    }).sort();
    return {
      question: Object.assign({}, q, { options: options, answer: answer, optionsShuffled: true }),
      shuffled: !same,
      skipped: ''
    };
  }

  /**
   * 模考分析：分科目 / 分章节得分、超时题、与目标分的差距。
   * @param {object} record 考试成绩记录（detail 里可选 ms）
   * @param {Array} questions 题库
   * @param {object} opts {targetScore}
   */
  function examAnalysis(record, questions, opts) {
    const r = record || {};
    const o = opts || {};
    const qmap = new Map((questions || []).map(q => [q.id, q]));
    const detail = Array.isArray(r.detail) ? r.detail : [];
    const target = Number(o.targetScore || r.targetScore || TARGET_SCORE_DEFAULT) || TARGET_SCORE_DEFAULT;
    const count = detail.length;
    const avgSec = count ? Math.round((r.usedSec || 0) / count) : 0;
    const slowThreshold = Math.max(SLOW_MIN_SEC, Math.min(SLOW_MAX_SEC, avgSec * SLOW_FACTOR));

    const byChapter = {};
    const slow = [];
    const blank = [];
    detail.forEach(d => {
      const q = qmap.get(d.qid);
      if (!q) return;
      const key = q.subject + '|' + q.chapter;
      if (!byChapter[key]) byChapter[key] = { subject: q.subject, chapter: q.chapter, score: 0, max: 0, right: 0, count: 0 };
      const c = byChapter[key];
      c.score += Number(d.gained || 0);
      c.max += Number(d.score || 0);
      c.count += 1;
      if (d.status === 'correct') c.right += 1;
      if (d.status === 'blank') blank.push({ qid: q.id, subject: q.subject, score: d.score });
      const ms = Number(d.ms || 0);
      if (ms > 0 && ms / 1000 > slowThreshold) {
        slow.push({ qid: q.id, subject: q.subject, chapter: q.chapter, sec: Math.round(ms / 1000), ratio: Math.round((ms / 1000 / Math.max(1, avgSec)) * 10) / 10, status: d.status });
      }
    });

    const chapters = Object.keys(byChapter).map(k => byChapter[k]).map(c => Object.assign(c, {
      rate: c.max ? c.score / c.max : 0,
      gap: Math.round((c.max ? c.max * (1 - c.score / c.max) : 0) * 10) / 10
    })).sort((a, b) => b.gap - a.gap || b.max - a.max);

    slow.sort((a, b) => b.sec - a.sec);

    const total = Number(r.totalScore || 0);
    const max = Number(r.maxScore || 0);
    const diff = total - target;
    return {
      byChapter: chapters,
      slow: slow.slice(0, 10),
      slowThreshold: slowThreshold,
      blank: blank,
      avgSec: avgSec,
      target: {
        score: target,
        total: total,
        diff: Math.round(diff * 10) / 10,
        reached: diff >= 0,
        rate: max ? total / max : 0,
        needRate: max ? Math.min(1, target / max) : 0
      }
    };
  }

  /** 掌握度建议值：给用户一个直观的"掌握率" */
  function masteryRate(state) {
    const s = ensureState(state);
    const ids = Object.keys(s.wrong);
    if (!ids.length) return 1;
    const done = ids.filter(id => (s.wrong[id].mastered || 0) === 2).length;
    return done / ids.length;
  }

  /* ---------------- 题库包（批次 8：manifest + items + groups + assets） ---------------- */

  const PACK_SCHEMA = 1;

  /** 名字 → 稳定的包 id（中文保留，符号转连字符） */
  function slugify(str) {
    const t = String(str == null ? '' : str).trim().toLowerCase();
    const s = t.replace(/[^\w\u4e00-\u9fff]+/g, '-').replace(/^-+|-+$/g, '');
    return s || ('pack-' + hash(t));
  }

  /** 包清单：缺字段全部给默认值，保证每份包都有 id / 名称 / 版本 */
  function normalizeManifest(raw, ctx) {
    const m = (raw && typeof raw === 'object') ? raw : {};
    const c = ctx || {};
    const name = String(m.name || m.title || c.name || '未命名题库').trim() || '未命名题库';
    const version = String(m.version != null && String(m.version).trim() !== '' ? m.version : '1').trim();
    return {
      schemaVersion: PACK_SCHEMA,
      id: slugify(m.id || c.id || name),
      name: name,
      version: version,
      subject: String(m.subject || c.subject || '').trim(),
      scene: String(m.scene || c.scene || '').trim(),   // 题库包可声明属于哪个场景
      author: String(m.author || '').trim(),
      description: String(m.description || m.desc || c.description || '').trim(),
      tags: Array.isArray(m.tags) ? m.tags.map(String) : String(m.tags || '').split(/[,，\s]+/).filter(Boolean),
      bankVersion: String(m.bankVersion || m.bank_version || '').trim(),
      createdAt: String(m.createdAt || m.created_at || nowISO()),
      updatedAt: nowISO(),
      source: String(c.source || m.source || '').trim()
    };
  }

  /** 包里的 items + groups → 归一化题目；材料按 groupId 拼到题干前面 */
  function packToQuestions(items, manifest, groups) {
    const man = normalizeManifest(manifest || {});
    const gmap = {};
    (Array.isArray(groups) ? groups : []).forEach(g => {
      if (!g || typeof g !== 'object') return;
      const gid = String(g.id || g.key || '').trim();
      if (!gid) return;
      const material = String(g.material || g.title || g.text || '').trim();
      if (material) gmap[gid] = material;
    });
    const questions = [], errors = [];
    (Array.isArray(items) ? items : []).forEach((raw, i) => {
      if (!raw || typeof raw !== 'object') { errors.push('第 ' + (i + 1) + ' 题：不是对象'); return; }
      const src = Object.assign({}, raw);
      const gid = String(src.groupId || src.group || '').trim();
      const material = gid && gmap[gid] ? gmap[gid] : String(src.material || '').trim();
      if (material && String(src.stem || '').indexOf(material.slice(0, 12)) < 0) {
        src.stem = '【材料】' + material + '\n\n' + String(src.stem || '');
      }
      if (!src.subject && man.subject) src.subject = man.subject;
      const res = normalizeQuestion(src, { bankId: man.id });
      if (!res.question) { errors.push('第 ' + (i + 1) + ' 题：' + res.errors.join('；')); return; }
      res.question.packId = man.id;
      res.question.groupId = gid || res.question.groupId || '';
      res.question.scene = man.scene || sceneOfSubject(res.question.subject);
      questions.push(res.question);
    });
    return { questions: questions, errors: errors };
  }

  /* ---------------- Markdown 题库 ---------------- */

  const MD_OPT_RE = /^\s*(?:[-*]\s*)?\(?([A-Fa-f])\)?\s*[.、．:：)）]\s*(.+)$/;

  /** Markdown 单块 → 一道题；识别 @科目：/答案：/解析：/A. 选项 这些行 */
  function mdBlockToQuestion(block, ctx) {
    const c = ctx || {};
    const head = String((block && block.head) || '');
    const meta = {
      subject: c.subject || '', chapter: c.chapter || '', type: '',
      difficulty: c.difficulty || '', score: c.score || '', tags: []
    };
    const headType = head.match(/【(单选|多选|判断|填空|综合|简答|计算|记忆卡)】|\[(单选|多选|判断|填空|综合|简答|计算|记忆卡)\]/);
    if (headType) meta.type = headType[1] || headType[2];
    const stemLines = [], options = [], expl = [];
    let answer = '', mode = 'stem';
    (block.lines || []).forEach(rawLine => {
      const line = String(rawLine).replace(/\s+$/, '');
      if (!line.trim()) { if (mode === 'stem' && stemLines.length) stemLines.push(''); return; }
      const km = line.match(/^\s*[@【\[]?\s*(科目|学科|章节|章|题型|类型|难度|分值|标签|考点|答案|正确答案|参考答案|正解|解析|分析|详解)\s*[】\]]?\s*[:：]\s*(.*)$/);
      if (km) {
        const k = km[1], v = km[2].trim();
        if (/^(答案|正确答案|正解|参考答案)$/.test(k)) { answer = v; mode = 'answer'; return; }
        if (/^(解析|分析|详解)$/.test(k)) { mode = 'expl'; if (v) expl.push(v); return; }
        if (/^(科目|学科)$/.test(k)) { meta.subject = v; return; }
        if (/^(章节|章)$/.test(k)) { meta.chapter = v; return; }
        if (/^(题型|类型)$/.test(k)) { meta.type = v; return; }
        if (k === '难度') { meta.difficulty = v; return; }
        if (k === '分值') { meta.score = v; return; }
        if (/^(标签|考点)$/.test(k)) { meta.tags = v.split(/[,，、\s]+/).filter(Boolean); return; }
      }
      const opt = line.match(MD_OPT_RE);
      if (opt && (mode === 'stem' || mode === 'opt')) {
        options.push({ key: opt[1].toUpperCase(), text: opt[2].trim() });
        mode = 'opt';
        return;
      }
      if (mode === 'expl') { expl.push(line); return; }
      if (mode === 'answer') { if (!answer) answer = line.trim(); else expl.push(line); return; }
      stemLines.push(line);
    });

    const stem = stemLines.join('\n').trim() || String(head || '')
      .replace(/^\s*\d+\s*[.、)）]\s*/, '')
      .replace(/【[^】]*】|\[[^\]]*\]/g, '')
      .trim();
    const explanation = expl.join('\n').trim();
    const letters = answer.replace(/[^A-Fa-f]/g, '');
    let type = meta.type ? normalizeType(meta.type) : '';
    if (!type) type = options.length ? (letters.length > 1 ? 'multiple' : 'single') : 'essay';
    const raw = {
      subject: meta.subject, chapter: meta.chapter, type: type, stem: stem,
      options: options, difficulty: meta.difficulty, score: meta.score, tags: meta.tags
    };
    if (type === 'single' || type === 'multiple' || type === 'judge') raw.answer = answer || letters;
    else raw.answerText = answer || explanation;
    raw.explanation = explanation;
    return normalizeQuestion(raw, {});
  }

  /** Markdown 题库：按 ## / ### 标题切题，没有标题就整篇当一题 */
  function parseMarkdownBank(text, ctx) {
    const questions = [], errors = [];
    const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
    const blocks = [];
    let cur = null;
    lines.forEach(l => {
      if (/^\s*#{1,4}\s+\S/.test(l)) {
        cur = { head: l.replace(/^\s*#{1,4}\s+/, '').trim(), lines: [] };
        blocks.push(cur);
        return;
      }
      if (!cur) { cur = { head: '', lines: [] }; blocks.push(cur); }
      cur.lines.push(l);
    });
    if (!blocks.length) return { questions: [], errors: ['内容为空'] };
    blocks.forEach((b, i) => {
      // 只有标题、下面什么都没有的块按“文档标题”跳过
      if ((b.lines || []).every(l => !String(l).trim())) return;
      const res = mdBlockToQuestion(b, ctx);
      if (res && res.question) questions.push(res.question);
      else errors.push('第 ' + (i + 1) + ' 段：' + ((res && res.errors) || ['无法解析']).join('；'));
    });
    if (!questions.length && !errors.length) errors.push('没有解析出题目，检查一下格式');
    return { questions: questions, errors: errors };
  }

  /** 猜格式：JSON / Markdown / CSV */
  function detectFormat(text, name) {
    const s = String(text || '').trim();
    const n = String(name || '').toLowerCase();
    if (/\.md$|\.markdown$/.test(n)) return 'markdown';
    if (/\.csv$/.test(n)) return 'csv';
    if (s[0] === '{' || s[0] === '[') return 'json';
    if (/^#{1,4}\s+\S/m.test(s) || /(^|\n)\s*(答案|解析)\s*[:：]/.test(s)) return 'markdown';
    if (s.indexOf(',') > 0 && /\n/.test(s)) return 'csv';
    return 'json';
  }

  /** 文件名 → 包名：去掉扩展名，"我的题库.md" → "我的题库" */
  function stripExt(name) {
    return String(name || '').replace(/\.(json|csv|md|markdown|txt)$/i, '').trim();
  }

  /**
   * 统一入口：一段文本 → 题库包（兼容旧题库 / Markdown / CSV）
   * @returns {{kind, manifest, groups, questions, errors, warnings}}
   */
  function parsePack(text, ctx) {
    const c = Object.assign({}, ctx || {});
    c.name = stripExt(c.name) || c.name;
    const s = String(text || '').trim();
    const out = { kind: 'unknown', manifest: null, groups: [], questions: [], errors: [], warnings: [] };
    if (!s) { out.errors.push('内容为空'); return out; }

    if (s[0] !== '{' && s[0] !== '[') {
      if (detectFormat(s, c.name) === 'csv') {
        const r = csvToQuestions(s);
        out.kind = 'csv';
        out.manifest = normalizeManifest({ name: c.name, subject: c.subject }, c);
        out.questions = r.questions.map(q => Object.assign(q, { packId: out.manifest.id }));
        out.errors = r.errors;
        return out;
      }
      const md = parseMarkdownBank(s, c);
      out.kind = 'markdown';
      out.manifest = normalizeManifest({ name: c.name, subject: c.subject }, c);
      out.questions = md.questions.map(q => Object.assign(q, { packId: out.manifest.id }));
      out.errors = md.errors;
      return out;
    }

    let data;
    try { data = JSON.parse(s); } catch (e) { out.errors.push('JSON 格式错误：' + e.message); return out; }
    const isPack = data && typeof data === 'object' && !Array.isArray(data) && (data.manifest || data.items);
    if (isPack) {
      out.kind = 'pack';
      out.manifest = normalizeManifest(data.manifest || {}, c);
      out.groups = Array.isArray(data.groups) ? data.groups : [];
      const r = packToQuestions(data.items || [], out.manifest, out.groups);
      out.questions = r.questions;
      out.errors = out.errors.concat(r.errors);
      if (!out.questions.length && !r.errors.length) out.errors.push('包里没有题目（items 为空）');
      return out;
    }
    out.kind = 'legacy';
    out.manifest = normalizeManifest({ name: c.name, subject: c.subject }, c);
    const legacy = parseBankText(s);
    out.questions = legacy.questions.map(q => Object.assign(q, { packId: out.manifest.id }));
    out.errors = legacy.errors;
    return out;
  }

  /** 包概览：题数、科目分布、题型分布 */
  function packStats(questions) {
    const subs = {}, types = {};
    (questions || []).forEach(q => {
      subs[q.subject] = (subs[q.subject] || 0) + 1;
      types[q.type] = (types[q.type] || 0) + 1;
    });
    return { total: (questions || []).length, subjects: subs, types: types };
  }

  return {
    SUBJECTS, SUBJECT_NAMES, TYPE_LABELS, BOX_INTERVALS, CHECK_INTERVAL, REASONS, REASON_LABEL,
    SCHEMA_VERSION, DEFAULT_SCENE, DEFAULT_BANK, PACK_SCHEMA,
    SCENES, SCENE_MAP, sceneById, sceneOfSubject, questionScene, filterByScene, sceneSubjects,
    dateStr, nowISO, hash, shuffle, subjectMeta, normalizeType,
    normalizeOptions, normalizeAnswer, normalizeQuestion,
    parseCSV, csvToQuestions, parseBankText,
    slugify, normalizeManifest, packToQuestions, parseMarkdownBank, mdBlockToQuestion, detectFormat, parsePack, packStats, stripExt,
    pickQuestions, buildPaper, judge, sameSet,
    ensureState, migrateState, nextDue, applyAnswer, computeStats, masteryRate, mulberry32,
    applySignal, setReason, markMastered, forgetQuestion, dueDiff, reviewQueue, chapterStats, pickSupplement, reasonStats,
    AI_PROVIDERS, AI_PROVIDER_MAP, AI_MODES, AI_MODE_MAP, AI_SYSTEM_PROMPT,
    aiClip, questionToText, buildAiMessages, normalizeAiConfig, checkAiConfig,
    aiRequestBody, parseAiDelta, parseAiResponse, cleanAiText,
    AI_PRICE_TABLE, aiPrice, aiCost, fmtTokens, fmtCost,
    TARGET_SCORE_DEFAULT, SLOW_FACTOR, SLOW_MIN_SEC, SLOW_MAX_SEC, isAmbiguous, shuffleOptions, examAnalysis
  };
});

