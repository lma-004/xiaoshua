/* tests/pack.test.js —— 题库包 / Markdown 题库解析（批次 8） */
'use strict';
const assert = require('node:assert');
const C = require('../src/js/core.js');

let passed = 0;
function t(name, fn) {
  try { fn(); passed++; console.log('  ✓ ' + name); }
  catch (e) { console.log('  ✗ ' + name + '\n    ' + e.message); process.exitCode = 1; }
}

console.log('\n[1] 包清单');
t('缺字段时给默认值', () => {
  const m = C.normalizeManifest({}, { name: '手写题库' });
  assert.strictEqual(m.name, '手写题库');
  assert.strictEqual(m.version, '1');
  assert.strictEqual(m.schemaVersion, C.PACK_SCHEMA);
  assert.ok(m.id.length > 0 && m.createdAt && m.updatedAt);
});
t('id 由名字生成且稳定', () => {
  const a = C.normalizeManifest({ name: '408 真题 2021' });
  const b = C.normalizeManifest({ name: '408 真题 2021' });
  assert.strictEqual(a.id, b.id);
  assert.strictEqual(a.id, '408-真题-2021');
});
t('manifest 里的 id 优先', () => {
  assert.strictEqual(C.normalizeManifest({ id: 'cs408', name: '名字' }).id, 'cs408');
});
t('slugify 处理空串', () => {
  const id = C.slugify('');
  assert.ok(/^pack-/.test(id));
});

console.log('\n[2] 题库包 JSON');
const pack = {
  manifest: { name: '自检包', subject: '操作系统', version: '2' },
  groups: [{ id: 'g1', material: '一段共用材料' }],
  items: [
    { stem: '第一题', options: ['甲', '乙'], answer: 'A' },
    { groupId: 'g1', stem: '第二题', options: ['甲', '乙'], answer: 'B', chapter: '进程' }
  ]
};
t('识别为 pack 并带入 manifest 科目', () => {
  const r = C.parsePack(JSON.stringify(pack), { name: 'p.json' });
  assert.strictEqual(r.kind, 'pack');
  assert.strictEqual(r.questions.length, 2);
  assert.strictEqual(r.manifest.version, '2');
  assert.strictEqual(r.questions[0].subject, '操作系统');
});
t('材料拼到题干前面且只拼一次', () => {
  const r = C.parsePack(JSON.stringify(pack), {});
  assert.ok(r.questions[1].stem.indexOf('【材料】一段共用材料') === 0);
  assert.ok(r.questions[0].stem.indexOf('【材料】') < 0);
});
t('题目带上 packId', () => {
  const r = C.parsePack(JSON.stringify(pack), {});
  assert.ok(r.questions.every(q => q.packId === r.manifest.id));
});
t('选项是字符串数组也能归一化', () => {
  const r = C.parsePack(JSON.stringify(pack), {});
  assert.deepStrictEqual(r.questions[0].options.map(o => o.key), ['A', 'B']);
  assert.deepStrictEqual(r.questions[0].options.map(o => o.text), ['甲', '乙']);
});
t('坏题目进 errors 不影响其它题', () => {
  const bad = { manifest: { name: '坏包' }, items: [{ stem: '' }, { stem: '好题', options: ['a', 'b'], answer: 'A' }] };
  const r = C.parsePack(JSON.stringify(bad), {});
  assert.strictEqual(r.questions.length, 1);
  assert.strictEqual(r.errors.length, 1);
});
t('空 items 给出提示', () => {
  const r = C.parsePack(JSON.stringify({ manifest: { name: '空包' }, items: [] }), {});
  assert.strictEqual(r.questions.length, 0);
  assert.ok(r.errors.length > 0);
});

