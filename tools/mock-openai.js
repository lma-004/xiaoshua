/* tools/mock-openai.js —— 本地假 OpenAI 接口，供 AI 小助手联调（不联网、不花钱）
 * 用法：node tools/mock-openai.js   端口 18777
 */
'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const PORT = Number(process.argv[2] || 18777);
const LOG = path.join(__dirname, 'shots', 'ai-req.json');

const reply = [
  '**答案 B（23）。**',
  '',
  '插入 23 后：23 > 20 且 23 < 25，落在 20 的右子树里，导致根结点平衡因子变成 +2，属于 RR 型失衡。',
  '',
  '1. 找到最小失衡子树的根：根结点；',
  '2. 沿插入路径回溯，第一次出现 |平衡因子| > 1 的结点就是它；',
  '3. 对根做一次左单旋，23 上位成为新的根。',
  '',
  '其余选项：A(20) 是旋转前的根，C(25)、D(30) 都不会到根的位置。'
].join('\n');

http.createServer((req, res) => {
  let body = '';
  req.on('data', c => { body += c; });
  req.on('end', () => {
    if (req.method !== 'POST' || !/chat\/completions/.test(req.url)) {
      res.writeHead(404, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'not found' } }));
      return;
    }
    let parsed = null;
    try { parsed = JSON.parse(body); } catch (e) { /* 忽略 */ }
    try {
      fs.mkdirSync(path.dirname(LOG), { recursive: true });
      fs.writeFileSync(LOG, JSON.stringify({
        auth: req.headers.authorization || '',
        url: req.url,
        model: parsed && parsed.model,
        messages: parsed && parsed.messages
      }, null, 2), 'utf8');
    } catch (e) { /* 忽略 */ }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({
      id: 'mock-1', object: 'chat.completion', model: parsed && parsed.model,
      choices: [{ index: 0, message: { role: 'assistant', content: reply }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 220, completion_tokens: 130 }
    }));
  });
}).listen(PORT, '127.0.0.1', () => {
  fs.mkdirSync(path.dirname(LOG), { recursive: true });
  fs.appendFileSync(path.join(__dirname, 'shots', 'ai-mock.log'), 'mock openai on ' + PORT + ' ' + new Date().toISOString() + '\n');
});
