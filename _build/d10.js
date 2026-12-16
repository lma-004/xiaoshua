const { cdp } = require('./cdp');
const fs = require('fs');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const { ev, send, ws } = await cdp();
  const errs = [];
  ws.addEventListener('message', e => {
    const m = JSON.parse(e.data);
    if (m.method === 'Runtime.exceptionThrown') errs.push(JSON.stringify(m.params.exceptionDetails).slice(0, 400));
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errs.push('console: ' + JSON.stringify(m.params.args).slice(0, 300));
  });
  await send('Runtime.enable');
  const shot = async name => { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(process.env.TEMP + '\\' + name, Buffer.from(r.result.data, 'base64')); return 1; };
  const out = {};
  out.start = await ev(`document.querySelector('[data-route="exam"]').click() || 'ok'`);
  await sleep(500);
  await ev(`document.querySelector('[data-act="start-exam-paper"][data-year="2019"]').click()`);
  await sleep(900);
  out.before = await ev(`document.title + ' | ' + document.getElementById('pageTitle').textContent`);
  // 作答第一题
  await ev(`(()=>{const o=document.querySelectorAll('.opt')[1]; if(o)o.click(); return o?o.innerText:'no'})()`);
  await sleep(300);
  out.answered = await ev(`document.body.innerText.match(/已答\\s*\\d+\\/\\d+/)[0]`);
  // 交卷并判分
  await ev(`(()=>{const b=[...document.querySelectorAll('[data-act]')].find(e=>e.dataset.act==='exam-submit'); if(b)b.click(); return !!b})()`);
  await sleep(600);
  out.modal = await ev(`(()=>{const m=document.querySelector('.modal'); return m?m.innerText.replace(/\\s+/g,' '):'none'})()`);
  await ev(`(()=>{const b=document.querySelector('.modal [data-act="modal-ok"], .modal [data-act="confirm-ok"]'); if(b){b.click();return 'clicked '+b.dataset.act} const all=[...document.querySelectorAll('.modal [data-act]')].map(e=>e.dataset.act); return 'acts:'+all.join(',')})()`);
  await sleep(1200);
  out.afterRoute = await ev(`document.getElementById('pageTitle').textContent`);
  out.afterBody = await ev(`document.getElementById('view').innerText.replace(/\\s+/g,' ').slice(0,180)`);
  out.errs = errs.slice(0, 4);
  await shot('v-grade.png');
  console.log(JSON.stringify(out, null, 2));
  ws.close();
})();
