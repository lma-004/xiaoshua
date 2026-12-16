const { cdp } = require('./cdp');
(async () => {
  const { ev, ws } = await cdp();
  const out = [];
  const step = async (label, expr, wait = 300) => { out.push([label, await ev(expr)]); await new Promise(r => setTimeout(r, wait)); };

  await step('nav 章节练习', `(function(){const b=[...document.querySelectorAll('button,[data-act]')].find(e=>/章节练习/.test(e.textContent)&&e.tagName!=='BODY');if(b){b.click();return 'ok:'+b.tagName}else return 'none'})()`);
  await step('click 开始练习', `(function(){const b=[...document.querySelectorAll('button')].find(e=>/开始练习/.test(e.textContent));if(b){b.click();return 'ok'}return 'none'})()`, 600);
  await step('has opts', `document.querySelectorAll('[data-act="opt"]').length`);
  await step('click A', `(function(){const e=document.querySelector('[data-act="opt"][data-key="A"]');if(!e)return 'none';e.click();return 'ok'})()`);
  await step('A cls', `(document.querySelector('[data-key="A"]')||{}).className`);
  await step('click A again', `(function(){const e=document.querySelector('[data-act="opt"][data-key="A"]');if(!e)return 'none';e.click();return 'ok'})()`);
  await step('A cls after 2nd', `(document.querySelector('[data-key="A"]')||{}).className`);
  await step('click C', `(function(){const e=document.querySelector('[data-act="opt"][data-key="C"]');if(!e)return 'none';e.click();return 'ok'})()`);
  await step('A/C cls', `[(document.querySelector('[data-key="A"]')||{}).className,(document.querySelector('[data-key="C"]')||{}).className].join(' | ')`);
  console.log(out.map(([a, b]) => a + ' => ' + b).join('\n'));
  ws.close(); process.exit(0);
})();
