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
    /** 作答走事件日志：高频写入不再整份重写 state.json */
    logAnswer: (evt) => {
      assertApi();
      try { return api.logAnswer(evt); }
      catch (e) { return Promise.resolve({ ok: false, error: e.message }); }
    },
    importText: (text, source) => api.importBank({ text: text, source: source }),
    deleteFile: (file) => api.deleteBank(file),
    openDir: () => api.openBankDir(),
    pickFile: () => api.pickBankFile(),
    saveTemplate: (kind) => api.saveTemplate(kind),
    /* 题库包（批次 8）：预览 → 确认导入 → 启用/停用 → 导出/删除 */
    packPickFile: () => api.packPickFile(),
    packPickDir: () => api.packPickDir(),
    packPreview: (payload) => api.packPreview(payload),
    packPreviewDir: (dir) => api.packPreviewDir(dir),
    packCommit: (payload) => api.packCommit(payload),
    packSetEnabled: (payload) => api.packSetEnabled(payload),
    packDelete: (id) => api.packDelete(id),
    packExport: (id) => api.packExport(id),
    packOpenDir: () => api.packOpenDir(),
    exportState: (state) => api.exportState(state),
    importState: () => api.importState(),
    resetState: () => api.resetState(),
    /** AI 小助手（BYOK）：配置与请求都走主进程，渲染层不直接联网 */
    aiGetConfig: () => api.aiGetConfig(),
    aiSetConfig: (cfg) => api.aiSetConfig(cfg),
    aiTest: (cfg) => api.aiTest(cfg),
    aiChat: (payload) => api.aiChat(payload),
    /** 流式：主进程边算边推，onDelta 收增量；返回整段结果 */
    aiStream: (payload) => api.aiStream(payload),
    /** 用量账本：今天 / 累计的 token 与花费 */
    aiUsageGet: () => api.aiUsageGet(),
    aiUsageReset: () => api.aiUsageReset(),
    onAiStream: (cb) => api.onAiStream(cb),
    openExternal: (url) => api.openExternal(url),
    available: !!api
  };
})();
