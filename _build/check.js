// 用程序自身的 core.js 校验落库后的题库（与界面同一套解析逻辑）
const fs = require('fs');
const path = require('path');
const os = require('os');
const Core = require('../src/js/core.js');

const bankDir = path.join(process.env.APPDATA, '408-Quiz', 'bank');
const files = fs.readdirSync(bankDir).filter(f => f.toLowerCase().endsWith('.json'));
let total = 0, errorsAll = [], imgMissing = [], byYear = {};
const bySubject = {};

files.forEach(f => {
  const parsed = Core.parseBankText(fs.readFileSync(path.join(bankDir, f), 'utf8'));
  const qs = parsed.questions.map(r => Core.normalizeQuestion(r)).filter(x => x.question).map(x => x.question);
  const dup = new Set();
  qs.forEach(q => {
    total++;
    bySubject[q.subject] = (bySubject[q.subject] || 0) + 1;
    (q.images || []).forEach(src => {
      const p = src.replace(/^file:\/\/\//, '').replace(/\//g, path.sep);
      if (!fs.existsSync(p)) imgMissing.push(q.id + ' -> ' + src);
    });
    q.options.forEach(o => {
      (o.text.match(/\[\[img:([^\]]+)\]\]/g) || []).forEach(mk => {
        const p = mk.slice(6, -2).replace(/^file:\/\/\//, '').replace(/\//g, path.sep);
        if (!fs.existsSync(p)) imgMissing.push(q.id + ' opt -> ' + p);
      });
      if (!o.text.trim()) errorsAll.push(q.id + ' 空选项');
    });
  });
  if (f.startsWith('真题')) byYear[f] = qs.length;
  parsed.errors.slice(0, 3).forEach(e => errorsAll.push(f + ': ' + e));
});

console.log('题库文件:', files.length);
console.log('题库总题数:', total);
console.log('各科:', JSON.stringify(bySubject));
console.log('真题年份:', JSON.stringify(byYear, null, 0));
console.log('解析错误:', errorsAll.length, errorsAll.slice(0, 8));
console.log('缺失图片:', imgMissing.length, imgMissing.slice(0, 5));

// 抽一道带图的题看落库形态
const d = JSON.parse(fs.readFileSync(path.join(bankDir, '真题2021.json'), 'utf8'));
const q = Core.normalizeQuestion(d.questions.find(x => (x.images || []).length)).question;
console.log('\n带图样例', q.id, '|', q.subject, '|', q.chapter, '|', q.type);
console.log('题干:', q.stem.slice(0, 80));
console.log('题图:', q.images);
console.log('答案:', Array.isArray(q.answer) ? q.answer.join('') : q.answer);
