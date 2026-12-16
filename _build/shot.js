/* 用 Electron 无头模式打开预览页并整页截图 */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

app.disableHardwareAcceleration();
app.commandLine.appendSwitch('force-device-scale-factor', '1');
app.commandLine.appendSwitch('high-dpi-support', '1');

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 900, height: 1200, show: false, useContentSize: true,
  });
  await win.loadFile(path.join(__dirname, 'preview.html'));
  await new Promise(r => setTimeout(r, 800));
  const height = await win.webContents.executeJavaScript('document.body.scrollHeight');
  win.setContentSize(900, Math.min(5600, height + 20));
  await new Promise(r => setTimeout(r, 500));
  const img = await win.webContents.capturePage();
  const out = path.join(__dirname, 'preview.png');
  fs.writeFileSync(out, img.toPNG());
  console.log('已保存截图', out, img.getSize());
  app.quit();
});
