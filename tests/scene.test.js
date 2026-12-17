/* tests/scene.test.js —— 考试场景（批次 9）：科目归类、场景筛题、按场景组卷 */
'use strict';
const assert = require('node:assert');
const C = require('../src/js/core.js');
const fs = require('node:fs');
const path = require('node:path');

let passed = 0;
function t(name, fn) {
  try { fn(); passed++; console.log('  ✓ ' + name); }
  catch (e) { console.log('  ✗ ' + name + '\n    ' + e.message); process.exitCode = 1; }
}

const Q = (id, subject, type) => ({ id: id, subject: subject, type: type || 'single', chapter: 'x', stem: '题干', options: [{ key: 'A', text: 'a' }, { key: 'B', text: 'b' }], answer: ['A'], score: 2, tags: [] });

console.log('\n[1] 场景定义');
t('三个内置场景', () => {
  assert.strictEqual(C.SCENES.length, 3);
  assert.deepStrictEqual(C.SCENES.map(s => s.id), ['kaoyan', 'gongkao', 'custom']);
});
t('sceneById 未知 id 回落默认场景', () => {
  assert.strictEqual(C.sceneById('nope').id, C.DEFAULT_SCENE);
  assert.strictEqual(C.sceneById('gongkao').short, '行测');
});
t('每个场景都有组卷结构与科目', () => {
  C.SCENES.forEach(s => {
    assert.ok(s.name && s.short && s.exam && s.exam.objectiveCount > 0, s.id);
    if (s.id !== 'custom') assert.ok(s.subjects.length >= 3, s.id);
  });
});
t('考研场景沿用四科', () => {
  assert.deepStrictEqual(C.sceneById('kaoyan').subjects.map(s => s.name), C.SUBJECT_NAMES);
});

console.log('\n[2] 科目归类');
t('408 科目归到 kaoyan', () => {
  assert.strictEqual(C.sceneOfSubject('数据结构'), 'kaoyan');
  assert.strictEqual(C.sceneOfSubject('计算机网络'), 'kaoyan');
});
t('行测科目归到 gongkao', () => {
  assert.strictEqual(C.sceneOfSubject('资料分析'), 'gongkao');
  assert.strictEqual(C.sceneOfSubject('言语理解与表达'), 'gongkao');
});
t('陌生科目算通用', () => {
  assert.strictEqual(C.sceneOfSubject('民法'), 'custom');
  assert.strictEqual(C.sceneOfSubject(''), 'custom');
});
t('题目自带的 scene 优先于科目推断', () => {
  assert.strictEqual(C.questionScene({ subject: '民法', scene: 'gongkao' }), 'gongkao');
  assert.strictEqual(C.questionScene({ subject: '民法' }), 'custom');
});

console.log('\n[3] 按场景筛题');
const pool = [Q('a1', '数据结构'), Q('a2', '操作系统'), Q('b1', '常识判断'), Q('b2', '资料分析'), Q('c1', '民法')];
t('考研场景只留 408 + 通用', () => {
  const ids = C.filterByScene(pool, 'kaoyan').map(q => q.id);
  assert.deepStrictEqual(ids, ['a1', 'a2', 'c1']);
});
t('行测场景只留行测 + 通用', () => {
  const ids = C.filterByScene(pool, 'gongkao').map(q => q.id);
  assert.deepStrictEqual(ids, ['b1', 'b2', 'c1']);
});
t('all 返回全部', () => {
  assert.strictEqual(C.filterByScene(pool, 'all').length, pool.length);
});
t('空输入不报错', () => {
  assert.deepStrictEqual(C.filterByScene(null, 'kaoyan'), []);
  assert.deepStrictEqual(C.filterByScene(pool, null).length, pool.length);
});
t('筛题不改变原数组', () => {
  const before = pool.length;
  C.filterByScene(pool, 'gongkao');
  assert.strictEqual(pool.length, before);
});

console.log('\n[4] 场景科目');
t('内置场景给固定顺序', () => {
  assert.deepStrictEqual(C.sceneSubjects('gongkao', pool).map(s => s.name),
    ['常识判断', '言语理解与表达', '数量关系', '判断推理', '资料分析']);
});
t('自定义场景按题库实际科目', () => {
  const subs = C.sceneSubjects('custom', [Q('x', '民法'), Q('y', '刑法'), Q('z', '民法')]);
  assert.deepStrictEqual(subs.map(s => s.name), ['刑法', '民法']);
});

