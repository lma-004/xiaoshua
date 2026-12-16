const { cdp } = require('./cdp');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const { ev, ws } = await cdp();
  const sample = '| 操作 | 栈内容 | 出栈 |\n| --- | --- | --- |\n| Push | a | |\n| Pop | | b |';
  const html = await ev('Md.render(' + JSON.stringify(sample) + ')');
  console.log('TABLE HTML:', html.slice(0, 300));
  console.log('LIST+BOLD:', (await ev('Md.render("- **答案：B**\\n- 解析 `code`")')).slice(0, 200));
  console.log('IMG:', (await ev('Md.render("前文[[img:file:///C:/x/a.jpg]]后文")')).slice(0, 200));
  ws.close();
})();
