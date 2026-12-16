/* _build/v_settings.js —— 设置页新增导入入口的核验 + 截图 */
const { cdp } = require('./cdp.js');
const fs = require('node:fs');
const path = require('node:path');
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const { ev, send, ws } = await cdp();
  await send('Page.reload', { ignoreCache: true });
  await sleep(2500);
  console.log('bootError => ' + JSON.stringify(await ev(`(function(){var e=document.querySelector('.empty');return e?e.innerText:null;})()`)));
  console.log('home.quoteCard => ' + JSON.stringify(await ev(`!!document.querySelector('.quote-en')`)));

  await ev(`(function(){var b=document.querySelector('[data-act="nav"][data-route="settings"]')||document.querySelector('[data-route="settings"]');if(b)b.click();})()`);
  await sleep(600);
  const txt = await ev(`document.getElementById('view').innerText.replace(/\\n+/g,' | ').slice(0, 600)`);
  console.log('settings.text => ' + JSON.stringify(txt));
  console.log('hasImport => ' + JSON.stringify(await ev(`!!document.querySelector('[data-act="import-data"]')`)));
  console.log('hasExport => ' + JSON.stringify(await ev(`!!document.querySelector('[data-act="export-data"]')`)));

  const shot = await send('Page.captureScreenshot', { format: 'png', fromSurface: false });
  if (shot && shot.result && shot.result.data) {
    fs.writeFileSync(path.join(__dirname, 'batch0-settings.png'), Buffer.from(shot.result.data, 'base64'));
    console.log('shot => _build/batch0-settings.png');
  }
  ws.close();
  process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });
