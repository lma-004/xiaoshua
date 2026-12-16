/* tests/migrate.test.js —— 批次 0：数据迁移与作答记录口径的回归测试 */
const assert = require('node:assert');
const Core = require('../src/js/core.js');

let pass = 0, fail = 0;
function t(name, fn) {
  try { fn(); pass++; console.log('  ✓ ' + name); }
  catch (e) { fail++; console.log('  ✗ ' + name + '\n    ' + e.message); }
}

const Q = {
  id: 'T2019-01', subject: '数据结构', chapter: '线性表', type: 'single',
  options: [{ key: 'A', text: '1' }, { key: 'B', text: '2' }],
  answer: ['B'], answerText: 'B', score: 2
};

console.log('\n[schema]');

t('ensureState 补齐 v2 字段', () => {
  const s = Core.ensureState({});
  assert.equal(s.version, 2);
  assert.equal(s.scene, 'kaoyan');
  assert.equal(s.meta.seq, 0);
});

t('v1 旧数据迁移出明细与熟练度', () => {
  const v1 = {
    version: 1,
    progress: {
      'T2019-01': { attempts: 3, correct: 1, wrong: 2, streak: 1, firstAt: '2026-11-01T10:00:00.000Z', lastAt: '2026-11-05T10:00:00.000Z', subject: '数据结构' }
    },
    wrong: { 'T2019-01': { addedAt: '2026-11-01T10:00:00.000Z', wrongCount: 2, mastered: 0 } },
    daily: { '2026-11-01': { count: 1, correct: 0, objective: 1 } }
  };
  const s = Core.migrateState(v1);
  const p = s.progress['T2019-01'];
  assert.equal(s.version, 2);
  assert.equal(s.meta.migratedFrom, 1);
  assert.equal(p.attempts, 3, '计数不能丢');
  assert.ok(Array.isArray(p.log) && p.log.length === 3, '明细条数应与作答次数一致');
  assert.equal(p.firstCorrect, false, '错过就不算首答正确');
  assert.equal(p.mastery, 0);
  assert.equal(p.due, null);
  assert.deepEqual(p.tags, []);
  assert.equal(s.wrong['T2019-01'].wrongCount, 2, '错题本数据必须保留');
  assert.equal(s.daily['2026-11-01'].count, 1, '每日记录必须保留');
});

t('迁移幂等：重复执行结果一致', () => {
  const v1 = { version: 1, progress: { 'T2019-01': { attempts: 2, correct: 2, wrong: 0, streak: 2, firstAt: '2026-11-01T10:00:00.000Z' } } };
  const a = Core.migrateState(v1);
  const snapshot = JSON.parse(JSON.stringify(a));
  const b = Core.migrateState(snapshot);
  const c = Core.migrateState(JSON.parse(JSON.stringify(b)));
  // updatedAt 每次会刷新，比较其余字段
  delete b.updatedAt; delete c.updatedAt;
  assert.deepEqual(b, c);
  assert.equal(b.progress['T2019-01'].log.length, 2);
});

console.log('\n[作答口径]');

t('首次答错：firstCorrect=false，熟练度停在 0 层', () => {
  let s = Core.migrateState({});
  const out = Core.applyAnswer(s, Q, { choice: ['A'] }, 2, '2026-12-16T09:00:00.000Z');
  const p = out.state.progress[Q.id];
  assert.equal(out.result.status, 'wrong');
  assert.equal(p.firstCorrect, false);
  assert.equal(p.mastery, 0);
  assert.equal(p.attempts, 1);
  assert.equal(p.log.length, 1);
  assert.equal(p.log[0].choice.join(''), 'A');
  assert.equal(p.due, Core.dateStr(new Date('2026-12-16T09:00:00.000Z'), 1), '答错后 1 天再复习');
});

t('二刷答对不改变首答结论，熟练度升层', () => {
  let s = Core.migrateState({});
  s = Core.applyAnswer(s, Q, { choice: ['A'] }, 2, '2026-12-16T09:00:00.000Z').state;
  const out = Core.applyAnswer(s, Q, { choice: ['B'] }, 2, '2026-12-17T09:00:00.000Z');
  const p = out.state.progress[Q.id];
  assert.equal(out.result.status, 'correct');
  assert.equal(p.firstCorrect, false, '首答仍然记为错');
  assert.equal(p.mastery, 1);
  assert.equal(p.attempts, 2);
  assert.equal(p.log.length, 2, '两次作答都要留明细');
  assert.equal(p.due, Core.dateStr(new Date('2026-12-17T09:00:00.000Z'), 2));
});

t('明细最多保留 50 条', () => {
  let s = Core.migrateState({});
  for (let i = 0; i < 60; i++) {
    s = Core.applyAnswer(s, Q, { choice: ['B'] }, 2, new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString()).state;
  }
  assert.equal(s.progress[Q.id].attempts, 60);
  assert.equal(s.progress[Q.id].log.length, 50);
});

t('统计给出首答正确率', () => {
  let s = Core.migrateState({});
  s = Core.applyAnswer(s, Q, { choice: ['A'] }, 2, '2026-12-16T09:00:00.000Z').state;
  s = Core.applyAnswer(s, Q, { choice: ['B'] }, 2, '2026-12-17T09:00:00.000Z').state;
  const st = Core.computeStats(s, [Q]);
  assert.equal(st.attempts, 2);
  assert.equal(st.accuracy, 0.5, '总口径 1/2');
  assert.equal(st.firstAccuracy, 0, '首答口径 0/1');
  assert.equal(st.firstTotal, 1);
});

console.log('\n[多题库预埋]');

t('科目不再限定四科，bankId / groupId 可保存', () => {
  const r = Core.normalizeQuestion({
    id: 'X1', subject: '言语理解', chapter: '逻辑填空', type: 'single',
    stem: '测试题干', options: ['甲', '乙'], answer: 'A', bankId: 'xingce', groupId: 'material-1'
  });
  assert.ok(r.question, r.errors.join('；'));
  assert.equal(r.question.subject, '言语理解');
  assert.equal(r.question.bankId, 'xingce');
  assert.equal(r.question.groupId, 'material-1');
});

t('判断题 / 填空题能被识别且不报错', () => {
  const j = Core.normalizeQuestion({
    id: 'J1', subject: '公基', chapter: '法律', type: '判断', stem: '宪法是根本法。',
    options: ['正确', '错误'], answer: 'A'
  });
  assert.ok(j.question, j.errors.join('；'));
  assert.equal(j.question.type, 'judge');

  const b = Core.normalizeQuestion({
    id: 'B1', subject: '英语', chapter: '词汇', type: '填空', stem: 'abandon 的意思是 ____。', answer: '放弃'
  });
  assert.ok(b.question, b.errors.join('；'));
  assert.equal(b.question.type, 'blank');
});

console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败\n');
process.exit(fail ? 1 : 0);
