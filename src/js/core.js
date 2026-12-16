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
    return SUBJECTS.find(s => s.name === name) || { name: name || '未分类', code: 'XX', color: '#94a3b8', score: 0, objective: 0 };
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

    const take = (pool, subject, n, type) => {
      const cand = shuffle(pool.filter(q => q.subject === subject && !used.has(q.id)), rnd).slice(0, n);
      cand.forEach(q => { used.add(q.id); items.push({ qid: q.id, score: type === 'essay' ? q.score : c.objectiveScore, type: q.type }); });
      return cand.length;
    };

    let objectiveTotal = 0;
    SUBJECT_NAMES.forEach(name => {
      const want = c.ratio && c.ratio[name] != null ? Number(c.ratio[name]) : 0;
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
      SUBJECT_NAMES.forEach(name => {
        const want = c.essayRatio && c.essayRatio[name] != null ? Number(c.essayRatio[name]) : 0;
        if (!want) return;
        const got = take(essayPool, name, want, 'essay');
        if (got < want) warnings.push(name + ' 综合应用题不足：需要 ' + want + ' 题，实际 ' + got + ' 题');
      });
    }

    // 排序：客观题在前（按科目顺序），主观题在后
    const order = new Map(SUBJECT_NAMES.map((n, i) => [n, i]));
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
      reviewCheck: true
    }, s.settings || {});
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
    const answered = Object.keys(s.progress);

    let attempts = 0, correct = 0;
    const bySubject = {};
    SUBJECT_NAMES.forEach(n => { bySubject[n] = { name: n, answered: 0, attempts: 0, correct: 0, total: 0 }; });
    (questions || []).forEach(q => {
      if (!bySubject[q.subject]) bySubject[q.subject] = { name: q.subject, answered: 0, attempts: 0, correct: 0, total: 0 };
      bySubject[q.subject].total += 1;
    });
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

    const wrongIds = Object.keys(s.wrong);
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
    Object.keys(s.progress).forEach(id => {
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

  /** 掌握度建议值：给用户一个直观的"掌握率" */
  function masteryRate(state) {
    const s = ensureState(state);
    const ids = Object.keys(s.wrong);
    if (!ids.length) return 1;
    const done = ids.filter(id => (s.wrong[id].mastered || 0) === 2).length;
    return done / ids.length;
  }

  return {
    SUBJECTS, SUBJECT_NAMES, TYPE_LABELS, BOX_INTERVALS, CHECK_INTERVAL, REASONS, REASON_LABEL,
    SCHEMA_VERSION, DEFAULT_SCENE, DEFAULT_BANK,
    dateStr, nowISO, hash, shuffle, subjectMeta, normalizeType,
    normalizeOptions, normalizeAnswer, normalizeQuestion,
    parseCSV, csvToQuestions, parseBankText,
    pickQuestions, buildPaper, judge, sameSet,
    ensureState, migrateState, nextDue, applyAnswer, computeStats, masteryRate, mulberry32,
    applySignal, setReason, markMastered, dueDiff, reviewQueue, chapterStats, pickSupplement, reasonStats
  };
});
