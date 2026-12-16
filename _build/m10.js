const { cdp } = require('./cdp');
const fs = require('fs');
const path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const { ev, send, ws } = await cdp();
  const shot = async name => {
    const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
    const p = path.join(process.env.TEMP, name);
    fs.writeFileSync(p, Buffer.from(r.result.data, 'base64'));
    return p;
  };
  const out = {};
  const startPractice = async year => {
    await ev(`(()=>{const b=[...document.querySelectorAll('[data-act],button')].find(e=>/结束练习|结束模考/.test(e.innerText)); if(b)b.click(); return 1})()`);
    await sleep(500);
    await ev(`document.querySelector('[data-route="practice"]').click()`);
    await sleep(400);
    await ev(`(()=>{document.querySelectorAll('[data-act="toggle-subject"].on').forEach(e=>e.click()); return 1})()`);
    await sleep(300);
    await ev(`(()=>{const y=[...document.querySelectorAll('[data-act="set-year"]')].find(e=>e.dataset.value==='${year}'); if(y)y.click(); const o=[...document.querySelectorAll('[data-act="set-order"]')].find(e=>e.dataset.value==='sequence'); if(o)o.click(); const all=document.querySelector('[data-act="set-count"][data-value="0"]'); if(all)all.click(); return 1})()`);
    await sleep(400);
    await ev(`document.querySelector('[data-act="start-practice"]').click()`);
    await sleep(900);
  };
  const scrollTo = async sel => {
    await ev(`(()=>{const e=document.querySelector('${sel}'); if(e) e.scrollIntoView({block:'start'}); return !!e})()`);
    await sleep(500);
  };

  // 2020 第27题：题干表格 + 解析表格
  await startPractice(2020);
  await ev(`document.querySelector('[data-act="goto-q"][data-i="26"]').click()`);
  await sleep(800);
  out.stem27 = await ev(`document.querySelector('.q-stem').innerText.replace(/\\s+/g,' ').slice(0,80)`);
  out.shot27a = await shot('fix2-2020-27-stem.png');
  await scrollTo('.explain');

  // 2009 第42题：参考答案里的代码块
  await startPractice(2009);
  await ev(`document.querySelector('[data-act="goto-q"][data-i="41"]').click()`);
  await sleep(700);
  await ev(`(()=>{const b=[...document.querySelectorAll('[data-act]')].find(e=>/查看参考答案/.test(e.innerText)); if(b)b.click(); return 1})()`);
  await sleep(700);
  out.pre = await ev(`document.querySelectorAll('main .md-pre').length`);
  await scrollTo('.md-pre');
  out.shot42 = await shot('fix2-2009-42-code.png');
  console.log(JSON.stringify(out, null, 2));
  ws.close();
})();
