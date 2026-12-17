const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const body = fs.readFileSync(path.join(__dirname, 'gpl-3.0.txt'), 'utf8').replace(/^\uFEFF/, '');
const head = [
  '小刷 (Xiaoshua) —— 考研 408 / 考公行测 刷题桌面程序',
  'Copyright (C) 2026 小刷的贡献者',
  '',
  '本程序是自由软件：你可以依据自由软件基金会发布的 GNU 通用公共许可证',
  '（第 3 版，或你选择的任何更新版本）的条款重新发布和/或修改它。',
  '',
  '本程序基于「有用」的希望发布，但不提供任何担保，甚至不提供适销性或',
  '特定用途适用性的默示担保。详见 GNU 通用公共许可证。',
  '',
  '随本程序应附有 GNU 通用公共许可证副本；如果没有，见 https://www.gnu.org/licenses/ 。',
  '',
  '========================================================================',
  '',
  ''
].join('\n');
fs.writeFileSync(path.join(root, 'LICENSE'), head + body, 'utf8');
console.log('LICENSE 写入完成', fs.statSync(path.join(root, 'LICENSE')).size, 'bytes');
