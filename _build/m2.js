const { cdp } = require('./cdp');
const fs = require('fs');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const { ev, send, ws } = await cdp();
  const errs = [];
  ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.method === 'Runtime.exceptionThrown') errs.push((m.params.exceptionDetails.exception && m.params.exceptionDetails.exception.description || '').slice(0, 200)); });
  await send('Runtime.enable');
  const shot = async name => { const r = await send('Page.captureScreenshot', { format: 'png' }); const p = process.env.TEMP + '\\' + name; fs.writeFileSync(p, Buffer.from(r.result.data, 'base64')); return p; };
  const out = {};
  // 放弃当前考试
  await ev(`document.querySelector('[data-act="exam-quit"]').click()`);
  await sleep(500);
  await ev(`document.querySelector('[data-act="confirm-yes"]').click()`);
  await sleep(800);
  // 练习：2020 年，按题号顺序，全部
  await ev(`document.querySelector('[data-route="practice"]').click()`);
  await sleep(500);
  await ev(`(()=>{const y=[...document.querySelectorAll('[data-act="set-year"]')].find(e=>e.dataset.value==='2020'); if(y)y.click(); const o=[...document.querySelectorAll('[data-act="set-order"]')].find(e=>e.dataset.value==='sequence'); if(o)o.click(); const all=document.querySelector('[data-act="set-count"][data-value="0"]'); if(all)all.click(); return 1})()`);
  await sleep(400);
  await ev(`document.querySelector('[data-act="start-practice"]').click()`);
  await sleep(900);
  // 第 2 题作答（正确 D），看解析里的 Markdown 表格
  await ev(`document.querySelector('[data-act="goto-q"][data-i="1"]').click()`);
  await sleep(400);
  await ev(`(()=>{const opts=document.querySelectorAll('.opt'); if(opts[3])opts[3].click(); return opts.length})()`);
  await sleep(700);
  out.q2 = await ev(`(()=>{const e=document.querySelector('.explain'); return {hasExplain:!!e, tables:document.querySelectorAll('.explain .md-table').length, rows:document.querySelectorAll('.explain .md-table tr').length, text:(e?e.innerText:'').replace(/\\s+/g,' ').slice(0,100)}})()`);
  out.shot1 = await shot('m-table.png');
  // 2020 第 41 题（题干含页表结构表格）
  await ev(`document.querySelector('[data-act="goto-q"][data-i="39"]').click()`);
  await sleep(700);
  out.q41 = await ev(`(()=>{const s=document.querySelector('.q-stem'); return {tables:document.querySelectorAll('.q-stem .md-table').length, imgs:document.querySelectorAll('.q-img').length, text:(s?s.innerText:'').replace(/\\s+/g,' ').slice(0,120)}})()`);
  out.shot2 = await shot('m-q41.png');
  out.errs = errs.slice(0, 3);
  console.log(JSON.stringify(out, null, 2));
  ws.close();
})();
