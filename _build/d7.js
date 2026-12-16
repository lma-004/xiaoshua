const { cdp } = require('./cdp');
const fs = require('fs');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const { ev, send, ws } = await cdp();
  const shot = async name => { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(process.env.TEMP + '\\' + name, Buffer.from(r.result.data, 'base64')); return process.env.TEMP + '\\' + name; };
  const out = {};
  out.header = await ev(`document.querySelector('main').innerText.split('\\n').slice(0,2).join(' / ')`);
  // 跳到第 41 格（综合题）
  out.click = await ev(`(()=>{const c=document.querySelector('[data-act="goto-q"][data-i="40"]'); if(!c) return 'none'; c.click(); return 'ok'})()`);
  await sleep(600);
  out.q = await ev(`(()=>{const s=document.querySelector('.q-stem');return {head:document.querySelector('main').innerText.split('\\n').slice(0,2).join(' / '), stem:(s?s.innerText:'').replace(/\\s+/g,' ').slice(0,80), imgs:document.querySelectorAll('.q-img').length}})()`);
  // 展开参考答案
  out.reveal = await ev(`(()=>{const b=[...document.querySelectorAll('[data-act],button')].find(e=>/查看参考答案/.test(e.innerText)); if(!b) return 'no btn'; b.click(); return 'ok'})()`);
  await sleep(800);
  out.ans = await ev(`(()=>{const e=document.querySelector('.explain, .answer-box'); const imgs=document.querySelectorAll('.explain .q-img, .answer-box .q-img').length; return {imgs, text:(e?e.innerText:'').replace(/\\s+/g,' ').slice(0,140)}})()`);
  out.allImgs = await ev(`document.querySelectorAll('.q-img').length`);
  await shot('v-essay.png');
  console.log(JSON.stringify(out, null, 2));
  ws.close();
})();
