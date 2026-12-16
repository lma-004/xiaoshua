/* tests/ai.test.js —— 批次 2：AI 小助手的纯逻辑（提示词组装 / 配置校验 / 响应解析） */
'use strict';

const Core = require('../src/js/core.js');

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra ? '  → ' + JSON.stringify(extra) : '')); }
}

const q = {
  id: 'T2021-06', subject: '数据结构', chapter: '查找', type: 'single', score: 2,
  stem: '给定平衡二叉树如下图所示，插入关键字 23 后，根中的关键字是',
  options: [{ key: 'A', text: '20' }, { key: 'B', text: '23' }, { key: 'C', text: '25' }, { key: 'D', text: '30' }],
  answer: ['B'], answerText: '', explanation: '插入后沿路径回溯，第一次失衡点在根，做一次 LR 旋转。'
};

console.log('\n[提示词组装]');
{
  const msgs = Core.buildAiMessages({ question: q, picked: ['A'], judged: { status: 'wrong', gained: 0, full: 2 }, mode: 'whereWrong' });
  ok('有 system + user 两条', msgs.length === 2 && msgs[0].role === 'system' && msgs[1].role === 'user');
  const u = msgs[1].content;
  ok('自动带题干', u.indexOf('插入关键字 23') >= 0);
  ok('自动带四个选项', u.indexOf('A. 20') >= 0 && u.indexOf('D. 30') >= 0);
  ok('自动带正确答案', u.indexOf('正确答案：B') >= 0);
  ok('自动带题库解析', u.indexOf('LR 旋转') >= 0);
  ok('自动带我的选择与判定', u.indexOf('我的选择】A') >= 0 && u.indexOf('答错') >= 0);
  ok('快捷问对应提示词', u.indexOf('我选的答案是错的') >= 0);
}
{
  const msgs = Core.buildAiMessages({ question: q, picked: [], text: '如果插入的是 21 呢？' });
  const u = msgs[1].content;
  ok('未作答时说明未作答', u.indexOf('未作答') >= 0 || u.indexOf('我的选择') < 0);
  ok('自由提问原样进提示词', u.indexOf('如果插入的是 21 呢？') >= 0);
}
{
  const msgs = Core.buildAiMessages({ text: '408 里 KMP 的 next 数组怎么算' });
  ok('没有题目也能问（不带题干）', msgs[1].content.indexOf('当前题目') < 0 && msgs[1].content.indexOf('KMP') >= 0);
  ok('system 里有 408 助教设定', msgs[0].content.indexOf('408') >= 0);
}
{
  const long = Object.assign({}, q, { stem: '题干'.repeat(2000), explanation: '解析'.repeat(2000) });
  const u = Core.buildAiMessages({ question: long, mode: 'detail' })[1].content;
  ok('超长题干被截断，不会撑爆上下文', u.length < 4000, { len: u.length });
  ok('截断有标记', u.indexOf('后略') >= 0);
}
{
  const modes = Core.AI_MODES.map(m => m.key);
  ok('四个快捷问都在', modes.join(',') === 'detail,whereWrong,example,related', modes);
  ok('每个快捷问都有提示词', Core.AI_MODES.every(m => m.ask && m.ask.length > 10));
}

console.log('\n[配置校验]');
{
  const c = Core.normalizeAiConfig({ provider: 'zhipu' });
  ok('选供应商即带默认 Base URL 与模型', c.baseUrl === 'https://open.bigmodel.cn/api/paas/v4' && c.model === 'glm-4-flash');
  ok('Base URL 末尾斜杠被去掉', Core.normalizeAiConfig({ provider: 'custom', baseUrl: 'https://a.com/v1///' }).baseUrl === 'https://a.com/v1');
}
{
  ok('缺 Key 被拦', Core.checkAiConfig({ provider: 'zhipu', key: '' }).ok === false);
  ok('Key 是占位符被拦', Core.checkAiConfig({ provider: 'zhipu', key: 'YOUR_KEY' }).ok === false);
  ok('Base URL 不是 http 被拦', Core.checkAiConfig({ provider: 'custom', baseUrl: 'ftp://x', key: 'k' }).ok === false);
  ok('本地 Ollama 不填 Key 也放行', Core.checkAiConfig({ provider: 'ollama' }).ok === true);
  ok('完整配置通过', Core.checkAiConfig({ provider: 'zhipu', key: 'abc123' }).ok === true);
  const w = Core.checkAiConfig({ provider: 'custom', baseUrl: 'https://a.com/v1/chat/completions', model: 'qwen2.5', key: 'abc123' });
  ok('Base URL 写到 /chat/completions 给提示', w.ok && w.warnings.length === 1);
}

