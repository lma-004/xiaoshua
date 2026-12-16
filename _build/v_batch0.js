/* _build/v_batch0.js —— 批次 0 运行时核验（走真实 UI，不依赖内部变量） */
const { cdp } = require('./cdp.js');
const fs = require('node:fs');
const path = require('node:path');
const userData = path.join(process.env.APPDATA, '408-Quiz');
const evFile = path.join(userData, 'events.jsonl');
const snapFile = path.join(userData, 'snapshot.json');

const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const { ev, send, ws } = await cdp();
  const log = (k, v) => console.log(k + ' => ' + JSON.stringify(v));

  log('api.logAnswer', await ev('typeof window.Store.logAnswer'));
  log('api.importState', await ev('typeof window.Store.importState'));

  // 1. 图片协议：直接加载一张题库图
  log('quizimg.load', await ev(`new Promise(function(res){
    var im=new Image();
    im.onload=function(){res('ok '+im.naturalWidth+'x'+im.naturalHeight);};
    im.onerror=function(){res('error');};
    im.src='quizimg://bank/images/2021/6_1.jpg';
  })`));

  // 2. 进练习并答一题
  await ev(`(function(){var b=document.querySelector('[data-act="nav"][data-route="practice"]');if(b)b.click();})()`);
  await sleep(400);
  await ev(`(function(){var b=document.querySelector('[data-act="set-count"][data-value="10"]');if(b)b.click();})()`);
  await sleep(200);
  await ev(`(function(){var b=document.querySelector('[data-act="start-practice"]');if(b)b.click();})()`);
  await sleep(500);
  log('practice.opened', await ev(`!!document.querySelector('.q-stem')`));
  log('practice.idx', await ev(`(document.body.innerText.match(/第 \\d+\\/\\d+ 题/)||[''])[0]`));

  const qid = await ev(`(function(){
    var el=document.querySelector('[data-act="toggle-fav"]');
    return el?el.getAttribute('data-qid'):null;
  })()`);
  log('q.id', qid);

  // 选第一个选项并提交
  await ev(`(function(){var o=document.querySelector('[data-act="opt"]');if(o)o.click();})()`);
  await sleep(200);
  await ev(`(function(){var b=document.querySelector('[data-act="submit-answer"]');if(b)b.click();})()`);
  await sleep(400);
  log('verdict', await ev(`(function(){var v=document.querySelector('.verdict');return v?v.innerText:null;})()`));
  log('totalAttemptsText', await ev(`(function(){var m=document.body.innerText.match(/累计作答 \\d+ 次/);return m?m[0]:null;})()`));

  // 3. 键盘 F 收藏
  await ev(`(function(){document.dispatchEvent(new KeyboardEvent('keydown',{key:'f',bubbles:true}));})()`);
  await sleep(400);
  log('favText', await ev(`(function(){var b=document.querySelector('[data-act="toggle-fav"]');return b?b.innerText:null;})()`));

  // 4. 落盘结果
  await sleep(900);
  console.log('--- 磁盘 ---');
  console.log('events.exists => ' + fs.existsSync(evFile));
  if (fs.existsSync(evFile)) {
    const lines = fs.readFileSync(evFile, 'utf8').trim().split('\n').filter(Boolean);
    console.log('events.lines => ' + lines.length);
    console.log('events.last => ' + lines[lines.length - 1].slice(0, 300));
  }
  console.log('snapshot.exists => ' + fs.existsSync(snapFile));
  if (fs.existsSync(snapFile)) {
    const s = JSON.parse(fs.readFileSync(snapFile, 'utf8'));
    console.log('snapshot.version => ' + s.version + ' / scene=' + s.scene + ' / seq=' + (s.meta && s.meta.seq));
    console.log('snapshot.progress => ' + Object.keys(s.progress || {}).length + ' / wrong=' + Object.keys(s.wrong || {}).length + ' / fav=' + Object.keys(s.fav || {}).length);
    const p = qid && s.progress[qid];
    if (p) console.log('record => attempts=' + p.attempts + ' firstCorrect=' + p.firstCorrect + ' mastery=' + p.mastery + ' due=' + p.due + ' log=' + (p.log || []).length);
    else console.log('record => 该题暂无记录（可能尚未进快照）');
  }
  console.log('legacy.bak => ' + fs.existsSync(path.join(userData, 'state.json.bak')));

  // 5. 截图
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(__dirname, 'batch0-practice.png'), Buffer.from(shot.result.data, 'base64'));
  console.log('shot => _build/batch0-practice.png');
  ws.close();
  process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });
