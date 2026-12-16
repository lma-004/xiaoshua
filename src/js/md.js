/* 轻量 Markdown 渲染器：题干、选项、解析、参考答案、AI 回答统一走这里
   支持：# 标题、**加粗**、*斜体*、`代码`、```代码块、- / 1. 列表（含一层缩进）、> 引用、
         | 表格（分隔行可省略）、空行分段、[[img:...]] 配图标记、--- 分隔线、
         数学公式：$...$ / \(...\) 行内，$$...$$ / \[...\] 独占一行（\frac、上下标、常用符号转成排版）
   不引外部依赖，保证离线可用。 */
(function (global) {
  'use strict';

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /* ---------------- 数学公式：把常用 LaTeX 转成能看的排版 ---------------- */

  const TEX_SYMBOLS = {
    times: '×', div: '÷', cdot: '·', cdots: '⋯', ldots: '…', dots: '…', vdots: '⋮',
    le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', neq: '≠', approx: '≈', equiv: '≡',
    lt: '<', gt: '>', sim: '∼', propto: '∝', infty: '∞',
    pm: '±', mp: '∓', sum: '∑', prod: '∏', int: '∫', partial: '∂', nabla: '∇',
    to: '→', rightarrow: '→', leftarrow: '←', Rightarrow: '⇒', Leftarrow: '⇐',
    leftrightarrow: '↔', iff: '⇔', implies: '⇒', mapsto: '↦',
    in: '∈', notin: '∉', subset: '⊂', subseteq: '⊆', supset: '⊃', cup: '∪', cap: '∩',
    emptyset: '∅', forall: '∀', exists: '∃', neg: '¬', land: '∧', lor: '∨',
    oplus: '⊕', otimes: '⊗', circ: '∘', bullet: '•', star: '⋆',
    angle: '∠', perp: '⊥', parallel: '∥', triangle: '△', square: '□',
    alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε',
    zeta: 'ζ', eta: 'η', theta: 'θ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ',
    pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', phi: 'φ', varphi: 'ϕ', chi: 'χ',
    psi: 'ψ', omega: 'ω', Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ',
    Pi: 'Π', Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
    lfloor: '⌊', rfloor: '⌋', lceil: '⌈', rceil: '⌉', langle: '〈', rangle: '〉',
    quad: ' ', qquad: '  ', '%': '%', '$': '$', '&': '&', '#': '#', '_': '_',
    log: 'log', ln: 'ln', lg: 'lg', exp: 'exp', max: 'max', min: 'min', lim: 'lim',
    sin: 'sin', cos: 'cos', tan: 'tan', cot: 'cot', arcsin: 'arcsin', arccos: 'arccos',
    mod: 'mod', gcd: 'gcd', lcm: 'lcm', det: 'det', prime: '′', degree: '°',
    because: '∵', therefore: '∴', colon: ':', vert: '|', mid: '|',
    textbf: '', mathbf: '', bm: '', displaystyle: '', textstyle: '', limits: '', nolimits: ''
  };

  function tex(src) {
    let t = String(src || '');
    // 结构类命令：先处理掉，避免后面按字母替换弄脏
    t = t.replace(/\\(?:left|right|big|Big|bigg|Bigg)\s*/g, '');
    t = t.replace(/\\(?:begin|end)\{[a-zA-Z*]+\}/g, '');
    t = t.replace(/\\\\/g, '<br>');
    t = t.replace(/\\(?:text|mathrm|mathbf|mathit|operatorname|mathsf|texttt)\s*\{([^{}]*)\}/g, '$1');
    // 上横线 / 下横线（常见于逻辑非、平均）
    t = t.replace(/\\overline\{([^{}]*)\}/g, '<span class="md-overline">$1</span>');
    t = t.replace(/\\bar\{([^{}]*)\}/g, '<span class="md-overline">$1</span>');
    t = t.replace(/\\vec\{([^{}]*)\}/g, '<span class="md-vec">$1</span>');
    // 开方
    t = t.replace(/\\sqrt\{([^{}]*)\}/g, '<span class="md-sqrt">√<span class="md-overline">$1</span></span>');
    // 组合数
    t = t.replace(/\\binom\{([^{}]*)\}\{([^{}]*)\}/g, '<span class="md-bin">(<span class="md-frac"><span class="md-num">$1</span><span class="md-den">$2</span></span>)</span>');
    // 分数：反复处理由内向外的 {a}{b}
    let guard = 0;
    while (/\\[dt]?frac\{[^{}]*\}\{[^{}]*\}/.test(t) && guard++ < 12) {
      t = t.replace(/\\[dt]?frac\{([^{}]*)\}\{([^{}]*)\}/g,
        '<span class="md-frac"><span class="md-num">$1</span><span class="md-den">$2</span></span>');
    }
    // 空格类命令
    t = t.replace(/\\[,;:! ]/g, ' ');
    t = t.replace(/\\\\(?![a-zA-Z])/g, '');
    // 剩余反斜杠命令按符号表替换
    t = t.replace(/\\([a-zA-Z]+|\S)/g, (m, name) => (Object.prototype.hasOwnProperty.call(TEX_SYMBOLS, name) ? TEX_SYMBOLS[name] : name));
    // 上下标：支持 {…} 和单字符
    t = t.replace(/\^\{([^{}]*)\}/g, '<sup>$1</sup>');
    t = t.replace(/_\{([^{}]*)\}/g, '<sub>$1</sub>');
    t = t.replace(/\^([A-Za-z0-9+\-])/g, '<sup>$1</sup>');
    t = t.replace(/_([A-Za-z0-9+\-])/g, '<sub>$1</sub>');
    // 收尾：清理残留的大括号与多余空白
    t = t.replace(/[{}]/g, '');
    return t.replace(/[ \t]{2,}/g, ' ');
  }

  /* ---------------- 行内 ---------------- */

  function inline(s) {
    // 行内公式占位符原样保留（后面统一替换）
    let t = String(s);
    t = t.replace(/`([^`\n]+)`/g, '<code class="md-code">$1</code>');
    t = t.replace(/\*\*\*([^*\n]+)\*\*\*/g, '<strong><em>$1</em></strong>');
    t = t.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
    t = t.replace(/__([^_\n]+)__/g, '<strong>$1</strong>');
    t = t.replace(/(^|[^*\w])\*([^*\n]+)\*(?![*\w])/g, '$1<em>$2</em>');
    // [文字](链接)：正文里只显示文字，链接跟在小括号里，避免点击跑丢
    t = t.replace(/\[([^\]\n]{1,60})\]\((https?:\/\/[^\s)]+)\)/g, '$1 <span class="md-link">($2)</span>');
    return t;
  }

  const SEP_RE = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;
  const ROW_RE = /\|/;

  /** $…$ 逐对扫描：只有像公式的才抽出来，价格等原样留下 */
  function scanInlineMath(src, maths) {
    let out = '';
    let i = 0;
    while (i < src.length) {
      const ch = src[i];
      if (ch !== '$') { out += ch; i++; continue; }
      const end = src.indexOf('$', i + 1);
      if (end < 0) { out += ch; i++; continue; }
      const body = src.slice(i + 1, end);
      // 判据：body 里有中文（且没有强数学信号）就不是公式——「花 $5 买不到」不会被吃；
      // 而 $m$、$127$、$-1,0,1$、$\frac{..}{..}$、$带宽=总线宽度$ 这些都要排版。
      const bodyNoText = body.replace(/\\(?:text|mathrm|mathbf|textit)\{[^}]*\}/g, '');
      const hasCJK = /[\u3400-\u9fff\uff00-\uffef]/.test(bodyNoText);
      const strongMath = /[\\^_=|]|\d\s*[-+]\s*\d|[-+]\s*\d/.test(bodyNoText);
      const looksMath = body.trim().length > 0 && body.length <= 160 && body.indexOf('\n') < 0 &&
        (!hasCJK || strongMath);
      if (!looksMath) { out += ch; i++; continue; }
      maths.push({ body: body, block: false });
      out += '\u0001' + (maths.length - 1) + '\u0001';
      i = end + 1;
    }
    return out;
  }

  function cells(line) {
    let s = line.trim();
    if (s.startsWith('|')) s = s.slice(1);
    if (s.endsWith('|')) s = s.slice(0, -1);
    return s.split('|').map(c => c.trim());
  }

  function render(text) {
    if (text == null) return '';
    const imgs = [];
    const maths = [];
    let src = String(text).replace(/\[\[img:([^\]]+)\]\]/g, (m, url) => {
      imgs.push(url);
      return '\u0000' + (imgs.length - 1) + '\u0000';
    });

    // 公式先抽成占位符：$$…$$ / \[…\] 独占一行，$…$ / \(…\) 行内
    src = src.replace(/\$\$([\s\S]+?)\$\$/g, (m, body) => {
      maths.push({ body: body, block: true });
      return '\n\u0001' + (maths.length - 1) + '\u0001\n';
    });
    src = src.replace(/\\\[([\s\S]+?)\\\]/g, (m, body) => {
      maths.push({ body: body, block: true });
      return '\n\u0001' + (maths.length - 1) + '\u0001\n';
    });
    src = src.replace(/\\\(([\s\S]+?)\\\)/g, (m, body) => {
      maths.push({ body: body, block: false });
      return '\u0001' + (maths.length - 1) + '\u0001';
    });
    // $…$：逐对扫描，只有像公式的才替换（价格、金额原样保留，且不会误吃后面的公式）
    src = scanInlineMath(src, maths);

    // 引用块的 > 先换成哨兵，避免被 esc 成 &gt; 后认不出来
    src = src.replace(/^([ \t]*)>[ \t]?/gm, '$1\u0003 ');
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

    /** 单独一行的公式 */
    const loneMath = (t) => {
      const m = /^\u0001(\d+)\u0001$/.exec(t);
      return m ? Number(m[1]) : -1;
    };

    const listBlock = () => {
      // 收集同类型的列表行，支持一层缩进
      const ordered = /^\d{1,2}[.)]\s+/.test(lines[i].trim());
      const itemRe = ordered ? /^\d{1,2}[.)]\s+/ : /^[-*+]\s+/;
      const items = [];
      while (i < lines.length) {
        const raw = lines[i];
        if (!raw.trim()) break;
        const indent = (raw.match(/^\s*/) || [''])[0].length;
        const tt = raw.trim();
        if (!itemRe.test(tt)) break;
        const text = tt.replace(itemRe, '');
        if (indent >= 2 && items.length) {
          const last = items[items.length - 1];
          (last.children = last.children || []).push(text);
        } else {
          items.push({ text: text, children: [] });
        }
        i++;
      }
      const tag = ordered ? 'ol' : 'ul';
      return '<' + tag + ' class="md-list">' + items.map(it =>
        '<li>' + inline(it.text) +
        (it.children.length ? '<ul class="md-list">' + it.children.map(c => '<li>' + inline(c) + '</li>').join('') + '</ul>' : '') +
        '</li>').join('') + '</' + tag + '>';
    };

    while (i < lines.length) {
      const line = lines[i];
      const t = line.trim();

      // 独占一行的公式
      const mid = loneMath(t);
      if (mid >= 0) {
        flushPara();
        out.push('<div class="md-math-block">' + tex(maths[mid].body) + '</div>');
        i++;
        continue;
      }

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

      // 表格：有分隔行，或有连续两行以上都带 |
      const hasSep = i + 1 < lines.length && SEP_RE.test(lines[i + 1]) && ROW_RE.test(line);
      let pipeRun = 0;
      if (!hasSep && ROW_RE.test(line)) {
        let k = i;
        while (k < lines.length && ROW_RE.test(lines[k]) && lines[k].trim()) { pipeRun++; k++; }
      }
      if (hasSep || pipeRun >= 2) {
        flushPara();
        const head = cells(line);
        i += hasSep ? 2 : 1;
        const body = [];
        while (i < lines.length && ROW_RE.test(lines[i]) && lines[i].trim()) { body.push(cells(lines[i])); i++; }
        let html = '<table class="md-table"><thead><tr>' +
          head.map(c => '<th>' + inline(c) + '</th>').join('') + '</tr></thead><tbody>';
        body.forEach(r => {
          html += '<tr>' + head.map((_, k) => '<td>' + inline(r[k] || '') + '</td>').join('') + '</tr>';
        });
        out.push('<div class="md-table-wrap">' + html + '</tbody></table></div>');
        continue;
      }

      // 引用
      if (/^\u0003\s?/.test(t)) {
        flushPara();
        const buf = [];
        while (i < lines.length && /^\u0003\s?/.test(lines[i].trim())) {
          buf.push(lines[i].trim().replace(/^\u0003\s?/, ''));
          i++;
        }
        out.push('<blockquote class="md-quote">' + buf.map(inline).join('<br>') + '</blockquote>');
        continue;
      }

      // 列表（无序 / 有序，含一层缩进）
      if (/^[-*+]\s+/.test(t) || /^\d{1,2}[.)]\s+/.test(t)) {
        flushPara();
        out.push(listBlock());
        continue;
      }

      para.push(line);
      i++;
    }
    flushPara();

    let html = out.join('');
    // 行内公式（可能在段落、列表、表格里）
    html = html.replace(/\u0001(\d+)\u0001/g, (m, k) => {
      const item = maths[Number(k)];
      if (!item) return '';
      return item.block ? '<div class="md-math-block">' + tex(item.body) + '</div>' : '<span class="md-math">' + tex(item.body) + '</span>';
    });
    // 配图
    return html.replace(/\u0000(\d+)\u0000/g, (m, k) =>
      '<img class="q-img" src="' + esc(imgs[Number(k)]) + '" alt="题目配图">');
  }

  global.Md = { render, esc, tex };
})(window);
