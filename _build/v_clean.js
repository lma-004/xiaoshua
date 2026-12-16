const { cdp } = require('./cdp');
(async () => {
  const { ev, ws } = await cdp();
  const out = [];
  const step = async (label, expr, wait = 500) => { out.push([label, await ev(expr)]); await new Promise(r => setTimeout(r, wait)); };
  await step('quit exam', `(function(){
    const bs=[...document.querySelectorAll('button')];
    const e=bs.find(x=>/退出模考|退出/.test(x.textContent.trim()));
    if(e){e.click();return 'clicked'}return 'none:'+bs.map(x=>x.textContent.trim()).join(',')})()`, 600);
  await step('confirm', `(function(){
    const bs=[...document.querySelectorAll('button')];
    const c=bs.find(x=>/确定|确认|交卷|退出/.test(x.textContent.trim()));
    if(c){c.click();return 'clicked:'+c.textContent.trim()}return 'none:'+bs.map(x=>x.textContent.trim()).join(',')})()`, 700);
  await step('state keys', `JSON.stringify(Object.keys(JSON.parse(localStorage.getItem('408quiz.state.v1')||'{}')))`);
  console.log(out.map(([a, b]) => a + ' => ' + b).join('\n'));
  ws.close(); process.exit(0);
})();
