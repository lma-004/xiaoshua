const { cdp } = require('./cdp');
const fs = require('fs');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const { ev, send, ws } = await cdp();
  const shot = async name => { const r = await send('Page.captureScreenshot', { format: 'png' }); const p = process.env.TEMP + '\\' + name; fs.writeFileSync(p, Buffer.from(r.result.data, 'base64')); return p; };
  const out = {};
  // 退出当前练习
  await ev(`(()=>{const b=[...document.querySelectorAll('[data-act],button')].find(e=>/结束练习|退出/.test(e.innerText)); if(b)b.click(); return 1})()`);
  await sleep(500);
  await ev(`document.querySelector('[data-route="practice"]').click()`);
  await sleep(500);
  await ev(`(()=>{const y=[...document.querySelectorAll('[data-act="set-year"]')].find(e=>e.dataset.value==='2010'); if(y)y.click(); const o=[...document.querySelectorAll('[data-act="set-order"]')].find(e=>e.dataset.value==='sequence'); if(o)o.click(); const all=document.querySelector('[data-act="set-count"][data-value="0"]'); if(all)all.click(); return 1})()`);
  await sleep(400);
  await ev(`document.querySelector('[data-act="start-practice"]').click()`);
  await sleep(900);
  await ev(`document.querySelector('[data-act="goto-q"][data-i="28"]').click()`);
  await sleep(700);
  out.q = await ev(`(()=>{const s=document.querySelector('.q-stem'); return {head:document.querySelector('main').innerText.split('\\n')[0], tables:document.querySelectorAll('.q-stem .md-table').length, ths:document.querySelectorAll('.q-stem .md-table th').length, text:(s?s.innerText:'').replace(/\\s+/g,' ').slice(0,140)}})()`);
  out.shot = await shot('md-stemtable.png');
  console.log(JSON.stringify(out, null, 2));
  ws.close();
})();
