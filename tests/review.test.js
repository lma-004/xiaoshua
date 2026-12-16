/* tests/review.test.js —— 批次 1：复习闭环（盒子排程 / 手动信号 / 抽查 / 错因 / 薄弱章节） */
const assert = require('node:assert');
const Core = require('../src/js/core.js');

let pass = 0, fail = 0;
function t(name, fn) {
  try { fn(); pass++; console.log('  ✓ ' + name); }
  catch (e) { fail++; console.log('  ✗ ' + name + '\n    ' + e.message); }
}

const Q = {
  id: 'Q1', subject: '数据结构', chapter: '线性表', type: 'single', score: 2,
  options: [{ key: 'A', text: '1' }, { key: 'B', text: '2' }], answer: ['B'], answerText: 'B'
};
const Q2 = {
  id: 'Q2', subject: '数据结构', chapter: '树', type: 'single', score: 2,
  options: [{ key: 'A', text: '1' }, { key: 'B', text: '2' }], answer: ['A'], answerText: 'A'
};
const Q3 = {
  id: 'Q3', subject: '操作系统', chapter: '内存管理', type: 'single', score: 2,
  options: [{ key: 'A', text: '1' }, { key: 'B', text: '2' }], answer: ['A'], answerText: 'A'
};
const ALL = [Q, Q2, Q3];
const DAY = '2026-12-16T09:00:00.000Z';

console.log('\n[盒子排程]');

t('答错 → 第 0 层，1 天后复习；答对逐层升', () => {
  let s = Core.migrateState({});
  s = Core.applyAnswer(s, Q, { choice: ['A'] }, 2, DAY).state;
  assert.equal(s.progress.Q1.mastery, 0);
  assert.equal(s.progress.Q1.due, Core.dateStr(new Date(DAY), 1));

  s = Core.applyAnswer(s, Q, { choice: ['B'] }, 2, '2026-12-17T09:00:00.000Z').state;
  assert.equal(s.progress.Q1.mastery, 1);
  assert.equal(s.progress.Q1.due, Core.dateStr(new Date('2026-12-17T09:00:00.000Z'), 2));

  s = Core.applyAnswer(s, Q, { choice: ['B'] }, 2, '2026-12-19T09:00:00.000Z').state;
  assert.equal(s.progress.Q1.mastery, 2, '连对两次升到第 2 层');
});

t('答错把层数打回 0（回退到第一层）', () => {
  let s = Core.migrateState({});
  for (const day of ['2026-12-16T09:00:00.000Z', '2026-12-18T09:00:00.000Z', '2026-12-22T09:00:00.000Z']) {
    s = Core.applyAnswer(s, Q, { choice: ['B'] }, 2, day).state;
  }
  assert.equal(s.progress.Q1.mastery, 3);
  s = Core.applyAnswer(s, Q, { choice: ['A'] }, 2, '2026-12-23T09:00:00.000Z').state;
  assert.equal(s.progress.Q1.mastery, 0);
  assert.equal(s.progress.Q1.due, Core.dateStr(new Date('2026-12-23T09:00:00.000Z'), 1));
});

t('已掌握（连对两次）→ 30 天后抽查', () => {
  let s = Core.migrateState({});
  s = Core.applyAnswer(s, Q, { choice: ['B'] }, 2, DAY).state;
  s = Core.applyAnswer(s, Q, { choice: ['B'] }, 2, '2026-12-18T09:00:00.000Z').state;
  const p = s.progress.Q1;
  assert.equal(p.check, true, '进入抽查标记');
  assert.equal(p.due, Core.dateStr(new Date('2026-12-18T09:00:00.000Z'), 30));
});

t('关掉抽查开关后不再进 30 天队列', () => {
  let s = Core.migrateState({});
  s.settings.reviewCheck = false;
  s = Core.applyAnswer(s, Q, { choice: ['B'] }, 2, DAY).state;
  s = Core.applyAnswer(s, Q, { choice: ['B'] }, 2, '2026-12-18T09:00:00.000Z').state;
  assert.equal(s.progress.Q1.check, false);
  assert.equal(s.progress.Q1.due, Core.dateStr(new Date('2026-12-18T09:00:00.000Z'), 4));
});