console.log('\n[请求与响应]');
{
  const body = Core.aiRequestBody({ provider: 'zhipu', key: 'k' }, [{ role: 'user', content: 'hi' }]);
  ok('请求体是 OpenAI 兼容格式', body.model === 'glm-4-flash' && body.stream === false && body.messages.length === 1);
  ok('默认温度 0.3', body.temperature === 0.3);
}
{
  ok('标准 choices 取正文', Core.parseAiResponse({ choices: [{ message: { content: '答案 B' } }] }) === '答案 B');
  ok('数组式 content 拼接', Core.parseAiResponse({ choices: [{ message: { content: [{ text: 'a' }, { text: 'b' }] } }] }) === 'ab');
  ok('只有 reasoning_content 时兜底', Core.parseAiResponse({ choices: [{ message: { reasoning_content: '想好了' } }] }) === '想好了');
  ok('空响应返回空串', Core.parseAiResponse({}) === '');
  ok('非对象不崩', Core.parseAiResponse(null) === '');
}
{
  ok('去掉 ``` 包裹', Core.cleanAiText('```markdown\n答案 B\n```') === '答案 B');
  ok('去掉"好的，"开场', Core.cleanAiText('好的，答案选 B。') === '答案选 B。');
  ok('正文内部不动', Core.cleanAiText('答案选 B。因为…') === '答案选 B。因为…');
}

console.log('\n[供应商预置]');
{
  const ids = Core.AI_PROVIDERS.map(p => p.id);
  ok('四家免费额度 + Ollama + 自定义', ['zhipu', 'qwen', 'ark', 'siliconflow', 'ollama', 'custom'].every(id => ids.includes(id)), ids);
  ok('每家都有 Base URL（自定义除外）', Core.AI_PROVIDERS.filter(p => p.id !== 'custom').every(p => /^https?:\/\//.test(p.baseUrl)));
  ok('每家都有获取 Key 的入口（Ollama/自定义除外）', Core.AI_PROVIDERS.filter(p => p.id !== 'ollama' && p.id !== 'custom').every(p => p.keyUrl));
  ok('DeepSeek 在预置里且排第一', ids[0] === 'deepseek', ids);
  const ds = Core.AI_PROVIDER_MAP.deepseek;
  ok('DeepSeek 的 Base URL 与默认模型', ds.baseUrl === 'https://api.deepseek.com/v1' && ds.model === 'deepseek-chat', ds);
  ok('DeepSeek 可选 reasoner', (ds.models || []).includes('deepseek-reasoner'), ds.models);
  ok('有下拉候选的供应商都包含默认模型', Core.AI_PROVIDERS.filter(p => (p.models || []).length).every(p => p.models.includes(p.model)));
}

console.log('\n[流式]');
{
  const cfg = { provider: 'deepseek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat', key: 'k' };
  ok('stream 默认关闭', Core.aiRequestBody(cfg, []).stream === false);
  ok('opts.stream 打开', Core.aiRequestBody(cfg, [], { stream: true }).stream === true);
  const d1 = Core.parseAiDelta({ choices: [{ delta: { content: '先算' }, finish_reason: null }] });
  ok('增量正文', d1.text === '先算' && d1.done === false);
  const d2 = Core.parseAiDelta({ choices: [{ delta: { reasoning_content: '想一想' } }] });
  ok('reasoning 单独取出，不混进正文', d2.text === '' && d2.reasoning === '想一想');
  const d3 = Core.parseAiDelta({ choices: [{ delta: {}, finish_reason: 'stop' }] });
  ok('finish_reason 标记结束', d3.done === true);
  const d4 = Core.parseAiDelta({ choices: [{ delta: { content: [{ type: 'text', text: '数组' }] } }] });
  ok('数组式增量拼接', d4.text === '数组');
  ok('空块不崩', Core.parseAiDelta(null).text === '' && Core.parseAiDelta({}).text === '');
}

console.log('\n[打乱选项时的上下文]');
{
  const q = {
    id: 'x', subject: '计算机网络', chapter: '传输层', type: 'single', score: 2,
    stem: 'UDP 分用依据的头部字段是', options: [{ key: 'A', text: '源端口' }, { key: 'B', text: '目的端口' }],
    answer: ['A'], explanation: '解析里写"选 B"（原顺序）'
  };
  const plain = Core.questionToText(q);
  ok('没打乱时不加提醒', plain.indexOf('打乱了选项顺序') < 0);
  const shuffled = Core.questionToText(Object.assign({}, q, { optionsShuffled: true }));
  ok('打乱后提醒按文字判断', shuffled.indexOf('打乱了选项顺序') >= 0);
  ok('提醒不影响题干原文', shuffled.indexOf('UDP 分用依据的头部字段是') >= 0);
}

console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败');
process.exit(fail ? 1 : 0);
