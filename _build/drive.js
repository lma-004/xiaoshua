// 通过 CDP 驱动界面做冒烟测试：点击导航、抓文本、截图
const fs = require('fs');

async function main() {
  const list = await (await fetch('http://127.0.0.1:9222/json/list')).json();
  const page = list.find(p => p.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let id = 0;
  const pending = new Map();
  ws.addEventListener('message', ev => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  });
  await new Promise(r => ws.addEventListener('open', r));
  const send = (method, params) => new Promise(res => {
    const mid = ++id;
    pending.set(mid, res);
    ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
  });
  const evalJs = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails));
    return r.result && r.result.result ? r.result.result.value : undefined;
  };
  const shot = async (file) => {
    const r = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(file, Buffer.from(r.result.data, 'base64'));
    return file;
  };
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  await send('Runtime.enable');
  await send('Page.enable');

  const out = {};
  // 1) 首页
  out.home = await evalJs(`document.querySelector('.sidebar').innerText.replace(/\\s+/g,' ')`);
  await shot(process.env.TEMP + '\\v-home.png');

  // 2) 练习设置页：年份筛选
  await evalJs(`[...document.querySelectorAll('.nav-item')].find(e=>e.innerText.includes('练习')).click()`);
  await sleep(400);
  out.yearChips = await evalJs(`[...document.querySelectorAll('[data-act="set-year"]')].map(e=>e.innerText+'|'+e.dataset.value).join(', ')`);
  await shot(process.env.TEMP + '\\v-practice.png');

  // 3) 选题 2020 年，看第一题（带配图的单选）
  await evalJs(`[...document.querySelectorAll('[data-act="set-year"]')].find(e=>e.dataset.value==='2020').click()`);
  await sleep(300);
  out.poolHint = await evalJs(`(document.querySelector('.card .hint')||{}).innerText`);
  // 题量设为 47（该年题数）再开始
  await evalJs(`const i=document.querySelector('#setupCount')||document.querySelector('input[data-role="count"]'); if(i){i.value='47';i.dispatchEvent(new Event('change',{bubbles:true}));}`);
  await sleep(200);
  out.countVal = await evalJs(`(document.querySelector('input[type=number]')||{}).value`);
  await evalJs(`[...document.querySelectorAll('[data-act]')].filter(e=>/start-practice|开始练习/.test(e.innerText+e.dataset.act))[0].click()`);
  await sleep(900);
  out.q1 = await evalJs(`(()=>{const s=document.querySelector('.q-stem')||document.querySelector('.stem');return {stem:(s?s.innerText.slice(0,80):null), opts:[...document.querySelectorAll('.opt')].length, imgs:document.querySelectorAll('.q-img').length, title:(document.querySelector('.session-title')||{}).innerText}})()`);
  await shot(process.env.TEMP + '\\v-q1.png');

  // 4) 考试设置页：整卷模考
  await evalJs(`[...document.querySelectorAll('.nav-item')].find(e=>e.innerText.includes('考试')).click()`);
  await sleep(400);
  out.paperChips = await evalJs(`[...document.querySelectorAll('[data-act="start-exam-paper"]')].map(e=>e.innerText).join(' | ')`);
  await shot(process.env.TEMP + '\\v-exam-setup.png');

  // 5) 点 2020 年整卷，进考场
  await evalJs(`[...document.querySelectorAll('[data-act="start-exam-paper"]')].find(e=>e.dataset.year==='2020').click()`);
  await sleep(900);
  out.exam = await evalJs(`({body:document.body.innerText.slice(0,300), imgs:document.querySelectorAll('.q-img').length})`);
  await shot(process.env.TEMP + '\\v-exam.png');

  console.log(JSON.stringify(out, null, 2));
  ws.close();
}
main().catch(e => { console.error('ERR', e.message); process.exit(1); });
