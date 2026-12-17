/* 逻辑层单元测试：node tests/core.test.js */
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const C = require('../src/js/core.js');

let passed = 0;
function t(name, fn) {
  try { fn(); passed++; console.log('  ✓ ' + name); }
  catch (e) { console.log('  ✗ ' + name + '\n    ' + e.message); process.exitCode = 1; }
}

console.log('\n[1] 题库文件解析');
const realBank = path.join(__dirname, '..', 'bank');
const fixtureBank = path.join(__dirname, 'fixtures', 'bank');
// 仓库里不放真实题库（体积 + 版权，见 README）：有 bank/ 就用真实题库跑全量，
// 没有就用 tests/fixtures/bank 里手写的 13 道小题，CI 上走这条
const bankDir = fs.existsSync(realBank) ? realBank : fixtureBank;
const usingFixture = bankDir === fixtureBank;
const all = [];
{
  fs.readdirSync(bankDir).filter(f => f.endsWith('.json')).forEach(f => {
    const text = fs.readFileSync(path.join(bankDir, f), 'utf8');
    const r = C.parseBankText(text);
    t(f + ' 解析无错误', () => assert.deepStrictEqual(r.errors, []));
    t(f + ' 题目数量正确', () => assert.ok(r.questions.length >= 3, '期望≥3，实际' + r.questions.length));
    all.push(...r.questions);
  });
  console.log('  合计题目：' + all.length + '（客观题 ' + all.filter(q => q.type !== 'essay').length + '，主观题 ' + all.filter(q => q.type === 'essay').length + '）' +
    (usingFixture ? ' —— 用的是 tests/fixtures 手写小题库' : ''));
}

t('题目 ID 稳定（同题干两次解析相同）', () => {
  const file = path.join(bankDir, '数据结构.json');
  if (!fs.existsSync(file)) return;
  const a = C.parseBankText(fs.readFileSync(file, 'utf8')).questions;
  const b = C.parseBankText(fs.readFileSync(file, 'utf8')).questions;
  assert.deepStrictEqual(a.map(q => q.id), b.map(q => q.id));
});
t('解析出的每道题答案合法', () => {
  all.forEach(q => {
    if (q.type === 'essay') { assert.ok(q.answerText.length > 0, q.stem.slice(0, 20)); return; }
    assert.ok(q.answer.length > 0, '无答案：' + q.stem.slice(0, 20));
    const keys = q.options.map(o => o.key);
    q.answer.forEach(k => assert.ok(keys.includes(k), '答案不在选项中：' + q.stem.slice(0, 20)));
    assert.ok(q.options.length >= 2);
  });
});

console.log('\n[2] 输入格式兼容');
t('选项写成对象 {A,B,C,D}', () => {
  const r = C.normalizeQuestion({ stem: 'x', subject: '操作系统', options: { A: '甲', B: '乙' }, answer: 'B' });
  assert.strictEqual(r.question.options[1].text, '乙');
  assert.deepStrictEqual(r.question.answer, ['B']);
});
t('多选答案 "ABD" 与 "A,B,D" 等价', () => {
  assert.deepStrictEqual(C.normalizeAnswer('ABD').answer, ['A', 'B', 'D']);
  assert.deepStrictEqual(C.normalizeAnswer('A,B,D').answer, ['A', 'B', 'D']);
  assert.deepStrictEqual(C.normalizeAnswer(['a', 'b']).answer, ['A', 'B']);
});
t('缺题干 / 缺答案 会被拒绝', () => {
  assert.strictEqual(C.normalizeQuestion({ subject: '操作系统' }).question, null);
  assert.strictEqual(C.normalizeQuestion({ stem: 's', subject: '操作系统', options: ['a', 'b'], answer: '' }).question, null);
});
t('答案越界会被拒绝', () => {
  const r = C.normalizeQuestion({ stem: 's', subject: '操作系统', options: ['a', 'b'], answer: 'D' });
  assert.strictEqual(r.question, null);
  assert.ok(/不在选项范围内/.test(r.errors.join()));
});
t('归一化是幂等的（主进程二次处理不会丢主观题）', () => {
  const once = C.parseBankText(fs.readFileSync(path.join(bankDir, '操作系统.json'), 'utf8')).questions;
  const twice = once.map(q => C.normalizeQuestion(q));
  assert.strictEqual(twice.filter(r => !r.question).length, 0, '二次归一化不应报错');
  assert.deepStrictEqual(twice.map(r => r.question.id), once.map(q => q.id));
  const essay = twice.find(r => r.question.type === 'essay').question;
  assert.ok(essay.answerText.length > 20);
});
t('未填科目归入「未分类」', () => {
  const r = C.normalizeQuestion({ stem: 's', options: ['a', 'b'], answer: 'A' });
  assert.strictEqual(r.question.subject, '未分类');
});
t('主观题无需选项，但必须有参考答案', () => {
  assert.strictEqual(C.normalizeQuestion({ stem: 's', subject: '操作系统', type: '主观' }).question, null);
  assert.ok(C.normalizeQuestion({ stem: 's', subject: '操作系统', type: '主观', answer: '要点一…' }).question);
});

