const { cdp } = require('./cdp');
const fs = require('fs');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const { ev, send, ws } = await cdp();
  const shot = async name => { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(process.env.TEMP + '\\' + name, Buffer.from(r.result.data, 'base64')); return process.env.TEMP + '\\' + name; };
  const out = {};
  // 练习里先答题验证判分与解析配图
  await ev(`(()=>{const b=[...document.querySelectorAll('[data-act]')].find(e=>/结束练习/.test(e.innerText)); if(b)b.click(); return 1})()`);
  await sleep(600);
  await ev(`document.querySelector('[data-route="exam"]').click()`);
  await sleep(500);
  await ev(`document.querySelector('[data-act="start-exam-paper"][data-year="2020"]').click()`);
  await sleep(900);
  for (const i of [0, 1, 2]) {
    await ev(`document.querySelector('[data-act="goto-q"][data-i="${i}"]') && document.querySelector('[data-act="goto-q"][data-i="${i}"]').click()`);
    await sleep(250);
    await ev(`(()=>{const o=document.querySelector('.opt'); if(o){o.click(); return 'clicked'} return 'no opt'})()`);
    await sleep(200);
  }
  out.answered = await ev(`document.querySelector('main').innerText.split('\\n')[1]`);
  // 交卷
  await ev(`(()=>{const b=[...document.querySelectorAll('[data-act],button')].find(e=>/交卷并判分|^交卷$/.test(e.innerText.trim())); if(b)b.click(); return !!b})()`);
  await sleep(500);
  out.modal = await ev(`(()=>{const m=document.querySelector('.modal, .dialog'); return m?m.innerText.replace(/\\s+/g,' ').slice(0,120):'no modal'})()`);
  // 若有确认按钮则点确认
  await ev(`(()=>{const b=[...document.querySelectorAll('.modal [data-act], .dialog [data-act], .modal button')].find(e=>/确认|交卷|确定/.test(e.innerText)); if(b)b.click(); return !!b})()`);
  await sleep(1200);
  out.result = await ev(`document.querySelector('main').innerText.replace(/\\s+/g,' ').slice(0,260)`);
  await shot('v-result.png');
  console.log(JSON.stringify(out, null, 2));
  ws.close();
})();