t('抽查答错 → 已掌握被撤销，回到第 0 层', () => {
  let s = Core.migrateState({});
  s = Core.applyAnswer(s, Q, { choice: ['B'] }, 2, DAY).state;
  s = Core.applyAnswer(s, Q, { choice: ['B'] }, 2, '2026-12-18T09:00:00.000Z').state;
  assert.equal(s.progress.Q1.check, true, '先进入抽查');
  s = Core.applyAnswer(s, Q, { choice: ['A'] }, 2, '2027-01-17T09:00:00.000Z').state;
  assert.equal(s.progress.Q1.mastery, 0);
  assert.equal(s.progress.Q1.check, false);
  assert.equal(s.wrong.Q1.wrongCount, 1, '抽查没答对会进错题本');
  assert.equal(s.wrong.Q1.mastered, 0, '不再算已掌握');
});

t('手动标为已掌握 → 撤销时回到第 0 层', () => {
  let s = Core.migrateState({});
  s = Core.applyAnswer(s, Q, { choice: ['A'] }, 2, DAY).state;
  Core.markMastered(s, 'Q1', true, DAY);
  assert.equal(s.wrong.Q1.mastered, 2);
  assert.equal(s.progress.Q1.check, true);
  assert.equal(s.progress.Q1.due, Core.dateStr(new Date(DAY), 30));
  Core.markMastered(s, 'Q1', false, DAY);
  assert.equal(s.wrong.Q1.mastered, 0);
  assert.equal(s.progress.Q1.mastery, 0);
  assert.equal(s.progress.Q1.due, Core.dateStr(new Date(DAY), 1));
});

console.log('\n[手动信号]');

t('太难退一层、太简单升一层，并重算复习日', () => {
  let s = Core.migrateState({});
  s = Core.applyAnswer(s, Q, { choice: ['B'] }, 2, DAY).state;
  s = Core.applyAnswer(s, Q, { choice: ['B'] }, 2, '2026-12-18T09:00:00.000Z').state;
  assert.equal(s.progress.Q1.mastery, 2);

  Core.applySignal(s, 'Q1', 'hard', '2026-12-18T10:00:00.000Z');
  assert.equal(s.progress.Q1.mastery, 1);
  assert.equal(s.progress.Q1.due, Core.dateStr(new Date('2026-12-18T10:00:00.000Z'), 2));

  Core.applySignal(s, 'Q1', 'easy', '2026-12-18T10:00:00.000Z');
  Core.applySignal(s, 'Q1', 'easy', '2026-12-18T10:00:00.000Z');
  assert.equal(s.progress.Q1.mastery, 3);
  assert.equal(s.progress.Q1.lastSignal, 'easy');
});

t('没做过的题给信号不炸', () => {
  const s = Core.migrateState({});
  assert.equal(Core.applySignal(s, 'NOPE', 'hard'), null);
});

console.log('\n[错因标签]');

t('打标 / 改标 / 清除', () => {
  const s = Core.migrateState({});
  Core.applyAnswer(s, Q, { choice: ['A'] }, 2, DAY);
  Core.setReason(s, 'Q1', 'concept', DAY);
  assert.equal(s.wrong.Q1.reason, 'concept');
  Core.setReason(s, 'Q1', 'calc', DAY);
  assert.equal(s.wrong.Q1.reason, 'calc');
  Core.setReason(s, 'Q1', '', DAY);
  assert.equal(s.wrong.Q1.reason, undefined);
});

t('非法错因被拒绝', () => {
  const s = Core.migrateState({});
  assert.equal(Core.setReason(s, 'Q1', 'nonsense'), null);
});

t('错因分布统计', () => {
  const s = Core.migrateState({});
  Core.applyAnswer(s, Q, { choice: ['A'] }, 2, DAY);
  Core.applyAnswer(s, Q2, { choice: ['B'] }, 2, DAY);
  Core.setReason(s, 'Q1', 'concept', DAY);
  const r = Core.reasonStats(s);
  assert.equal(r.total, 2);
  assert.equal(r.list.find(x => x.key === 'concept').count, 1);
  assert.equal(r.untagged, 1);
});

console.log('\n[复习队列]');

t('逾期 / 今天 / 本周分组与排序', () => {
  const s = Core.migrateState({});
  const today = Core.dateStr();
  s.progress.Q1 = { attempts: 1, correct: 0, wrong: 1, streak: 0, mastery: 0, due: Core.dateStr(null, -3), log: [], tags: [] };
  s.progress.Q2 = { attempts: 1, correct: 0, wrong: 1, streak: 0, mastery: 1, due: today, log: [], tags: [] };
  s.progress.Q3 = { attempts: 1, correct: 1, wrong: 0, streak: 1, mastery: 2, due: Core.dateStr(null, 3), log: [], tags: [] };
  const q = Core.reviewQueue(s, ALL);
  assert.equal(q.total, 2, '逾期 + 今天');
  assert.equal(q.overdue.length, 1);
  assert.equal(q.overdue[0].id, 'Q1');
  assert.equal(q.overdue[0].days, 3, '逾期 3 天');
  assert.equal(q.today.length, 1);
  assert.equal(q.week.length, 1);
  assert.equal(q.items.length, 2);
});

