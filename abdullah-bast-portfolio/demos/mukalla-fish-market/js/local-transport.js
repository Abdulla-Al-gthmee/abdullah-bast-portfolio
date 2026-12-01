(function (root) {
  'use strict';

  const market = root.MFM = root.MFM || {};
  const script = new URL('../runtime/worker.mjs', document.currentScript.src);
  const notice = document.getElementById('localStatus');
  const pending = new Map();
  let worker;
  let sequence = 0;
  let startupTimer;

  function stop(failed) {
    if (failed !== worker) return;
    clearTimeout(startupTimer);
    failed.terminate();
    worker = undefined;
    notice.textContent = 'تعذّر تجهيز نسخة التجربة. أعد المحاولة.';
    for (const request of pending.values()) request.reject(new Error('Local market unavailable'));
    pending.clear();
  }

  function connect() {
    notice.textContent = 'جارٍ تجهيز بيانات التجربة…';
    let local;
    try {
      local = new Worker(script, { type: 'module' });
    } catch (error) {
      notice.textContent = 'تعذّر تجهيز نسخة التجربة.';
      throw error;
    }
    startupTimer = setTimeout(() => stop(local), 60_000);
    local.addEventListener('error', () => stop(local));
    local.addEventListener('message', ({ data: { id, response, startupFailed } }) => {
      if (startupFailed) {
        stop(local);
        return;
      }

      clearTimeout(startupTimer);
      const request = pending.get(id);
      if (!request) return;
      pending.delete(id);
      notice.textContent = 'نسخة تجريبية. تبقى تغييرات البيع والمخزون داخل هذه الجلسة.';
      request.resolve(response);
    });
    return local;
  }

  market.localRequest = (method, path, payload) => new Promise((resolve, reject) => {
    worker ??= connect();
    const id = ++sequence;
    pending.set(id, { resolve, reject });
    worker.postMessage({ id, method, path, payload });
  });
})(window);
