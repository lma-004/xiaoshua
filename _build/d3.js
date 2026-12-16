const { cdp } = require('./cdp');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const { ev, send, ws } = await cdp();
  const fs = require('fs');
  const shot = async name => { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(process.env.TEMP + '\\' + name, Buffer.from(r.result.data, 'base64')); };
  const out = {};
  out.yearChips = await ev(`[...document.querySelectorAll('[data-act="set-year"]')].map(e=>e.innerText+'='+e.dataset.value).join(', ')`);
  await shot('v-practice.png');

  // 选 2020 年 + 题量 47
  await ev(`(()=>{const c=[...document.querySelectorAll('[data-act="set-year"]')].find(e=>e.dataset.value==='2020'); if(c) c.click(); return !!c})()`);
  await sleep(400);
  out.yearPicked = await ev(`[...document.querySelectorAll('[data-act="set-year"].on')].map(e=>e.innerText).join(',')`);
  out.countInputs = await ev(`[...document.querySelectorAll('input')].map(i=>i.type+':'+(i.id||i.name||i.dataset.act||'?')+':'+i.value).join(' | ')`);
  await shot('v-practice2.png');
  console.log(JSON.stringify(out, null, 2));
  ws.close();
})();
