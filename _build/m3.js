const { cdp } = require('./cdp');
const fs = require('fs');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const { ev, send, ws } = await cdp();
  const shot = async name => { const r = await send('Page.captureScreenshot', { format: 'png' }); const p = process.env.TEMP + '\\' + name; fs.writeFileSync(p, Buffer.from(r.result.data, 'base64')); return p; };
  const out = {};
  await ev(`(()=>{const b=[...document.querySelectorAll('[data-act],button')].find(e=>/提交答案/.test(e.innerText)); if(b)b.click(); return !!b})()`);
  await sleep(900);
  out.after = await ev(`(()=>{const e=document.querySelector('.explain'); return {hasExplain:!!e, tables:document.querySelectorAll('.explain .md-table').length, rows:document.querySelectorAll('.explain .md-table tr').length, heads:document.querySelectorAll('.explain .md-h').length, text:(e?e.innerText:'').replace(/\\s+/g,' ').slice(0,120)}})()`);
  out.shot = await shot('m-table2.png');
  console.log(JSON.stringify(out, null, 2));
  ws.close();
})();
