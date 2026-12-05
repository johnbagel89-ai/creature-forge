// Autosave in IndexedDB (room for big maps; localStorage is only ~5 MB). The test site uses its own database.
const dbName = test => (test ? 'roulti-map-test' : 'roulti-map');
function open(test) {
  return new Promise((res, rej) => {
    const r = indexedDB.open(dbName(test), 1);
    r.onupgradeneeded = () => r.result.createObjectStore('maps');
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
async function tx(test, mode, fn) {
  const db = await open(test);
  return new Promise((res, rej) => { const t = db.transaction('maps', mode), q = fn(t.objectStore('maps')); t.oncomplete = () => { db.close(); res(q?.result); }; t.onerror = () => rej(t.error); });
}
export const save = (test, data) => tx(test, 'readwrite', s => s.put(data, 'current'));
export const load = test => tx(test, 'readonly', s => s.get('current'));
