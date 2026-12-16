const { cdp } = require('./cdp');
const fs = require('fs');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const { ev, send, ws } = await cdp();
  const errs = [];
  ws.addEventListener('message', e => {
    const m = JSON.parse(e.data);
    if (m.method === 'Runtime.exceptionThrown') errs.push(JSON.stringify(m.params.exceptionDetails.exception && m.params.exceptionDetails.exception.description).slice(0, 300));
  });
  await send('Runtime.enable');
  const shot = async name => { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(process.env.TEMP + '\\' + name, Buffer.from(r.result.data, 'base64')); return 1; };
  const out = {};
  // 关掉可能残留的弹窗
  out.mask = await ev(`(()=>{const m=document.getElementById('modalRoot'); if(m){m.innerHTML='';} return m?'cleared':'none'})()`);
  out.route0 = await ev(`document.getElementById('pageTitle').textContent + ' / ' + document.querySelector('main').innerText.slice(0,40).replace(/\\s+/g,' ')`);
  // 若不在考试中，重新开一套
  if (/模拟考试$/.test(out.route0) || /模拟考试 \//.test(out.route0)) {
    await ev(`(()=>{const b=document.querySelector('[data-act="start-exam-paper"][data-year="2019"]'); if(b){b.click();return 'started'} return 'nochip'})()`);
    await sleep(900);
  }
  out.route1 = await ev(`document.querySelector('main').innerText.split('\\n').slice(0,2).join(' / ')`);
  await ev(`(()=>{const o=document.querySelectorAll('.opt')[2]; if(o)o.click(); return !!o})()`);
  await sleep(250);
  out.ans = await ev(`document.body.innerText.match(/已答\\s*\\d+\\/\\d+/)[0]`);
  await ev(`(()=>{const b=document.querySelector('[data-act="exam-submit"]'); if(b)b.click(); return !!b})()`);
  await sleep(500);
  out.modal = await ev(`(()=>{const m=document.querySelector('.modal'); return m?m.innerText.replace(/\\s+/g,' '):'none'})()`);
  out.clickYes = await ev(`(()=>{const b=document.querySelector('[data-act="confirm-yes"]'); if(b){b.click();return 'yes'} return 'nobtn'})()`);
  await sleep(1500);
  out.route2 = await ev(`document.getElementById('pageTitle').textContent`);
  out.body2 = await ev(`document.querySelector('main').innerText.replace(/\\s+/g,' ').slice(0,200)`);
  out.errs = errs;
  await shot('v-grade2.png');
  console.log(JSON.stringify(out, null, 2));
  ws.close();
})();