t('题库里已不存在的题不进队列', () => {
  const s = Core.migrateState({});
  s.progress.GONE = { attempts: 1, mastery: 0, due: Core.dateStr(null, -1) };
  assert.equal(Core.reviewQueue(s, ALL).total, 0);
});

console.log('\n[从错题本移除]');

t('移除后：错题没了、复习队列也不再排它', () => {
  let s = Core.migrateState({});
  s = Core.applyAnswer(s, Q, { choice: ['A'] }, 2, DAY).state;   // 答错 → 进错题本 + 排程
  assert.ok(s.wrong.Q1, '先确认进了错题本');
  assert.ok(s.progress.Q1.due, '并排进了复习计划');
  Core.forgetQuestion(s, 'Q1');
  assert.equal(s.wrong.Q1, undefined, '错题记录删掉');
  assert.equal(s.progress.Q1.due, '', '复习排程清空');
  assert.equal(s.progress.Q1.mastery, 0);
  assert.equal(Core.reviewQueue(s, ALL).total, 0, '不再出现在复习队列');
});

t('移除不清作答次数（总量统计不倒退）', () => {
  let s = Core.migrateState({});
  s = Core.applyAnswer(s, Q, { choice: ['A'] }, 2, DAY).state;
  const attempts = s.progress.Q1.attempts;
  Core.forgetQuestion(s, 'Q1');
  assert.equal(s.progress.Q1.attempts, attempts, '作答次数保留');
  assert.equal(s.progress.Q1.correct, 0, '答对次数保留');
});

t('移除不存在的题不报错', () => {
  const s = Core.migrateState({});
  Core.forgetQuestion(s, 'NOPE');
  assert.equal(s.wrong.NOPE, undefined);
});

console.log('\n[薄弱章节]');

t('缺口分 = 分值 × (1 - 正确率)，并降序', () => {
  const s = Core.migrateState({});
  Core.applyAnswer(s, Q, { choice: ['A'] }, 2, DAY);   // 线性表 全错
  Core.applyAnswer(s, Q2, { choice: ['A'] }, 2, DAY);  // 树 全对
  const list = Core.chapterStats(s, ALL);
  const line = list.find(c => c.chapter === '线性表');
  const tree = list.find(c => c.chapter === '树');
  const mem = list.find(c => c.chapter === '内存管理');
  assert.equal(line.gapPoints, 2);
  assert.equal(tree.gapPoints, 0);
  assert.equal(mem.untouched, true, '没做过的章节标记 untouched');
  assert.ok(list.indexOf(line) < list.indexOf(mem), '薄弱章节排在未开始之前');
});

t('一键补题按薄弱章节优先取满', () => {
  const s = Core.migrateState({});
  Core.applyAnswer(s, Q, { choice: ['A'] }, 2, DAY);
  const list = Core.chapterStats(s, ALL);
  const picked = Core.pickSupplement(ALL, list, 2, 7);
  assert.equal(picked.length, 2);
  assert.equal(picked[0].chapter, '线性表', '最薄弱的章节先补');
  assert.equal(new Set(picked.map(p => p.id)).size, picked.length, '不重复');
});

console.log('\n[统计口径]');

t('复习量统计覆盖所有做过的题，并单列抽查数', () => {
  const s = Core.migrateState({});
  s.progress.Q1 = { attempts: 1, correct: 0, wrong: 1, streak: 0, mastery: 0, due: Core.dateStr(null, -1), log: [], tags: [] };
  s.progress.Q2 = { attempts: 1, correct: 1, wrong: 0, streak: 1, mastery: 1, due: Core.dateStr(), log: [], tags: [] };
  s.progress.Q3 = { attempts: 2, correct: 2, wrong: 0, streak: 2, mastery: 5, due: Core.dateStr(), check: true, log: [], tags: [] };
  const st = Core.computeStats(s, ALL);
  assert.equal(st.overdue, 1);
  assert.equal(st.dueToday, 2);
  assert.equal(st.reviewTotal, 3);
  assert.equal(st.checkDue, 1);
});

console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败\n');
process.exit(fail ? 1 : 0);
