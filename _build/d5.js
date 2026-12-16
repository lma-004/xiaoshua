const { cdp } = require('./cdp');
const fs = require('fs');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const { ev, send, ws } = await cdp();
  const shot = async name => { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(process.env.TEMP + '\\' + name, Buffer.from(r.result.data, 'base64')); return process.env.TEMP + '\\' + name; };
  const out = {};
  // 全部题量 + 开始练习
  await ev(`document.querySelector('[data-act="set-count"][data-value="0"]').click()`);
  await sleep(300);
  await shot('v-practice3.png');
  await ev(`document.querySelector('[data-act="start-practice"]').click()`);
  await sleep(900);
  out.title = await ev(`(document.querySelector('.session-head')||document.querySelector('main')).innerText.split('\\n').slice(0,3).join(' / ')`);
  out.q1 = await ev(`(()=>{const s=document.querySelector('.q-stem');return {stem:(s?s.innerText:'').replace(/\\s+/g,' ').slice(0,90),opts:document.querySelectorAll('.opt').length,imgs:document.querySelectorAll('.q-img').length,progress:[...document.querySelectorAll('.pager, .session-head .muted')].map(e=>e.innerText).join(' ') || null}})()`);
  await shot('v-session.png');
  // 退出练习 -> 考试设置
  await ev(`(()=>{const b=[...document.querySelectorAll('[data-act]')].find(e=>/退出/.test(e.innerText)); if(b)b.click(); return !!b})()`);
  await sleep(500);
  await ev(`document.querySelector('[data-route="exam"]').click()`);
  await sleep(600);
  out.paperChips = await ev(`[...document.querySelectorAll('[data-act="start-exam-paper"]')].map(e=>e.innerText+'@'+e.dataset.year).join(' | ')`);
  await shot('v-exam-setup.png');
  // 2020 整卷
  await ev(`document.querySelector('[data-act="start-exam-paper"][data-year="2020"]').click()`);
  await sleep(1000);
  out.examHead = await ev(`document.querySelector('main').innerText.split('\\n').slice(0,6).join(' / ')`);
  out.examCard = await ev(`(()=>{const m=document.querySelector('main').innerText.match(/答题卡[\\s\\S]{0,40}/); return m?m[0]:null})()`);
  out.examQ = await ev(`(()=>{const s=document.querySelector('.q-stem');return {stem:(s?s.innerText:'').replace(/\\s+/g,' ').slice(0,70),opts:document.querySelectorAll('.opt').length,imgs:document.querySelectorAll('.q-img').length}})()`);
  await shot('v-exam.png');
  console.log(JSON.stringify(out, null, 2));
  ws.close();
})();
