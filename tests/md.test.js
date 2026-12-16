/* tests/md.test.js —— Markdown + 公式渲染（AI 回答、题干解析共用） */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const code = fs.readFileSync(path.join(__dirname, '..', 'src', 'js', 'md.js'), 'utf8');
const sandbox = { window: {} };
vm.runInNewContext(code, sandbox);
const Md = sandbox.window.Md;

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra ? '  → ' + JSON.stringify(extra) : '')); }
}
const has = (html, s) => html.indexOf(s) >= 0;
const no = (html, s) => html.indexOf(s) < 0;

console.log('\n[基础语法]');
{
  const h = Md.render('**结论**：选 B，*注意* `O(1)`');
  ok('加粗', has(h, '<strong>结论</strong>'));
  ok('斜体', has(h, '<em>注意</em>'));
  ok('行内代码', has(h, '<code class="md-code">O(1)</code>'));
  ok('不残留星号', no(h, '**') && no(h, '*注意*'));
}
{
  const h = Md.render('### 考点\n第一行\n第二行');
  ok('标题降级为 h5', has(h, '<h5 class="md-h">考点</h5>'));
  ok('段内换行变 <br>', has(h, '第一行<br>第二行'));
}
{
  const h = Md.render('```c\nif (a < b) **不是加粗**\n```');
  ok('代码块保留原文', has(h, '**不是加粗**'));
  ok('代码块里尖括号被转义', has(h, '&lt;'));
}
{
  const h = Md.render('用 <script> 试试 & 符号');
  ok('HTML 转义', has(h, '&lt;script&gt;') && has(h, '&amp;'));
}

console.log('\n[表格]');
{
  const h = Md.render('| 项目 | 值 |\n|---|---|\n| 层数 | 3 |\n| 下次 | 明天 |');
  ok('有分隔行的表格', has(h, '<table class="md-table">') && has(h, '<th>项目</th>'));
  ok('表格两行数据', (h.match(/<tr>/g) || []).length === 3);
}
{
  const h = Md.render('| 项目 | 值 |\n| 层数 | 3 |\n| 下次 | 明天 |');
  ok('没有分隔行也当表格', has(h, '<table class="md-table">'), h.slice(0, 60));
  ok('没有分隔行时首行当表头', has(h, '<th>项目</th>'));
}
{
  const h = Md.render('条件是 a | b，单独一行的竖线不算表格');
  ok('单行竖线不误判表格', no(h, '<table'));
}

console.log('\n[公式]');
{
  const h = Md.render('时间复杂度是 $O(n\\log n)$，空间 $O(1)$');
  ok('行内公式去掉美元符', no(h, '$'));
  ok('行内公式有容器', has(h, 'class="md-math"'));
  ok('\\log 保留为 log', has(h, 'log n') || has(h, 'logn'));
}
{
  const h = Md.render('$T(n)=2T(\\frac{n}{2})+n$');
  ok('分数渲染成上下结构', has(h, 'md-frac') && has(h, 'md-num') && has(h, 'md-den'));
  ok('分数内容正确', has(h, '<span class="md-num">n</span>') && has(h, '<span class="md-den">2</span>'));
}
{
  const h = Md.render('$$\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}$$');
  ok('块级公式', has(h, 'md-math-block'));
  ok('求和符号', has(h, '∑'));
  ok('上下标', has(h, '<sub>i=1</sub>') && has(h, '<sup>n</sup>'));
}
{
  const h = Md.render('用 \\(x^2\\) 和 \\[y_1\\] 两种写法');
  ok('\\( \\) 行内', has(h, 'md-math') && has(h, '<sup>2</sup>'));
  ok('\\[ \\] 块级', has(h, 'md-math-block'));
}
{
  const h = Md.render('花 $5 买不到，但 $x \\le y$ 可以');
  ok('金额不当公式', has(h, '$5'));
  ok('关系符转 ≤', has(h, '≤'));
}
{
  const h = Md.render('$O(1)$');
  ok('\\log 之外的单字母变量不崩', has(h, 'md-math'));
}
{
  const h = Md.render('权值：$0,2,3,4,5,6,7$');
  ok('纯数字逗号列表也算公式', has(h, 'md-math') && no(h, '$0,2'));
  ok('公式里的逗号原样保留', has(h, '0,2,3,4'));
}
{
  const t = Md.tex('a \\times b \\div c \\ne d');
  ok('乘除不等号', t.indexOf('×') >= 0 && t.indexOf('÷') >= 0 && t.indexOf('≠') >= 0, t);
  const t2 = Md.tex('\\lfloor \\log_2 n \\rfloor');
  ok('取整与下标', t2.indexOf('⌊') >= 0 && t2.indexOf('log') >= 0 && t2.indexOf('<sub>2</sub>') >= 0, t2);
  const t3 = Md.tex('\\overline{A} \\cdot \\overline{B}');
  ok('上横线与点乘', t3.indexOf('md-overline') >= 0 && t3.indexOf('·') >= 0, t3);
  const t4 = Md.tex('\\sqrt{n^2+1}');
  ok('根号', t4.indexOf('√') >= 0 && t4.indexOf('<sup>2</sup>') >= 0, t4);
}

console.log('\n[列表与其它]');
{
  const h = Md.render('- 第一点\n- 第二点\n  - 子项\n1. 甲\n2. 乙');
  ok('无序列表', has(h, '<ul class="md-list">'));
  ok('嵌套子项', (h.match(/<ul class="md-list">/g) || []).length >= 2);
  ok('有序列表', has(h, '<ol class="md-list">'));
  ok('列表项内容', has(h, '<li>第一点</li>'));
}
{
  const h = Md.render('> 记住：先判空\n> 再判越界');
  ok('引用块', has(h, 'md-quote') && has(h, '先判空'));
}
{
  const h = Md.render('上\n\n---\n\n下');
  ok('分隔线', has(h, 'md-hr'));
}
{
  const h = Md.render('看图 [[img:quizimg://images/2021/6_1.jpg]]');
  ok('配图标记', has(h, '<img class="q-img" src="quizimg://images/2021/6_1.jpg"'));
}

console.log('\n[真实 AI 输出片段]');
{
  const sample = [
    '**答案：C**',
    '',
    '1. 先算 $T(n)=2T(n/2)+O(n)$，由主定理得 $O(n\\log n)$。',
    '2. 对照选项：',
    '',
    '| 选项 | 复杂度 | 判定 |',
    '|---|---|---|',
    '| A | $O(n^2)$ | 错 |',
    '| C | $O(n\\log n)$ | 对 |',
    '',
    '> 注意：主定理要求 $a \\ge 1$。'
  ].join('\n');
  const h = Md.render(sample);
  ok('整段不残留 ** 与 $', no(h, '**') && no(h, '$'), h.slice(0, 200));
  ok('有序列表', has(h, '<ol class="md-list">'));
  ok('表格', has(h, '<table class="md-table">'));
  ok('引用', has(h, 'md-quote'));
  ok('复杂度里的 log 保留', has(h, 'log'));
}

console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败');
process.exit(fail ? 1 : 0);
