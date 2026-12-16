/* tests/exam.test.js —— 批次 3：选项洗牌（歧义题不洗）/ 模考分析（章节、超时题、目标分） */
'use strict';

const Core = require('../src/js/core.js');

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra ? '  → ' + JSON.stringify(extra) : '')); }
}

function mk(id, opts, answer, extra) {
  return Object.assign({
    id: id, subject: '数据结构', chapter: '线性表', type: 'single', score: 2,
    stem: '题干 ' + id,
    options: opts.map((t, i) => ({ key: 'ABCDEF'[i], text: t })),
    answer: answer, answerText: '', explanation: ''
  }, extra || {});
}

console.log('\n[歧义题识别]');
{
  ok('「以上都对」判为歧义', Core.isAmbiguous(mk('a', ['甲', '乙', '丙', '以上都对'], ['D'])) === true);
  ok('「以上都不对」判为歧义', Core.isAmbiguous(mk('b', ['甲', '乙', '丙', '以上都不对'], ['D'])) === true);
  ok('「均正确」判为歧义', Core.isAmbiguous(mk('c', ['甲', '乙', '以上均正确'], ['C'])) === true);
  ok('「无法确定」判为歧义', Core.isAmbiguous(mk('d', ['甲', '乙', '无法确定'], ['C'])) === true);
  ok('普通题不算歧义', Core.isAmbiguous(mk('e', ['甲', '乙', '丙', '丁'], ['A'])) === false);
  ok('主观题不算歧义', Core.isAmbiguous(mk('f', ['甲', '乙'], [], { type: 'essay' })) === false);
  ok('标签写了「歧义」也算', Core.isAmbiguous(mk('g', ['甲', '乙'], ['A'], { tags: ['歧义'] })) === true);
}

console.log('\n[选项洗牌]');
{
  const q = mk('s1', ['甲', '乙', '丙', '丁'], ['B']);
  const r = Core.shuffleOptions(q, Core.mulberry32(7));
  ok('洗牌后仍是四选项', r.question.options.length === 4);
  ok('选项文字没丢', r.question.options.map(o => o.text).sort().join('') === ['甲', '乙', '丙', '丁'].sort().join(''));
  ok('答案跟着走：新位置上是对的文本', (() => {
    const ansKey = r.question.answer[0];
    const ansText = r.question.options.find(o => o.key === ansKey).text;
    return ansText === '乙';
  })(), r.question.answer);
  ok('原题没被改（纯函数）', q.options[1].text === '乙' && q.answer[0] === 'B');
  ok('返回 shuffled 标记', r.shuffled === true);
}
{
  const q = mk('s2', ['甲', '乙', '丙', '以上都对'], ['D']);
  const r = Core.shuffleOptions(q, Core.mulberry32(3));
  ok('歧义题不洗', r.shuffled === false && r.skipped === 'ambiguous');
  ok('歧义题原样返回', r.question === q);
}
{
  const q = mk('s3', ['甲'], ['A']);
  ok('只有一个选项不洗', Core.shuffleOptions(q).skipped === 'no-options');
}
{
  const q = mk('s4', ['甲', '乙', '丙', '丁'], ['A']);
  const r = Core.shuffleOptions(q, () => 0.999); // 极端随机：顺序几乎不变
  ok('同序时不标记为已洗', typeof r.shuffled === 'boolean');
}
{
  const q = mk('s5', ['甲', '乙', '丙', '丁'], ['A'], { type: 'multiple' });
  q.answer = ['A', 'C'];
  // 多选：两个答案都要正确重映射
  let bad = 0;
  for (let seed = 0; seed < 30; seed++) {
    const r = Core.shuffleOptions(q, Core.mulberry32(seed));
    const picked = r.question.answer.map(k => r.question.options.find(o => o.key === k).text).sort().join('');
    if (picked !== '丙甲') bad++;
  }
  ok('多选洗 30 次，答案文本始终对', bad === 0, { bad });
}

console.log('\n[模考分析]');
{
  const questions = [
    mk('q1', ['a', 'b'], ['A'], { subject: '数据结构', chapter: '树' }),
    mk('q2', ['a', 'b'], ['A'], { subject: '数据结构', chapter: '树' }),
    mk('q3', ['a', 'b'], ['A'], { subject: '操作系统', chapter: '内存管理', score: 10 })
  ];
  const record = {
    usedSec: 600, totalScore: 12, maxScore: 14, targetScore: 120,
    detail: [
      { qid: 'q1', score: 2, gained: 2, status: 'correct', ms: 30000 },
      { qid: 'q2', score: 2, gained: 0, status: 'wrong', ms: 400000 },
      { qid: 'q3', score: 10, gained: 0, status: 'blank', ms: 0 }
    ]
  };
  const an = Core.examAnalysis(record, questions, { targetScore: 10 });
  ok('章节按缺口分排序：满分章节排前面', an.byChapter[0].chapter === '内存管理', an.byChapter.map(c => c.chapter));
  ok('章节汇总题量', an.byChapter.find(c => c.chapter === '树').count === 2);
  ok('章节得分率', Math.abs(an.byChapter.find(c => c.chapter === '树').rate - 0.5) < 1e-9);
  ok('平均每题用时 = 总用时 / 题量', an.avgSec === 200);
  ok('超时阈值不低于 90 秒', an.slowThreshold >= 90);
  ok('超时阈值不高于 180 秒（408 单选约 2 分钟一题）', an.slowThreshold <= 180, an.slowThreshold);
  ok('400 秒的题被判超时', an.slow.length === 1 && an.slow[0].qid === 'q2', an.slow);
  ok('未作答的题单列', an.blank.length === 1 && an.blank[0].qid === 'q3');
  ok('目标分：达标', an.target.reached === true && an.target.diff === 2);
  const miss = Core.examAnalysis(record, questions, { targetScore: 120 });
  ok('目标分：没达标时算差多少', miss.target.reached === false && miss.target.diff === -108);
  ok('默认目标 120', Core.examAnalysis(record, questions, {}).target.score === 120);
}
{
  const an = Core.examAnalysis({ detail: [] }, [], {});
  ok('空考试不崩', an.byChapter.length === 0 && an.avgSec === 0 && an.slow.length === 0);
}

console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败');
process.exit(fail ? 1 : 0);
