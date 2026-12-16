const { cdp } = require('./cdp');
(async () => {
  const { ev, ws } = await cdp();
  console.log(await ev(`document.body.innerText.slice(0,400)`));
  console.log('---ACTS---');
  console.log(await ev(`[...document.querySelectorAll('[data-act]')].map(e=>e.dataset.act).join(',')`));
  ws.close(); process.exit(0);
})();
