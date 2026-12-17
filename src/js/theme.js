/* theme.js —— 主题 / 版式 / 字号 开关（批次 0.5）
 * 在 app.js 之前引入；启动即应用上次选择，不闪白。
 * 偏好存 localStorage，不进 state.json（学习数据与外观偏好分开）。
 */
(function () {
  'use strict';

  const KEY = 'quiz.appearance.v1';
  const THEMES = ['classic', 'paper', 'dark', 'auto'];
  const THEME_LABEL = { classic: '经典', paper: '纸感', dark: '深色', auto: '跟随系统' };
  const LAYOUTS = ['card', 'paper'];
  const LAYOUT_LABEL = { card: '标准', paper: '试卷' };
  const FONT_SIZES = { s: 0.94, m: 1, l: 1.08 };
  const FONT_LABEL = { s: '小', m: '中', l: '大' };

  let prefs = { theme: 'classic', layout: 'card', fontSize: 'm' };
  let mql = null;

  function read() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return null;
      const o = JSON.parse(raw) || {};
      return {
        theme: THEMES.indexOf(o.theme) >= 0 ? o.theme : 'classic',
        layout: LAYOUTS.indexOf(o.layout) >= 0 ? o.layout : 'card',
        fontSize: Object.prototype.hasOwnProperty.call(FONT_SIZES, o.fontSize) ? o.fontSize : 'm'
      };
    } catch (e) { return null; }
  }

  function write() {
    try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch (e) { /* 忽略 */ }
  }

  function resolveTheme(theme) {
    if (theme !== 'auto') return theme;
    return (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'classic';
  }

  function apply() {
    const root = document.documentElement;
    const actual = resolveTheme(prefs.theme);
    root.setAttribute('data-theme', actual);
    root.setAttribute('data-theme-pref', prefs.theme);
    root.setAttribute('data-layout', prefs.layout);
    root.style.setProperty('--fs-scale', String(FONT_SIZES[prefs.fontSize] || 1));
    root.style.colorScheme = actual === 'dark' ? 'dark' : 'light';
    // 让 Windows 标题栏跟着主题变；prefs.theme 是「跟随系统」时交还给系统
    try {
      if (window.api && window.api.setNativeTheme) {
        window.api.setNativeTheme(prefs.theme === 'auto' ? 'system' : (actual === 'dark' ? 'dark' : 'light'));
      }
    } catch (e) { /* 忽略 */ }
  }

  function set(patch, opts) {
    prefs = Object.assign({}, prefs, patch || {});
    if (THEMES.indexOf(prefs.theme) < 0) prefs.theme = 'classic';
    if (LAYOUTS.indexOf(prefs.layout) < 0) prefs.layout = 'card';
    if (!Object.prototype.hasOwnProperty.call(FONT_SIZES, prefs.fontSize)) prefs.fontSize = 'm';
    write();
    apply();
    if (!(opts && opts.silent) && window.UI && window.UI.toast) {
      const bits = [];
      if (patch && patch.theme) bits.push('主题：' + THEME_LABEL[prefs.theme]);
      if (patch && patch.layout) bits.push('版式：' + LAYOUT_LABEL[prefs.layout]);
      if (patch && patch.fontSize) bits.push('字号：' + FONT_LABEL[prefs.fontSize]);
      if (bits.length) window.UI.toast(bits.join(' · '));
    }
    return getState();
  }

  function getState() {
    return {
      theme: prefs.theme,
      layout: prefs.layout,
      fontSize: prefs.fontSize,
      actualTheme: resolveTheme(prefs.theme),
      themes: THEMES.map(function (k) { return { key: k, label: THEME_LABEL[k] }; }),
      fontSizeLabel: FONT_LABEL[prefs.fontSize]
    };
  }

  /** 设置页主题卡 HTML：缩略图纯 CSS 画，不加载图片 */
  function pickerHtml() {
    const s = getState();
    const cards = THEMES.map(function (k) {
      const on = s.theme === k;
      return '<button class="theme-card' + (on ? ' on' : '') + '" data-act="set-theme" data-theme="' + k + '">' +
        '<span class="theme-thumb thumb-' + k + '"><i></i><i></i><i></i><i></i></span>' +
        '<span class="theme-name">' + THEME_LABEL[k] + '</span>' +
        (on ? '<span class="theme-check">✓</span>' : '') +
        '</button>';
    }).join('');

    const fontBtns = Object.keys(FONT_SIZES).map(function (k) {
      return '<button class="seg-btn' + (s.fontSize === k ? ' on' : '') + '" data-act="set-font" data-size="' + k + '">' + FONT_LABEL[k] + '</button>';
    }).join('');

    const paperOn = s.layout === 'paper';

    return '<div class="theme-row">' + cards + '</div>' +
      '<div class="list-row"><div class="grow"><div class="t">字号</div><div class="m">只影响题干与正文，不改变排版结构</div></div>' +
      '<div class="seg">' + fontBtns + '</div></div>' +
      '<div class="list-row"><div class="grow"><div class="t">试卷版式</div><div class="m">选项用细线分隔、代码块带左侧竖线，更像纸卷</div></div>' +
      '<button class="switch' + (paperOn ? ' on' : '') + '" data-act="toggle-layout" aria-pressed="' + paperOn + '"><i></i></button></div>';
  }

  function init() {
    const saved = read();
    if (saved) prefs = saved;
    apply();
    if (window.matchMedia) {
      mql = window.matchMedia('(prefers-color-scheme: dark)');
      const onChange = function () { if (prefs.theme === 'auto') apply(); };
      if (mql.addEventListener) mql.addEventListener('change', onChange);
      else if (mql.addListener) mql.addListener(onChange);
    }
  }

  init();

  window.Theme = {
    THEMES: THEMES,
    THEME_LABEL: THEME_LABEL,
    FONT_LABEL: FONT_LABEL,
    init: init,
    apply: apply,
    set: set,
    getState: getState,
    pickerHtml: pickerHtml
  };
})();
