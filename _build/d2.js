const { cdp } = require('./cdp');
(async () => {
  const { ev, ws } = await cdp();
  console.log('URL', await ev(`location.href`));
  console.log('ROUTES', await ev(`[...document.querySelectorAll('.nav-item')].map(n=>n.dataset.route).join(',')`));
  console.log('HOME', await ev(`(()=>{document.querySelector('[data-route="home"]').click();return 'ok'})()`));
  await new Promise(r => setTimeout(r, 600));
  console.log('HOME TEXT', (await ev(`document.querySelector('main').innerText`)).replace(/\n+/g, ' | ').slice(0, 400));
  console.log('PRACTICE', await ev(`(()=>{document.querySelector('[data-route="practice"]').click();return 'ok'})()`));
  await new Promise(r => setTimeout(r, 600));
  const html = await ev(`document.querySelector('main').innerHTML`);
  console.log('SETUP HTML SNIP', html.slice(0, 2500));
  ws.close();
})();
