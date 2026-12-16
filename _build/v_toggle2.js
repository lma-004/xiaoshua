const { cdp } = require('./cdp');
(async () => {
  const { ev, ws } = await cdp();
  const out = [];
  const step = async (label, expr, wait = 400) => { out.push([label, await ev(expr)]); await new Promise(r => setTimeout(r, wait)); };

  await step('quit practice', `(function(){
    const bs=[...document.querySelectorAll('button')];
    const exit=bs.find(e=>e.textContent.trim()==='退出');
    if(exit){exit.click();}
    return 'ok'})()`, 600);
  await step('confirm quit', `(function(){
    const bs=[...document.querySelectorAll('button')];
    const c=bs.find(e=>/确定|确认|退出/.test(e.textContent.trim())&&!/取消/.test(e.textContent));
    if(c){c.click();return 'clicked:'+c.textContent.trim()}
    return 'none:'+bs.map(e=>e.textContent.trim()).join(',')})()`, 600);
  await step('after quit acts', `[...document.querySelectorAll('[data-act]')].map(e=>e.dataset.act).join(',')`);
  await step('nav exam', `(function(){const b=[...document.querySelectorAll('button')].find(e=>/模拟考试/.test(e.textContent));if(b){b.click();return 'ok'}return 'none'})()`, 500);
  await step('start exam', `(function(){
    const bs=[...document.querySelectorAll('button')];
    const b=bs.find(e=>/开始|整卷|进入模考|立即/.test(e.textContent));
    if(b){b.click();return 'clicked:'+b.textContent.trim()}
    return 'none:'+bs.map(e=>e.textContent.trim()).join(',')})()`, 800);
  await step('exam opts count', `document.querySelectorAll('[data-act="exam-opt"]').length`);
  await step('click A', `(function(){const e=document.querySelector('[data-act="exam-opt"][data-key="A"]');if(!e)return 'none';e.click();return 'ok'})()`);
  await step('A cls', `(document.querySelector('[data-key="A"]')||{}).className`);
  await step('click A again', `(function(){const e=document.querySelector('[data-act="exam-opt"][data-key="A"]');if(!e)return 'none';e.click();return 'ok'})()`);
  await step('A cls after 2nd', `(document.querySelector('[data-key="A"]')||{}).className`);
  await step('done cells', `document.querySelectorAll('.sheet-cell.done').length`);
  console.log(out.map(([a, b]) => a + ' => ' + b).join('\n'));
  ws.close(); process.exit(0);
})();