console.log('\n[3] CSV 解析');
const csv = '科目,章节,题型,题干,选项A,选项B,选项C,选项D,答案,解析,难度,分值,标签\n' +
  '数据结构,栈和队列,单选,"含,逗号的题干",甲,乙,丙,丁,B,"解析里也有,逗号",2,2,"栈"\n' +
  '操作系统,死锁,主观,简述死锁条件,,,,,要点若干,3,10,\n' +
  '计算机网络,传输层,单选,坏题（缺答案）,甲,乙,,,,\n';
const csvRes = C.parseBankText(csv);
t('CSV 正确解析 2 题、报错 1 行', () => {
  assert.strictEqual(csvRes.questions.length, 2);
  assert.strictEqual(csvRes.errors.length, 1);
});
t('CSV 引号内逗号不被切断', () => {
  const q = csvRes.questions[0];
  assert.strictEqual(q.stem, '含,逗号的题干');
  assert.strictEqual(q.explanation, '解析里也有,逗号');
  assert.strictEqual(q.options.length, 4);
  assert.deepStrictEqual(q.answer, ['B']);
});
t('CSV 主观题答案落到参考答案', () => {
  assert.strictEqual(csvRes.questions[1].type, 'essay');
  assert.strictEqual(csvRes.questions[1].answerText, '要点若干');
});

console.log('\n[4] 判分');
const qSingle = all.find(q => q.type === 'single');
t('单选答对得满分', () => {
  assert.deepStrictEqual(C.judge(qSingle, { choice: qSingle.answer }).status, 'correct');
  assert.strictEqual(C.judge(qSingle, { choice: qSingle.answer }, 2).gained, 2);
});
t('单选答错 / 未答', () => {
  const wrong = qSingle.options.map(o => o.key).find(k => !qSingle.answer.includes(k));
  assert.strictEqual(C.judge(qSingle, { choice: [wrong] }).status, 'wrong');
  assert.strictEqual(C.judge(qSingle, { choice: [] }).status, 'blank');
  assert.strictEqual(C.judge(qSingle, {}).gained, 0);
});
t('多选必须完全一致（少选算错）', () => {
  const m = { type: 'multiple', answer: ['A', 'B'], score: 2 };
  assert.strictEqual(C.judge(m, { choice: ['A', 'B'] }).status, 'correct');
  assert.strictEqual(C.judge(m, { choice: ['B', 'A'] }).status, 'correct');
  assert.strictEqual(C.judge(m, { choice: ['A'] }).status, 'wrong');
  assert.strictEqual(C.judge(m, { choice: ['A', 'B', 'C'] }).status, 'wrong');
});
t('主观题按自评比例给分', () => {
  const e = { type: 'essay', answer: [], score: 10 };
  assert.strictEqual(C.judge(e, { self: 1 }).gained, 10);
  assert.strictEqual(C.judge(e, { self: 0.5 }).gained, 5);
  assert.strictEqual(C.judge(e, { self: 0 }).status, 'wrong');
});

