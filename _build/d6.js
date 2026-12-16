const { cdp } = require('./cdp');
const fs = require('fs');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const { ev, send, ws } = await cdp();
  const shot = async name => { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(process.env.TEMP + '\\' + name, Buffer.from(r.result.data, 'base64')); return process.env.TEMP + '\\' + name; };
  const out = {};
  // 退出当前考试
  await ev(`(()=>{const b=[...document.querySelectorAll('[data-act]')].find(e=>/放弃/.test(e.innerText)); if(b)b.click(); return !!b})()`);
  await sleep(600);
  // 进练习：2020 年 + 只看主观题？
  await ev(`document.querySelector('[data-route="practice"]').click()`);
  await sleep(500);
  await ev(`(()=>{const c=[...document.querySelectorAll('[data-act="set-year"]')].find(e=>e.dataset.value==='2020'); if(c)c.click(); const all=document.querySelector('[data-act="set-count"][data-value="0"]'); if(all)all.click(); return 1})()`);
  await sleep(400);
  await ev(`document.querySelector('[data-act="start-practice"]').click()`);
  await sleep(900);
  // 点答题卡第 41 格（综合题）
  out.jump = await ev(`(()=>{const cells=[...document.querySelectorAll('.pager .cell, .answer-card .cell, .card-body .cell')]; const all=[...document.querySelectorAll('[data-act="goto"], [data-act="jump"]')]; return {cells:cells.length, picks:all.slice(38,42).map(e=>e.innerText)}})()`);
  const html = await ev(`document.querySelectorAll('.card')[1] ? document.querySelectorAll('.card')[1].innerHTML.slice(0,600) : 'no card'`);
  out.cardHtml = html;
  await shot('v-card.png');
  console.log(JSON.stringify(out, null, 2));
  ws.close();
})();
