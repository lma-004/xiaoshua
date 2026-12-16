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
  out.mdLoaded = await ev(`typeof Md`);
  // 考试整卷 2009，跳到第 4 题（选项是四张图）
  await ev(`document.querySelector('[data-route="exam"]').click()`);
  await sleep(500);
  await ev(`document.querySelector('[data-act="start-exam-paper"][data-year="2009"]').click()`);
  await sleep(900);
  await ev(`document.querySelector('[data-act="exam-goto"][data-i="3"]').click()`);
  await sleep(600);
  out.q4 = await ev(`(()=>{const s=document.querySelector('.q-stem');return {stem:(s?s.innerText:'').replace(/\\s+/g,' ').slice(0,50), optImgs:document.querySelectorAll('.opt .q-img').length, tables:document.querySelectorAll('.md-table').length}})()`);
  out.shot1 = await shot('m-optimg.png');
  // 跳到 2020 综合题前一道（2020 第 41 题 = index 39）
  await ev(`document.querySelector('[data-act="exam-quit"]') && null`);
  out.jump2020 = await ev(`(()=>{const c=[...document.querySelectorAll('.nav-item')];return 'na'})()`);
  console.log(JSON.stringify(out, null, 2));
  ws.close();
})();
