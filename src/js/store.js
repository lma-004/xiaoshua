/* store.js —— 数据层：包装主进程 IPC，负责题库读取与学习数据持久化 */
(function () {
  'use strict';

  const api = window.api;
  let pending = null;
  let timer = null;
  let saving = false;

  function assertApi() {
    if (!api) throw new Error('未检测到 Electron 环境（请用 npm start 启动本程序，而不是直接用浏览器打开）');
  }

  async function info() { assertApi(); return api.info(); }
  async function loadBank() { assertApi(); return api.loadBank(); }
  async function loadState() { assertApi(); return api.loadState(); }

  /** 延迟写盘，避免每次点击都触发 IO */
  function saveState(state, immediate) {
    pending = state;
    if (immediate) return flush();
    if (timer) clearTimeout(timer);
    timer = setTimeout(flush, 600);
    return Promise.resolve({ ok: true, queued: true });
  }

  async function flush() {
    if (!pending || saving) return { ok: true };
    const snapshot = pending;
    pending = null;
    saving = true;
    try {
      const r = await api.saveState(snapshot);
      if (!r.ok) { pending = pending || snapshot; UI.toast('保存失败：' + (r.error || '未知错误')); }
      return r;
    } catch (e) {
      UI.toast('保存失败：' + e.message);
      return { ok: false, error: e.message };
    } finally {
      saving = false;
    }
  }

  window.Store = {
    info, loadBank, loadState, saveState, flush,
    importText: (text, source) => api.importBank({ text: text, source: source }),
    deleteFile: (file) => api.deleteBank(file),
    openDir: () => api.openBankDir(),
    pickFile: () => api.pickBankFile(),
    saveTemplate: (kind) => api.saveTemplate(kind),
    exportState: (state) => api.exportState(state),
    resetState: () => api.resetState(),
    available: !!api
  };
})();