console.log('\n[5] 组卷');
t('按 408 配比组卷 40 题客观 + 7 题主观', () => {
  const rich = [];
  C.SUBJECT_NAMES.forEach((s, si) => {
    for (let i = 0; i < 30; i++) {
      rich.push({ id: s + i, subject: s, chapter: 'c', type: 'single', stem: 'q' + i, options: [{ key: 'A', text: 'a' }, { key: 'B', text: 'b' }], answer: ['A'], score: 2, difficulty: 1, tags: [] });
    }
    for (let i = 0; i < 5; i++) {
      rich.push({ id: s + 'E' + i, subject: s, chapter: 'c', type: 'essay', stem: 'e' + i, options: [], answer: [], answerText: '参考', score: 10, difficulty: 3, tags: [] });
    }
  });
  const paper = C.buildPaper(rich, { seed: 42 });
  const obj = paper.items.filter(it => it.type !== 'essay');
  const essay = paper.items.filter(it => it.type === 'essay');
  assert.strictEqual(obj.length, 40);
  assert.strictEqual(essay.length, 7);
  assert.strictEqual(paper.maxScore, 40 * 2 + 4 * 0 + essay.reduce((s, it) => s + it.score, 0));
  assert.deepStrictEqual(paper.warnings, []);
  const cnt = {};
  obj.forEach(it => { const q = rich.find(x => x.id === it.qid); cnt[q.subject] = (cnt[q.subject] || 0) + 1; });
  assert.deepStrictEqual(cnt, { '数据结构': 11, '计算机组成原理': 11, '操作系统': 10, '计算机网络': 8 });
});
t('题库不足时给出警告并回填', () => {
  // 用一份固定的小题库，别依赖仓库里的题库规模（题库会更新）
  const small = [
    { id: 's1', subject: '数据结构', chapter: 'c', type: 'single', stem: 'q1', options: [{ key: 'A', text: 'a' }, { key: 'B', text: 'b' }], answer: ['A'], score: 2 },
    { id: 's2', subject: '操作系统', chapter: 'c', type: 'single', stem: 'q2', options: [{ key: 'A', text: 'a' }, { key: 'B', text: 'b' }], answer: ['B'], score: 2 }
  ];
  const paper = C.buildPaper(small, { includeEssay: false, seed: 7 });
  assert.ok(paper.warnings.length > 0);
  assert.strictEqual(paper.items.length, small.length);
});
t('同一 seed 组卷结果可复现', () => {
  const a = C.buildPaper(all, { seed: 99 }).items.map(i => i.qid).join();
  const b = C.buildPaper(all, { seed: 99 }).items.map(i => i.qid).join();
  assert.strictEqual(a, b);
});
t('组卷不重复取同一题', () => {
  const ids = C.buildPaper(all, { seed: 5 }).items.map(i => i.qid);
  assert.strictEqual(new Set(ids).size, ids.length);
});

console.log('\n[6] 作答记录与统计');
t('答错入错题本、连对两次标记已掌握', () => {
  let st = C.ensureState({});
  const q = qSingle;
  const wrongKey = q.options.map(o => o.key).find(k => !q.answer.includes(k));
  let out = C.applyAnswer(st, q, { choice: [wrongKey] }, 2);
  st = out.state;
  assert.strictEqual(out.result.status, 'wrong');
  assert.ok(st.wrong[q.id], '应进入错题本');
  assert.strictEqual(st.wrong[q.id].wrongCount, 1);
  out = C.applyAnswer(st, q, { choice: q.answer }, 2); st = out.state;
  assert.strictEqual(st.wrong[q.id].mastered, 0, '只对一次还不算掌握');
  out = C.applyAnswer(st, q, { choice: q.answer }, 2); st = out.state;
  assert.strictEqual(st.wrong[q.id].mastered, 2, '连对两次应标记掌握');
  assert.strictEqual(st.progress[q.id].attempts, 3);
});
t('统计：正确率、覆盖率、每日计数', () => {
  let st = C.ensureState({});
  const qs = all.filter(q => q.type !== 'essay').slice(0, 4);
  qs.forEach((q, i) => {
    const resp = i % 2 === 0 ? { choice: q.answer } : { choice: [q.options.map(o => o.key).find(k => !q.answer.includes(k))] };
    st = C.applyAnswer(st, q, resp, 2).state;
  });
  const s = C.computeStats(st, all);
  assert.strictEqual(s.attempts, 4);
  assert.strictEqual(s.correct, 2);
  assert.strictEqual(s.accuracy, 0.5);
  assert.strictEqual(s.todayCount, 4);
  assert.strictEqual(s.answeredUnique, 4);
  assert.strictEqual(s.wrongCount, 2);
  assert.ok(s.coverRate > 0 && s.coverRate < 0.5);
  assert.strictEqual(s.last14.length, 14);
  assert.strictEqual(s.last14[13].count, 4);
  assert.strictEqual(s.streak, 1);
});
t('空数据不崩（正确率 0、连续 0 天）', () => {
  const s = C.computeStats(C.ensureState({}), all);
  assert.strictEqual(s.attempts, 0);
  assert.strictEqual(s.accuracy, 0);
  assert.strictEqual(s.streak, 0);
  assert.strictEqual(s.totalQuestions, all.length);
  assert.strictEqual(s.bySubject.length >= 4, true);
});

console.log('\n[7] 题库抽题');
t('按科目+章节过滤', () => {
  const list = C.pickQuestions(all, { subjects: ['计算机网络'], chapters: ['计算机网络|传输层'], count: 10 });
  assert.ok(list.length > 0);
  list.forEach(q => { assert.strictEqual(q.subject, '计算机网络'); assert.strictEqual(q.chapter, '传输层'); });
});
t('count 超出池子时取全部', () => {
  const pool = C.pickQuestions(all, { subjects: ['操作系统'], count: 0 });
  assert.strictEqual(pool.length, all.filter(q => q.subject === '操作系统').length);
});

console.log('\n' + (process.exitCode ? '存在失败用例' : '全部通过：' + passed + ' 项'));
