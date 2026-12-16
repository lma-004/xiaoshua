/* 用程序内的 Markdown 渲染器把所有题目过一遍，抓结构性排版问题 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const BANK = path.join(process.env.APPDATA, '408-Quiz', 'bank');
const mdSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'js', 'md.js'), 'utf8');
const sandbox = { window: {} };
vm.createContext(sandbox);
vm.runInContext(mdSrc, sandbox);
const Md = sandbox.window.Md;

const issues = [];
function note(id, field, kind, detail) {
  issues.push({ id, field, kind, detail: String(detail).slice(0, 90).replace(/\n/g, '\\n') });
}

const files = fs.readdirSync(BANK).filter(f => /^真题\d{4}\.json$/.test(f));
let total = 0;
for (const f of files) {
  const data = JSON.parse(fs.readFileSync(path.join(BANK, f), 'utf8'));
  for (const q of data.questions) {
    total++;
    const fields = { stem: q.stem, answerText: q.answerText, explanation: q.explanation };
    (q.options || []).forEach((o, i) => (fields['opt' + 'ABCD'[i]] = o));
    for (const [field, text] of Object.entries(fields)) {
      if (!text) continue;
      const s = String(text);
      const html = Md.render(s);
      // 现在解析里有 $...$ 公式是正常的，要查的是"渲染完还漏在外面的符号"
      const plain = html.replace(/<[^>]+>/g, '');
      if (/\$/.test(plain)) note(q.id, field, 'dollar-left', plain.match(/.{0,30}\$.{0,30}/)[0]);
      if (/\\[a-zA-Z]{2,}/.test(plain)) note(q.id, field, 'cmd-left', plain.match(/.{0,20}\\[a-zA-Z]+.{0,20}/)[0]);
      if (/\[\[img:/.test(html)) note(q.id, field, 'raw-marker', '');
      const fences = (s.match(/^```/gm) || []).length;
      if (fences % 2) note(q.id, field, 'odd-fence', fences);
      if (/<pre class="md-pre"><code>\s*<\/code><\/pre>/.test(html)) note(q.id, field, 'empty-code', '');
      // 表格列数不一致
      for (const m of html.matchAll(/<table class="md-table">[\s\S]*?<\/table>/g)) {
        const th = (m[0].match(/<th>/g) || []).length;
        const rows = m[0].split('<tr>').slice(2);
        for (const r of rows) {
          const td = (r.match(/<td>/g) || []).length;
          if (td !== th) { note(q.id, field, 'table-cols', `th=${th} td=${td}`); break; }
        }
      }
      // 有 | 的行没被识别成表格（可能是残缺表格）
      const lines = s.split('\n');
      lines.forEach((ln, i) => {
        if ((ln.match(/\|/g) || []).length >= 3 && lines[i + 1] && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1]) === false) {
          const isCell = /^\s*\|/.test(ln);
          if (!isCell) note(q.id, field, 'loose-pipe', ln);
        }
      });
    }
  }
}

const byKind = {};
issues.forEach(i => (byKind[i.kind] = (byKind[i.kind] || 0) + 1));
console.log(`题目总数 ${total}`);
console.log('问题统计', byKind);
const groups = {};
issues.forEach(i => (groups[i.kind] = groups[i.kind] || []).push(i));
for (const [kind, list] of Object.entries(groups)) {
  console.log(`\n== ${kind} (${list.length}) 样例`);
  list.slice(0, 12).forEach(i => console.log(`  ${i.id} ${i.field} | ${i.detail}`));
}
