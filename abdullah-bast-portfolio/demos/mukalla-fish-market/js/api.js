/* Interface for the market API running in the demo worker. */
(function (root) {
  'use strict';
  const MFM = root.MFM = root.MFM || {};

  class ApiError extends Error {
    constructor(message, status, code) { super(message); this.status = status; this.code = code; }
  }

  async function call(method, path, body) {
    let res;
    try { res = await MFM.localRequest(method, path, body === undefined ? undefined : JSON.stringify(body)); }
    catch { throw new ApiError('تعذّر تشغيل نسخة التجربة في هذا المتصفح. أعد المحاولة.', 0, 'offline'); }
    const data = res.data;
    if (res.status < 200 || res.status >= 300) {
      const err = data && data.error;
      if (res.status === 401 && err && err.code === 'login_required') root.dispatchEvent(new CustomEvent('mfm:auth-lost'));
      throw new ApiError((err && err.message_ar) || 'حدث خطأ غير متوقع.', res.status, err && err.code);
    }
    return data;
  }
  const get = (p) => call('GET', p);
  const post = (p, b) => call('POST', p, b === undefined ? {} : b);
  const q = (s) => encodeURIComponent(String(s));

  MFM.api = {
    ApiError,
    health: () => get('/api/health'),
    demoAccounts: () => get('/api/demo-accounts'),
    me: () => get('/api/me'),
    login: (username, password) => post('/api/login', { username, password }),
    logout: () => post('/api/logout'),
    changePassword: (old_password, new_password) => post('/api/password', { old_password, new_password }),
    guestFishes: () => get('/api/public/fishes'),
    guestFish: (id) => get('/api/public/fishes/' + q(id)),
    quote: (fish_id, quantity) => post('/api/public/quote', { fish_id, quantity: String(quantity) }),
    fishes: () => get('/api/fishes'),
    fish: (id) => get('/api/fishes/' + q(id)),
    addFish: (f) => post('/api/fishes', f),
    stock: () => get('/api/stock'),
    sellers: () => get('/api/sellers'),
    seller: (id) => get('/api/sellers/' + q(id)),
    addSeller: (s) => post('/api/sellers', s),
    ownSeller: () => get('/api/me/seller'),
    sales: (sellerId) => get('/api/sales' + (sellerId ? '?seller_id=' + q(sellerId) : '')),
    sell: (fish_id, seller_id, quantity) => post('/api/sales', { fish_id, seller_id, quantity: String(quantity) }),
    createUser: (u) => post('/api/users', u),
  };
})(window);