console.log('\n[5] 按场景组卷');
t('行测组卷：科目配比生效、不含综合题', () => {
  const bank = [];
  ['常识判断', '言语理解与表达', '数量关系', '判断推理', '资料分析'].forEach(sub => {
    for (let i = 0; i < 50; i++) bank.push(Q(sub + i, sub));
  });
  const paper = C.buildPaper(bank, {
    subjects: C.sceneSubjects('gongkao').map(s => s.name),
    ratio: C.sceneById('gongkao').exam.ratio,
    essayRatio: {},
    objectiveCount: 130,
    objectiveScore: 1,
    includeEssay: false,
    seed: 42
  });
  assert.strictEqual(paper.items.length, 130);
  assert.strictEqual(paper.maxScore, 130);
  const bySub = {};
  paper.items.forEach(it => {
    const q = bank.find(x => x.id === it.qid);
    bySub[q.subject] = (bySub[q.subject] || 0) + 1;
  });
  assert.deepStrictEqual(bySub, { '常识判断': 20, '言语理解与表达': 40, '数量关系': 15, '判断推理': 35, '资料分析': 20 });
});
t('自定义场景没配比时按科目平均抽', () => {
  const bank = [];
  ['民法', '刑法', '行政法'].forEach(sub => {
    for (let i = 0; i < 20; i++) bank.push(Q(sub + i, sub));
  });
  const paper = C.buildPaper(bank, {
    subjects: ['民法', '刑法', '行政法'], ratio: {}, essayRatio: {},
    objectiveCount: 12, objectiveScore: 2, includeEssay: false, seed: 7
  });
  assert.strictEqual(paper.items.length, 12);
  const bySub = {};
  paper.items.forEach(it => { const q = bank.find(x => x.id === it.qid); bySub[q.subject] = (bySub[q.subject] || 0) + 1; });
  assert.deepStrictEqual(bySub, { '民法': 4, '刑法': 4, '行政法': 4 });
});
t('题库不足时给警告而不是抛错', () => {
  const paper = C.buildPaper([Q('only', '民法')], { subjects: ['民法', '刑法'], ratio: { '民法': 10, '刑法': 10 }, objectiveCount: 20, includeEssay: false, seed: 1 });
  assert.strictEqual(paper.items.length, 1);
  assert.ok(paper.warnings.length >= 1);
});
t('考研配比仍然正确（回归）', () => {
  const bank = [];
  ['数据结构', '计算机组成原理', '操作系统', '计算机网络'].forEach(sub => {
    for (let i = 0; i < 40; i++) bank.push(Q(sub + i, sub));
    bank.push(Object.assign(Q(sub + '-essay', sub, 'essay'), { answer: [], answerText: '参考答案', score: 10 }));
  });
  const paper = C.buildPaper(bank, { seed: 3 });
  const obj = paper.items.filter(it => it.type !== 'essay');
  assert.strictEqual(obj.length, 40);
  const bySub = {};
  obj.forEach(it => { const q = bank.find(x => x.id === it.qid); bySub[q.subject] = (bySub[q.subject] || 0) + 1; });
  assert.deepStrictEqual(bySub, { '数据结构': 11, '计算机组成原理': 11, '操作系统': 10, '计算机网络': 8 });
});

console.log('\n[6] 状态里的场景设置');
t('新状态默认考研 + 未引导', () => {
  const s = C.ensureState({});
  assert.strictEqual(s.scene, 'kaoyan');
  assert.deepStrictEqual(s.settings.scenes, ['kaoyan']);
  assert.strictEqual(s.settings.sceneOnboarded, false);
});
t('非法场景 id 被过滤', () => {
  const s = C.ensureState({ scene: 'gongkao', settings: { scenes: ['gongkao', 'x', 'kaoyan'], sceneOnboarded: true } });
  assert.deepStrictEqual(s.settings.scenes, ['gongkao', 'kaoyan']);
  assert.strictEqual(s.scene, 'gongkao');
});
t('当前场景不在启用列表里时回到第一个', () => {
  const s = C.ensureState({ scene: 'custom', settings: { scenes: ['gongkao'], sceneOnboarded: true } });
  assert.strictEqual(s.scene, 'gongkao');
});
t('空场景列表回落到默认', () => {
  const s = C.ensureState({ settings: { scenes: [] } });
  assert.deepStrictEqual(s.settings.scenes, ['kaoyan']);
});

console.log('\n[7] 题库包的场景声明');
t('manifest.scene 写到题目上', () => {
  const r = C.packToQuestions([{ stem: '题', options: ['甲', '乙'], answer: 'A', subject: '常识判断' }],
    { name: '行测包', scene: 'gongkao' });
  assert.strictEqual(r.questions[0].scene, 'gongkao');
});
t('没声明时按科目推断', () => {
  const r = C.packToQuestions([{ stem: '题', options: ['甲', '乙'], answer: 'A', subject: '操作系统' }], { name: 'x' });
  assert.strictEqual(r.questions[0].scene, 'kaoyan');
});
t('manifest 归一化保留 scene', () => {
  assert.strictEqual(C.normalizeManifest({ name: 'x', scene: 'gongkao' }).scene, 'gongkao');
});

console.log('\n[8] 内置行测题库');
t('行测题库能被完整解析（五大模块、含材料题）', () => {
  const dir = path.join(__dirname, '..', 'bank', 'packs', '行测题库');
  // 仓库不放题库，没有这个包时跳过（CI 上就是这样）
  if (!fs.existsSync(path.join(dir, 'items.json'))) {
    console.log('    （仓库不含题库，跳过；题库请从 Release 附件下载）');
    return;
  }
  const man = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
  const items = JSON.parse(fs.readFileSync(path.join(dir, 'items.json'), 'utf8'));
  const groups = JSON.parse(fs.readFileSync(path.join(dir, 'groups.json'), 'utf8'));
  const r = C.packToQuestions(items, man, groups);
  assert.strictEqual(r.errors.length, 0);
  assert.ok(r.questions.length >= 700, '题量应在上千级，实际 ' + r.questions.length);
  assert.strictEqual(r.questions.length, items.length);
  assert.ok(r.questions.every(q => q.scene === 'gongkao'));
  assert.deepStrictEqual(Array.from(new Set(r.questions.map(q => q.subject))).sort(),
    ['判断推理', '常识判断', '数量关系', '资料分析', '言语理解与表达'].sort());
  // 资料分析必须带材料前缀，否则题干问不到数
  const data = r.questions.filter(q => q.subject === '资料分析');
  assert.ok(data.length >= 40, '资料分析题量 ' + data.length);
  assert.ok(data.every(q => /【材料】/.test(q.stem)), '资料分析题都应带【材料】前缀');
  // 每题都有解析、答案合法
  assert.ok(r.questions.every(q => q.explanation && q.explanation.length >= 40));
  assert.ok(r.questions.every(q => q.answer && q.answer.length === 1 && 'ABCD'.indexOf(q.answer[0]) >= 0));
});

console.log('\n结果：' + passed + ' 通过，' + (process.exitCode ? '有失败' : '0 失败'));
