async function main() {
  const list = await (await fetch('http://127.0.0.1:9222/json/list')).json();
  const page = list.find(p => p.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let id = 0; const pending = new Map();
  ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
  await new Promise(r => ws.addEventListener('open', r));
  const send = (method, params) => new Promise(res => { const mid = ++id; pending.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
  const ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true }); if (r.result.exceptionDetails) return 'EXC: ' + r.result.exceptionDetails.exception.description; return r.result.result.value; };
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  console.log('main text:', (await ev(`document.querySelector('main').innerText.slice(0,400)`)));
  console.log('home nav ->', await ev(`(()=>{const b=[...document.querySelectorAll('.nav-item')].find(e=>e.innerText.trim()==='首页'); if(!b) return 'no btn'; b.click(); return 'clicked';})()`));
  await sleep(500);
  console.log('home text:', await ev(`document.querySelector('main').innerText.slice(0,500)`));
  console.log('practice nav ->', await ev(`(()=>{const b=[...document.querySelectorAll('.nav-item')].find(e=>e.innerText.includes('章节练习')); if(!b) return 'no btn'; b.click(); return 'clicked';})()`));
  await sleep(500);
  console.log('setup text:', await ev(`document.querySelector('main').innerText.slice(0,900)`));
  console.log('chips:', await ev(`document.querySelectorAll('[data-act="set-year"]').length`));
  ws.close();
}
main();
