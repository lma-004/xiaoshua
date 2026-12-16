const { cdp } = require('./cdp');
const fs = require('fs');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const { ev, send, ws } = await cdp();
  const shot = async name => { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(process.env.TEMP + '\\' + name, Buffer.from(r.result.data, 'base64')); return process.env.TEMP + '\\' + name; };
  const out = {};
  await ev(`document.querySelector('[data-act="goto-q"][data-i="39"]').click()`);
  await sleep(600);
  out.essay = await ev(`(()=>{const s=document.querySelector('.q-stem');return {head:document.querySelector('main').innerText.split('\\n').slice(0,2).join(' / '), stem:(s?s.innerText:'').replace(/\\s+/g,' ').slice(0,70), btns:[...document.querySelectorAll('[data-act],button')].map(b=>b.innerText.trim()).filter(t=>t&&t.length<12).join('|')}})()`);
  await ev(`(()=>{const b=[...document.querySelectorAll('[data-act],button')].find(e=>/参考答案/.test(e.innerText)); if(b)b.click(); return !!b})()`);
  await sleep(800);
  out.after = await ev(`(()=>{const e=document.querySelector('.explain'); return {imgs:document.querySelectorAll('.explain .q-img').length, text:(e?e.innerText:'').replace(/\\s+/g,' ').slice(0,120)}})()`);
  await shot('v-essay2.png');
  console.log(JSON.stringify(out, null, 2));
  ws.close();
})();