console.log('\n[3] 旧格式兼容');
t('题目数组识别为 legacy', () => {
  const r = C.parsePack(JSON.stringify([{ stem: '老题', options: ['a', 'b'], answer: 'A' }]), { name: 'old.json' });
  assert.strictEqual(r.kind, 'legacy');
  assert.strictEqual(r.questions.length, 1);
});
t('{questions:[]} 也能读', () => {
  const r = C.parsePack(JSON.stringify({ questions: [{ stem: '老题2', options: ['a', 'b'], answer: 'B' }] }), {});
  assert.strictEqual(r.questions.length, 1);
  assert.strictEqual(r.questions[0].answer.join(''), 'B');
});
t('CSV 文本走 csv 分支', () => {
  const csv = '科目,章节,题型,题干,选项A,选项B,答案,解析\n数据结构,栈,单选,栈的特点,a,b,A,后进先出';
  const r = C.parsePack(csv, { name: 'x.csv' });
  assert.strictEqual(r.kind, 'csv');
  assert.strictEqual(r.questions.length, 1);
  assert.strictEqual(r.questions[0].chapter, '栈');
});

console.log('\n[4] Markdown 题库');
const md = [
  '# 自检题库',
  '## 1. 【单选】栈的特点是什么',
  '@科目：数据结构',
  '@章节：栈和队列',
  'A. 先进先出',
  'B. 后进先出',
  '答案：B',
  '解析：只能在栈顶插入删除，所以后进先出。',
  '## 2. 【多选】下列用到栈的有',
  'A. 括号匹配',
  'B. 表达式求值',
  'C. 进程调度',
  '答案：AB',
  '解析：前两个典型用栈。',
  '## 3. 【综合】简述进程与线程区别',
  '参考答案：资源分配单位不同。',
  '解析：看是否答出资源与调度两点。'
].join('\n');
const mdRes = C.parsePack(md, { name: 'mk.md' });
t('识别为 markdown 且题数正确', () => {
  assert.strictEqual(mdRes.kind, 'markdown');
  assert.strictEqual(mdRes.questions.length, 3);
  assert.deepStrictEqual(mdRes.errors, []);
});
t('标题里的题干能取到（题干不在正文）', () => {
  assert.ok(mdRes.questions[0].stem.indexOf('栈的特点') >= 0);
  assert.strictEqual(mdRes.questions[0].chapter, '栈和队列');
});
t('单选 / 多选 / 综合题型判定', () => {
  assert.deepStrictEqual(mdRes.questions.map(q => q.type), ['single', 'multiple', 'essay']);
});
t('答案与解析分开收', () => {
  assert.strictEqual(mdRes.questions[0].answer.join(''), 'B');
  assert.ok(mdRes.questions[0].explanation.indexOf('后进先出') >= 0);
  assert.ok(mdRes.questions[2].answerText.indexOf('资源分配单位') >= 0);
});
t('选项解析正确', () => {
  assert.deepStrictEqual(mdRes.questions[0].options.map(o => o.key), ['A', 'B']);
  assert.strictEqual(mdRes.questions[1].options.length, 3);
});
t('Markdown 里没答案的题会进 errors', () => {
  const bad = ['## 1. 没有答案的题', 'A. 甲', 'B. 乙'].join('\n');
  const r = C.parsePack(bad, { name: 'bad.md' });
  assert.ok(r.errors.length > 0);
});

console.log('\n[5] 格式识别与统计');
t('detectFormat', () => {
  assert.strictEqual(C.detectFormat('{"a":1}', 'x.json'), 'json');
  assert.strictEqual(C.detectFormat('a,b\n1,2', 'x.csv'), 'csv');
  assert.strictEqual(C.detectFormat('## 题目\nA. 甲\n答案：A', 'x.md'), 'markdown');
  assert.strictEqual(C.detectFormat('## 题目\n答案：A', 'noext'), 'markdown');
});
t('packStats 统计科目与题型', () => {
  const s = C.packStats(mdRes.questions);
  assert.strictEqual(s.total, 3);
  assert.strictEqual(s.subjects['数据结构'], 1);
  assert.strictEqual(s.subjects['未分类'], 2);
  assert.strictEqual(s.types.single, 1);
  assert.strictEqual(s.types.essay, 1);
});
t('空内容报错而不是抛异常', () => {
  const r = C.parsePack('   ', {});
  assert.strictEqual(r.questions.length, 0);
  assert.ok(r.errors.length > 0);
});

console.log('\n结果：' + passed + ' 通过，' + (process.exitCode ? '存在失败' : '0 失败'));
