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
    out['matched' + year] = await ev(`(document.querySelector('main').innerText.match(/匹配到[^\\n]*/)||[''])[0]`);
    await ev(`document.querySelector('[data-act="start-practice"]').click()`);
    await sleep(900);
  };

  // 1) 2020 第27题：银行家算法解析表格
  await startPractice(2020);
  await ev(`document.querySelector('[data-act="goto-q"][data-i="26"]').click()`);
  await sleep(700);
  await ev(`(()=>{const o=[...document.querySelectorAll('.opt, [data-act="pick"]')]; const t=[...document.querySelectorAll('[data-act="pick"]')].find(e=>/B/.test(e.innerText)); if(t)t.click(); return !!t})()`);
  await sleep(400);
  await ev(`(()=>{const b=[...document.querySelectorAll('[data-act]')].find(e=>/提交答案/.test(e.innerText)); if(b)b.click(); return 1})()`);
  await sleep(800);
  out.q27 = await ev(`(()=>{const e=document.querySelector('.explain, .explain-box, main'); return {tables:document.querySelectorAll('main .md-table').length, sample:(e?e.innerText:'').replace(/\\s+/g,' ').slice(0,160)}})()`);
  out.shot27 = await shot('fix-2020-27.png');

  // 2) 2009 第42题：综合题代码块
  await startPractice(2009);
  await ev(`document.querySelector('[data-act="goto-q"][data-i="41"]').click()`);
  await sleep(700);
  await ev(`(()=>{const b=[...document.querySelectorAll('[data-act]')].find(e=>/查看参考答案/.test(e.innerText)); if(b)b.click(); return 1})()`);
  await sleep(700);
  out.q42 = await ev(`(()=>{const e=document.querySelector('.q-stem'); const pre=document.querySelectorAll('main .md-pre').length; return {pre, sample:(document.querySelector('main').innerText||'').replace(/\\s+/g,' ').slice(0,140)}})()`);
  out.shot42 = await shot('fix-2009-42.png');

  console.log(JSON.stringify(out, null, 2));
  ws.close();
})();
