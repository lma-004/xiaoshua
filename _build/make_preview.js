/* 生成排版预览页：把指定题目按程序里的样式渲染成静态 HTML（数据走 JSON，避免原始 HTML 解析干扰） */
const fs = require('fs');
const path = require('path');
const BANK = path.join(process.env.APPDATA, '408-Quiz', 'bank');
const ROOT = path.join(__dirname, '..');

const picks = process.argv.slice(2);

function loadQ(id) {
  const m = /^T(\d{4})-(\d{2})$/.exec(id);
  const data = JSON.parse(fs.readFileSync(path.join(BANK, `真题${m[1]}.json`), 'utf8'));
  return data.questions.find(q => q.id === id);
}

const items = picks.map(loadQ).filter(Boolean).map(q => ({
  id: q.id, type: q.type, subject: q.subject, stem: q.stem, options: q.options || [],
  answer: q.answer || '', explanation: q.explanation || '', answerText: q.answerText || '',
}));

const css = fs.readFileSync(path.join(ROOT, 'src', 'css', 'styles.css'), 'utf8');

const html = `<!doctype html><html><head><meta charset="utf-8">
<style>${css}
body{background:#f5f6f8;padding:18px;font-family:"Microsoft YaHei",sans-serif}
.card{background:#fff;border-radius:10px;padding:16px 20px;margin-bottom:16px;box-shadow:0 1px 4px rgba(0,0,0,.08)}
h2{font-size:14px;color:#888;margin:0 0 10px}
.stem{font-size:15px;line-height:1.75}
.opt{margin:4px 0;font-size:15px}
.expl{margin-top:12px;padding-top:10px;border-top:1px dashed #ddd;font-size:14px;color:#333}
.ans{font-size:15px;margin:8px 0 0}
</style></head><body><div id="root"></div>
<script src="../src/js/md.js"></script>
<script>
const DATA = ${JSON.stringify(items)};
const root = document.getElementById('root');
for (const q of DATA) {
  const card = document.createElement('section');
  card.className = 'card';
  const h = document.createElement('h2');
  h.textContent = q.id + ' · ' + (q.type === 'single' ? '单选' : '综合') + ' · ' + q.subject;
  card.appendChild(h);
  const stem = document.createElement('div');
  stem.className = 'stem';
  stem.innerHTML = Md.render(q.stem);
  card.appendChild(stem);
  if (q.options.length) {
    const box = document.createElement('div');
    box.className = 'opts';
    q.options.forEach((o, i) => {
      const d = document.createElement('div');
      d.className = 'opt';
      d.innerHTML = '<b>' + 'ABCD'[i] + '.</b> ' + Md.render(o);
      box.appendChild(d);
    });
    card.appendChild(box);
  }
  if (q.answer) {
    const p = document.createElement('p');
    p.className = 'ans';
    p.innerHTML = '<b>答案：</b>' + Md.render(q.answer);
    card.appendChild(p);
  }
  [q.explanation && ('<b>解析：</b>' + Md.render(q.explanation)), q.answerText && Md.render(q.answerText)]
    .filter(Boolean).forEach(htmlText => {
      const d = document.createElement('div');
      d.className = 'expl';
      d.innerHTML = htmlText;
      card.appendChild(d);
    });
  root.appendChild(card);
}
</script></body></html>`;

fs.writeFileSync(path.join(__dirname, 'preview.html'), html);
console.log('preview.html 已生成，题目：' + items.map(i => i.id).join(', '));
