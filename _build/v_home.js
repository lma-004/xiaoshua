const { cdp } = require('./cdp');
const fs = require('fs');

(async () => {
  const { ev, send, ws } = await cdp();
  const txt = await ev(`document.querySelector('.quote') ? document.querySelector('.quote').innerText.replace(/\\n/g,' / ') : 'NO QUOTE'`);
  const box = await ev(`(function(){const e=document.querySelector('.quote');if(!e)return 'none';const r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height].map(Math.round).join(',')})()`);
  const err = await ev(`window.__err || 'none'`);
  console.log('QUOTE:', txt);
  console.log('BOX:', box);
  console.log('ERR:', err);
  const r = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('_build/home.png', Buffer.from(r.result.data, 'base64'));
  ws.close();
  process.exit(0);
})();
