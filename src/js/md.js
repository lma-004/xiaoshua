/* 轻量 Markdown 渲染器：题干、选项、解析、参考答案统一走这里
   支持：# 标题、**加粗**、*斜体*、`代码`、```代码块、- / 1. 列表、> 引用、
         | 表格（含分隔行）、空行分段、[[img:...]] 配图标记、--- 分隔线 */
(function (global) {
  'use strict';

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function inline(s) {
    s = s.replace(/`([^`\n]+)`/g, '<code>$1</code>');
    s = s.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/(^|[^*\w])\*([^*\n]+)\*(?![*\w])/g, '$1<em>$2</em>');
    return s;
  }

  const SEP_RE = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;
  const ROW_RE = /\|/;

  function cells(line) {
    let s = line.trim();
    if (s.startsWith('|')) s = s.slice(1);
    if (s.endsWith('|')) s = s.slice(0, -1);
    return s.split('|').map(c => c.trim());
  }

  function render(text) {
    if (text == null) return '';
    const imgs = [];
    let src = String(text).replace(/\[\[img:([^\]]+)\]\]/g, (m, url) => {
      imgs.push(url);
      return '\u0000' + (imgs.length - 1) + '\u0000';
    });
    src = esc(src);
    const lines = src.replace(/\r\n?/g, '\n').split('\n');
    const out = [];
    let i = 0;
    let para = [];

    const flushPara = () => {
      if (!para.length) return;
      out.push('<p>' + para.map(inline).join('<br>') + '</p>');
      para = [];
    };

    while (i < lines.length) {
      const line = lines[i];
      const t = line.trim();

      // 代码块
      if (/^```/.test(t)) {
        flushPara();
        const buf = [];
        i++;
        while (i < lines.length && !/^```/.test(lines[i].trim())) { buf.push(lines[i]); i++; }
        i++;
        out.push('<pre class="md-pre"><code>' + buf.join('\n') + '</code></pre>');
        continue;
      }

      // 空行
      if (!t) { flushPara(); i++; continue; }

      // 分隔线
      if (/^(-{3,}|\*{3,}|_{3,})$/.test(t)) { flushPara(); out.push('<hr class="md-hr">'); i++; continue; }

      // 标题
      let m = /^(#{1,6})\s+(.*)$/.exec(t);
      if (m) {
        flushPara();
        const lv = Math.min(6, m[1].length + 2);   // # -> h3，避免压过页面标题
        out.push('<h' + lv + ' class="md-h">' + inline(m[2]) + '</h' + lv + '>');
        i++;
        continue;
      }

      // 表格：本行含 | 且下一行是分隔行
      if (ROW_RE.test(line) && i + 1 < lines.length && SEP_RE.test(lines[i + 1])) {
        flushPara();
        const head = cells(line);
        i += 2;
        const body = [];
        while (i < lines.length && ROW_RE.test(lines[i]) && lines[i].trim()) { body.push(cells(lines[i])); i++; }
        let html = '<table class="md-table"><thead><tr>' +
          head.map(c => '<th>' + inline(c) + '</th>').join('') + '</tr></thead><tbody>';
        body.forEach(r => {
          html += '<tr>' + head.map((_, k) => '<td>' + inline(r[k] || '') + '</td>').join('') + '</tr>';
        });
        out.push(html + '</tbody></table>');
        continue;
      }

      // 引用
      if (/^>\s?/.test(t)) {
        flushPara();
        const buf = [];
        while (i < lines.length && /^>\s?/.test(lines[i].trim())) { buf.push(lines[i].trim().replace(/^>\s?/, '')); i++; }
        out.push('<blockquote class="md-quote">' + buf.map(inline).join('<br>') + '</blockquote>');
        continue;
      }

      // 无序列表
      if (/^[-*+]\s+/.test(t)) {
        flushPara();
        const items = [];
        while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) { items.push(lines[i].trim().replace(/^[-*+]\s+/, '')); i++; }
        out.push('<ul class="md-list">' + items.map(x => '<li>' + inline(x) + '</li>').join('') + '</ul>');
        continue;
      }

      // 有序列表
      if (/^\d{1,2}[.)]\s+/.test(t)) {
        flushPara();
        const items = [];
        while (i < lines.length && /^\d{1,2}[.)]\s+/.test(lines[i].trim())) { items.push(lines[i].trim().replace(/^\d{1,2}[.)]\s+/, '')); i++; }
        out.push('<ol class="md-list">' + items.map(x => '<li>' + inline(x) + '</li>').join('') + '</ol>');
        continue;
      }

      para.push(line);
      i++;
    }
    flushPara();

    return out.join('').replace(/\u0000(\d+)\u0000/g, (m, k) =>
      '<img class="q-img" src="' + esc(imgs[Number(k)]) + '" alt="题目配图">');
  }

  global.Md = { render, esc };
})(window);
