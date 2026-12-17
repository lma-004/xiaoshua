/* tools/make-icon.js —— 用 build/icon.svg（大尺寸）+ build/icon-small.svg（小尺寸加粗版）生成全套图标
 * 用法：electron tools/make-icon.js
 * 产物：build/icon.png（1024）、build/icon.ico（256/128/64/48/32/24/16）、build/icons/*.png、src/icon.png（256，侧栏用）
 */
'use strict';
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const BIG = path.join(ROOT, 'build', 'icon.svg');
const SMALL = path.join(ROOT, 'build', 'icon-small.svg');
const SIZES = [256, 128, 64, 48, 32, 24, 16];

/** 把若干 PNG 打成 ICO（每条目直接用 PNG 数据，Vista 以后原生支持） */
function buildIco(pngs) {
  const count = pngs.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);   // 1 = icon
  header.writeUInt16LE(count, 4);
  const entries = Buffer.alloc(16 * count);
  let offset = 6 + 16 * count;
  pngs.forEach((p, i) => {
    const size = p.size >= 256 ? 0 : p.size;   // 256 记 0
    entries.writeUInt8(size, i * 16 + 0);
    entries.writeUInt8(size, i * 16 + 1);
    entries.writeUInt8(0, i * 16 + 2);
    entries.writeUInt8(0, i * 16 + 3);
    entries.writeUInt16LE(1, i * 16 + 4);
    entries.writeUInt16LE(32, i * 16 + 6);
    entries.writeUInt32LE(p.buf.length, i * 16 + 8);
    entries.writeUInt32LE(offset, i * 16 + 12);
    offset += p.buf.length;
  });
  return Buffer.concat([header, entries, ...pngs.map(p => p.buf)]);
}

app.commandLine.appendSwitch('no-sandbox');
app.disableHardwareAcceleration();

const sleep = ms => new Promise(r => setTimeout(r, ms));

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 16, height: 16, show: false, frame: false,
    transparent: true, backgroundColor: '#00000000',
    webPreferences: { offscreen: true }
  });

  /** 按目标尺寸原尺寸渲染 SVG，避免从 1024 缩放的糊边 */
  async function render(svgPath, size) {
    const svg = fs.readFileSync(svgPath, 'utf8')
      .replace(/width="1024" height="1024"/, 'width="' + size + '" height="' + size + '"');
    const html = '<!doctype html><meta charset="utf-8">' +
      '<style>html,body{margin:0;padding:0;background:transparent;overflow:hidden}' +
      'svg{width:' + size + 'px;height:' + size + 'px;display:block}</style>' + svg;
    win.setContentSize(size, size);
    await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
    await sleep(420);
    const img = await win.webContents.capturePage({ x: 0, y: 0, width: size, height: size });
    return img.toPNG();
  }

  const bigPng = await render(BIG, 1024);
  fs.writeFileSync(path.join(ROOT, 'build', 'icon.png'), bigPng);

  fs.mkdirSync(path.join(ROOT, 'build', 'icons'), { recursive: true });
  const pngs = [];
  for (const size of SIZES) {
    const src = size <= 48 ? SMALL : BIG;
    const buf = await render(src, size);
    pngs.push({ size, buf });
    fs.writeFileSync(path.join(ROOT, 'build', 'icons', size + '.png'), buf);
    console.log('  ' + size + 'px ← ' + path.basename(src) + ' (' + buf.length + ' B)');
  }
  fs.writeFileSync(path.join(ROOT, 'build', 'icon.ico'), buildIco(pngs));
  fs.writeFileSync(path.join(ROOT, 'src', 'icon.png'), await render(BIG, 256));
  console.log('完成：icon.ico ' + fs.statSync(path.join(ROOT, 'build', 'icon.ico')).size + ' B');
  app.quit();
});
app.on('window-all-closed', () => app.quit());
