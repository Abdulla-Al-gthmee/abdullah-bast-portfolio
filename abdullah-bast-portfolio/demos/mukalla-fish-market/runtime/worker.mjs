import { loadPyodide } from './pyodide/pyodide.mjs';

const sources = ['mukalla_fish_market.py', 'web_app.py', 'browser_bridge.py', 'demo.db'];
let marketPromise;

async function startMarket() {
  const engine = loadPyodide();
  const files = Promise.all(sources.map(async (name) => {
    const response = await fetch(new URL(name, import.meta.url));
    if (!response.ok) throw new Error('Cannot load ' + name);
    return new Uint8Array(await response.arrayBuffer());
  }));
  const [python, contents] = await Promise.all([engine, files]);
  await python.loadPackage(['sqlite3', 'hashlib']);
  python.FS.mkdir('/market');
  sources.forEach((name, index) => python.FS.writeFile('/market/' + name, contents[index]));
  python.runPython("import sys; sys.path.insert(0, '/market')");
  return python.pyimport('browser_bridge');
}

self.addEventListener('message', async ({ data: { id, method, path, payload } }) => {
  marketPromise ??= startMarket();
  let market;
  try {
    market = await marketPromise;
  } catch (error) {
    console.error('Market demo initialization failed:', error);
    self.postMessage({ id, startupFailed: true });
    return;
  }

  try {
    self.postMessage({ id, response: JSON.parse(market.exchange(method, path, payload ?? '')) });
  } catch (error) {
    console.error('Local market request failed:', error);
    self.postMessage({ id, response: { status: 500, data: { error: { message_ar: 'حدث خطأ أثناء معالجة الطلب.' } } } });
  }
});
