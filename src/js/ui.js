/* ui.js —— 视图工具：转义、提示、弹层、图表、格式化 */
(function () {
  'use strict';

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function pct(x, digits) {
    const d = digits == null ? 0 : digits;
    if (!isFinite(x)) return '—';
    return (x * 100).toFixed(d) + '%';
  }

  function num(n) {
    return (n == null || isNaN(n)) ? '—' : String(n);
  }

  let toastTimer = null;
  function toast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
  }

  let modalEl = null;
  function closeModal() {
    const root = document.getElementById('modalRoot');
    if (root) root.innerHTML = '';
    modalEl = null;
  }

  /**
   * 弹层
   * @param {Object} o {title, body(html), buttons:[{label,cls,act,value}], onMount(fn)}
   */
  function modal(o) {
    const root = document.getElementById('modalRoot');
    const btns = (o.buttons || [{ label: '知道了', cls: 'btn-primary', act: 'close-modal' }])
      .map(b => '<button class="btn ' + (b.cls || '') + '" data-act="' + (b.act || 'close-modal') + '" data-value="' + esc(b.value || '') + '">' + esc(b.label) + '</button>')
      .join('');
    root.innerHTML =
      '<div class="modal-mask" data-act="modal-mask">' +
        '<div class="modal">' +
          '<div class="modal-head">' + esc(o.title || '提示') + '</div>' +
          '<div class="modal-body">' + (o.body || '') + '</div>' +
          '<div class="modal-foot">' + btns + '</div>' +
        '</div>' +
      '</div>';
    modalEl = root.querySelector('.modal');
    if (o.onMount) o.onMount(modalEl);
  }

  function confirmBox(title, text, okLabel) {
    return new Promise(resolve => {
      modal({
        title: title,
        body: '<div>' + esc(text) + '</div>',
        buttons: [
          { label: '取消', cls: 'btn-ghost', act: 'confirm-no' },
          { label: okLabel || '确定', cls: 'btn-primary', act: 'confirm-yes' }
        ]
      });
      const root = document.getElementById('modalRoot');
      const handler = e => {
        const b = e.target.closest('[data-act]');
        if (!b) return;
        if (b.dataset.act === 'confirm-yes') { root.removeEventListener('click', handler); closeModal(); resolve(true); }
        else if (b.dataset.act === 'confirm-no' || b.dataset.act === 'modal-mask') { root.removeEventListener('click', handler); closeModal(); resolve(false); }
      };
      root.addEventListener('click', handler);
    });
  }

  /** 秒 → mm:ss / h:mm:ss */
  function clock(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
    const p = n => (n < 10 ? '0' + n : '' + n);
    return h > 0 ? h + ':' + p(m) + ':' + p(ss) : p(m) + ':' + p(ss);
  }

  function humanDuration(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    if (s < 60) return s + ' 秒';
    const m = Math.floor(s / 60);
    if (m < 60) return m + ' 分 ' + (s % 60) + ' 秒';
    return Math.floor(m / 60) + ' 小时 ' + (m % 60) + ' 分';
  }

  function dateTime(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (isNaN(d)) return '—';
    const p = n => (n < 10 ? '0' + n : '' + n);
    return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  /* ---------- 图表（纯 SVG，无第三方依赖） ---------- */

  /** 折线/面积图：points = [{label, value}] */
  function lineChart(points, opt) {
    const o = Object.assign({ height: 180, color: '#2f6fed', unit: '', minMax: null }, opt || {});
    const W = 660, H = o.height;
    const padL = 34, padR = 12, padT = 12, padB = 26;
    const iw = W - padL - padR, ih = H - padT - padB;
    const vals = points.map(p => Number(p.value) || 0);
    const rawMax = Math.max.apply(null, vals.concat([o.minMax || 0]));
    // 取整刻度，避免出现 1、1、2、2 这种重复坐标
    const step = Math.max(1, Math.ceil(rawMax / 4));
    const max = step * 4;
    const stepX = points.length > 1 ? iw / (points.length - 1) : 0;
    const xy = points.map((p, i) => [padL + i * stepX, padT + ih - (Number(p.value) || 0) / max * ih]);

    const grid = [0, 0.25, 0.5, 0.75, 1].map(t => {
      const y = padT + ih - t * ih;
      return '<line x1="' + padL + '" y1="' + y.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + y.toFixed(1) +
        '" stroke="#eef1f7" stroke-width="1"/>' +
        '<text x="' + (padL - 6) + '" y="' + (y + 3.5).toFixed(1) + '" text-anchor="end" font-size="9" fill="#a3abbd">' +
        Math.round(max * t) + '</text>';
    }).join('');

    const line = xy.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
    const area = line + ' L' + xy[xy.length - 1][0].toFixed(1) + ' ' + (padT + ih) + ' L' + xy[0][0].toFixed(1) + ' ' + (padT + ih) + ' Z';
    const dots = xy.map(p => '<circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="2.6" fill="#fff" stroke="' + o.color + '" stroke-width="2"/>').join('');
    const labels = points.map((p, i) => {
      if (points.length > 8 && i % 2 !== 0 && i !== points.length - 1) return '';
      return '<text x="' + xy[i][0].toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle" font-size="9" fill="#a3abbd">' + esc(p.label) + '</text>';
    }).join('');

    const uid = 'g' + Math.random().toString(36).slice(2, 7);
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" height="' + H + '" preserveAspectRatio="xMidYMid meet">' +
      '<defs><linearGradient id="' + uid + '" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0%" stop-color="' + o.color + '" stop-opacity="0.18"/>' +
      '<stop offset="100%" stop-color="' + o.color + '" stop-opacity="0"/>' +
      '</linearGradient></defs>' + grid +
      '<path d="' + area + '" fill="url(#' + uid + ')"/>' +
      '<path d="' + line + '" fill="none" stroke="' + o.color + '" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>' +
      dots + labels + '</svg>';
  }

  /** 环形图：segments=[{label,value,color}] */
  function donut(segments, opt) {
    const o = Object.assign({ size: 150, thickness: 16, centerTop: '', centerSub: '' }, opt || {});
    const total = segments.reduce((s, x) => s + (Number(x.value) || 0), 0);
    const r = (o.size - o.thickness) / 2, c = o.size / 2;
    const circ = 2 * Math.PI * r;
    let offset = 0;
    const ring = segments.map(seg => {
      const v = Number(seg.value) || 0;
      const frac = total ? v / total : 0;
      const dash = frac * circ;
      const el = '<circle cx="' + c + '" cy="' + c + '" r="' + r + '" fill="none" stroke="' + seg.color +
        '" stroke-width="' + o.thickness + '" stroke-dasharray="' + dash.toFixed(2) + ' ' + (circ - dash).toFixed(2) +
        '" stroke-dashoffset="' + (-offset).toFixed(2) + '" transform="rotate(-90 ' + c + ' ' + c + ')"/>';
      offset += dash;
      return el;
    }).join('');
    return '<svg width="' + o.size + '" height="' + o.size + '" viewBox="0 0 ' + o.size + ' ' + o.size + '">' +
      '<circle cx="' + c + '" cy="' + c + '" r="' + r + '" fill="none" stroke="#eef1f7" stroke-width="' + o.thickness + '"/>' +
      ring +
      '<text x="' + c + '" y="' + (c - 2) + '" text-anchor="middle" font-size="19" font-weight="600" fill="#1e2532">' + esc(o.centerTop) + '</text>' +
      '<text x="' + c + '" y="' + (c + 15) + '" text-anchor="middle" font-size="10" fill="#8b93a7">' + esc(o.centerSub) + '</text>' +
      '</svg>';
  }

  window.UI = {
    esc, pct, num, toast, modal, closeModal, confirmBox, clock, humanDuration, dateTime, lineChart, donut
  };
})();
