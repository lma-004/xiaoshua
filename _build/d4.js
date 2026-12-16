const { cdp } = require('./cdp');
(async () => {
  const { ev, ws } = await cdp();
  const html = await ev(`document.querySelector('main').innerHTML`);
  const i = html.indexOf('题量');
  console.log(html.slice(Math.max(0, i - 400), i + 2200));
  ws.close();
})();
