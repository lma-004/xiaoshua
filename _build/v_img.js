/* _build/v_img.js —— 单独核验 quizimg 协议与图片渲染 */
const { cdp } = require('./cdp.js');
const fs = require('node:fs');
const path = require('node:path');

(async () => {
  const { send, ws } = await cdp();
  const evalAsync = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.result.exceptionDetails) return 'EXC: ' + (r.result.exceptionDetails.exception && r.result.exceptionDetails.exception.description || '').slice(0, 200);
    return r.result.result.value;
  };

  const sample = await evalAsync(`(function(){
    var im=new Image();
    return new Promise(function(res){
      im.onload=function(){res('ok '+im.naturalWidth+'x'+im.naturalHeight+' '+im.src);};
      im.onerror=function(){res('error '+im.src);};
      im.src='quizimg://bank/images/2021/6_1.jpg';
    });
  })()`);
  console.log('quizimg.image => ' + JSON.stringify(sample));

  const fetched = await evalAsync(`fetch('quizimg://bank/images/2021/6_1.jpg').then(function(r){return r.status+' '+r.headers.get('content-type');}).catch(function(e){return 'fetch-error '+e.message;})`);
  console.log('quizimg.fetch => ' + JSON.stringify(fetched));

  // 打开一道带图题，检查 img 是否真的显示出尺寸
  await evalAsync(`(function(){
    document.querySelector('[data-act="nav"][data-route="practice"]').click();
  })()`);
  await new Promise(r => setTimeout(r, 500));
  const domImg = await evalAsync(`(function(){
    return new Promise(function(res){
      var tries=0;
      var t=setInterval(function(){
        var q=document.querySelector('.q-card');
        var im=document.querySelector('img.q-img');
        if(im && im.complete){ clearInterval(t); res({found:true,w:im.naturalWidth,h:im.naturalHeight,src:im.getAttribute('src')}); }
        if(++tries>40){ clearInterval(t); res({found:false}); }
      },100);
    });
  })()`);
  console.log('page.image => ' + JSON.stringify(domImg));
  ws.close();
  process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });
