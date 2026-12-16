/* tests/price.test.js —— AI 计价：官网单价、缓存命中分档、自定义单价、用量展示格式 */
'use strict';

const C = require('../src/js/core.js');

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); }
}
const near = (a, b) => Math.abs(a - b) < 1e-9;

console.log('\n[单价表]');
{
  const p = C.aiPrice({ provider: 'deepseek', model: 'deepseek-chat' });
  ok('DeepSeek 输入未命中 2 元', p && p.input === 2, p);
  ok('DeepSeek 输入命中 0.2 元', p && p.cached === 0.2, p);
  ok('DeepSeek 输出 3 元', p && p.output === 3, p);
  ok('deepseek-reasoner 同价', (() => {
    const q = C.aiPrice({ provider: 'deepseek', model: 'deepseek-reasoner' });
    return q && q.input === 2 && q.output === 3;
  })());
  ok('智谱 GLM-4-Flash 免费', (() => {
    const q = C.aiPrice({ provider: 'zhipu', model: 'glm-4-flash' });
    return q && q.input === 0 && q.output === 0;
  })());
  ok('智谱其它模型没收录 → null', C.aiPrice({ provider: 'zhipu', model: 'glm-4-plus' }) === null);
  ok('Ollama 本地不计费', (() => {
    const q = C.aiPrice({ provider: 'ollama', model: 'qwen2.5:7b' });
    return q && q.output === 0;
  })());
  ok('自定义供应商没单价 → null', C.aiPrice({ provider: 'custom', model: 'gpt-x' }) === null);
}

console.log('\n[计费：缓存命中分档]');
{
  // 1000 输入里 800 命中；输出 500
  const r = C.aiCost({ provider: 'deepseek', model: 'deepseek-chat' }, {
    prompt_tokens: 1000, completion_tokens: 500, total_tokens: 1500, prompt_cache_hit_tokens: 800
  });
  // 800*0.2 + 200*2 + 500*3 元/百万
  ok('token 拆分正确', r.tokens.cacheHit === 800 && r.tokens.cacheMiss === 200, r.tokens);
  ok('金额算得对', near(r.cost, 0.00206), r.cost);
  ok('标记为已定价', r.priced === true);
  const miss = C.aiCost({ provider: 'deepseek', model: 'deepseek-chat' }, { prompt_tokens: 800, completion_tokens: 500 });
  ok('没有命中字段就按全部未命中', near(miss.cost, (800 * 2 + 500 * 3) / 1e6), miss.cost);
  const byMiss = C.aiCost({ provider: 'deepseek', model: 'deepseek-chat' }, {
    prompt_tokens: 1000, completion_tokens: 0, prompt_cache_miss_tokens: 600
  });
  ok('只有 miss 字段时反推命中 400', byMiss.tokens.cacheHit === 400, byMiss.tokens);
}

console.log('\n[计费：免费 / 未收录 / 自定义单价]');
{
  const free = C.aiCost({ provider: 'zhipu', model: 'glm-4-flash' }, { prompt_tokens: 5000, completion_tokens: 3000 });
  ok('免费模型花费 0', free.cost === 0 && free.priced === true, free);
  const unknown = C.aiCost({ provider: 'custom', model: 'whatever' }, { prompt_tokens: 1000, completion_tokens: 200 });
  ok('未收录单价不瞎算', unknown.cost === null && unknown.priced === false, unknown);
  ok('但 token 还是统计', unknown.tokens.prompt === 1000 && unknown.tokens.completion === 200, unknown.tokens);
  const custom = C.aiCost({ provider: 'custom', model: 'x', priceIn: 1, priceOut: 4 }, { prompt_tokens: 1000000, completion_tokens: 0 });
  ok('自定义输入单价生效', custom.cost === 1, custom.cost);
  const customZero = C.aiCost({ provider: 'custom', model: 'x', priceIn: 0, priceOut: 0 }, { prompt_tokens: 1000 });
  ok('自定义单价填 0 也算填了', customZero.cost === 0 && customZero.price.custom === true, customZero.price);
  const noUsage = C.aiCost({ provider: 'deepseek', model: 'deepseek-chat' }, null);
  ok('没有 usage 不崩', noUsage.tokens.prompt === 0 && noUsage.cost === 0, noUsage);
}

console.log('\n[请求体：流式要 usage]');
{
  const b1 = C.aiRequestBody({ provider: 'deepseek', model: 'deepseek-chat' }, [], { stream: true });
  ok('流式带 include_usage', b1.stream_options && b1.stream_options.include_usage === true, b1);
  const b2 = C.aiRequestBody({ provider: 'deepseek', model: 'deepseek-chat' }, []);
  ok('非流式不带 stream_options', b2.stream_options === undefined && b2.stream === false, b2);
}

console.log('\n[配置里的单价字段]');
{
  ok('默认 null（用官方价）', C.normalizeAiConfig({ provider: 'deepseek' }).priceIn === null);
  ok('空串当没填', C.normalizeAiConfig({ provider: 'deepseek', priceIn: '' }).priceIn === null);
  ok('填 0 保留 0', C.normalizeAiConfig({ provider: 'deepseek', priceIn: 0 }).priceIn === 0);
  ok('填数字转成 Number', C.normalizeAiConfig({ provider: 'deepseek', priceOut: '3.5' }).priceOut === 3.5);
}

console.log('\n[展示格式]');
{
  ok('1.2k', C.fmtTokens(1234) === '1.2k', C.fmtTokens(1234));
  ok('整数不带 .0', C.fmtTokens(2000) === '2k', C.fmtTokens(2000));
  ok('小于千原样', C.fmtTokens(876) === '876', C.fmtTokens(876));
  ok('大数按 k 取整', C.fmtTokens(123456) === '123k', C.fmtTokens(123456));
  ok('0 元显示免费', C.fmtCost(0) === '免费', C.fmtCost(0));
  ok('几厘钱四位小数', C.fmtCost(0.00206) === '¥0.0021', C.fmtCost(0.00206));
  ok('极小金额加小于号', C.fmtCost(0.00001) === '<¥0.0001', C.fmtCost(0.00001));
  ok('超 1 元两位小数', C.fmtCost(1.234) === '¥1.23', C.fmtCost(1.234));
  ok('null 返回空串', C.fmtCost(null) === '', C.fmtCost(null));
}

console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败\n');
process.exit(fail ? 1 : 0);
