const { cdp } = require('./cdp');
const fs = require('fs');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const { ev, send, ws } = await cdp();
  const errs = [];
  ws.addEventListener('message', e => {
    const m = JSON.parse(e.data);
    if (m.method === 'Runtime.exceptionThrown') errs.push((m.params.exceptionDetails.exception && m.params.exceptionDetails.exception.description || '').slice(0, 200));
  });
  await send('Runtime.enable');
  const shot = async name => { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(process.env.TEMP + '\\' + name, Buffer.from(r.result.data, 'base64')); return 1; };
  const out = {};
  await ev(`document.querySelector('[data-route="exam"]').click()`);
  await sleep(500);
  await ev(`document.querySelector('[data-act="start-exam-paper"][data-year="2019"]').click()`);
  await sleep(900);
  // 答 5 道客观题
  for (let i = 0; i < 5; i++) {
    await ev(`(()=>{const c=document.querySelector('[data-act="exam-goto"][data-i="${i}"]'); if(c)c.click(); return 1})()`);
    await sleep(200);
    await ev(`(()=>{const o=document.querySelectorAll('.opt')[0]; if(o)o.click(); return 1})()`);
    await sleep(150);
  }
  out.answered = await ev(`document.body.innerText.match(/已答\\s*\\d+\\/\\d+/)[0]`);
  await ev(`document.querySelector('[data-act="exam-submit"]').click()`);
  await sleep(500);
  await ev(`document.querySelector('[data-act="confirm-yes"]').click()`);
  await sleep(1200);
  out.gradePage = await ev(`document.querySelector('main').innerText.split('\\n').slice(0,3).join(' / ')`);
  out.essayImgs = await ev(`document.querySelectorAll('.q-img').length`);
  // 全部给满分
  for (let k = 0; k < 7; k++) {
    await ev(`(()=>{const b=document.querySelectorAll('[data-act="grade-essay"][data-value="1"]')[${k}]; if(b)b.click(); return !!b})()`);
    await sleep(250);
  }
  out.afterGrade = await ev(`document.body.innerText.match(/\\d+\\/7 已评/)[0]`);
  await shot('v-grade3.png');
  await ev(`document.querySelector('[data-act="finalize-exam"]').click()`);
  await sleep(1200);
  out.report = await ev(`document.getElementById('pageTitle').textContent + ' | ' + document.querySelector('main').innerText.replace(/\\s+/g,' ').slice(0,260)`);
  out.errs = errs.slice(0, 3);
  await shot('v-report.png');
  console.log(JSON.stringify(out, null, 2));
  ws.close();
})();
