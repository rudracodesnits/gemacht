const week = 7 * 86400000;
export type Saved = { at: number; blob: Blob };
export async function pending(change?: number | Blob): Promise<Saved[]> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('gemacht_pending', 1);
    open.onupgradeneeded = () =>
      open.result.createObjectStore('clips', { keyPath: 'at' });
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result,
        tx = db.transaction('clips', 'readwrite'),
        store = tx.objectStore('clips');
      let rows: Saved[] = [];
      tx.onabort = () => {
        db.close();
        reject(tx.error);
      };
      tx.oncomplete = () => {
        db.close();
        resolve(rows);
      };
      const query = store.getAll();
      query.onsuccess = () => {
        const now = Date.now();
        for (const row of query.result) {
          if (row.at === change || row.at <= now - week) store.delete(row.at);
          else rows.push(row);
        }
        if (change instanceof Blob) {
          if (rows.length >= 5) {
            tx.abort();
            return;
          }
          const row = { at: now, blob: change };
          store.put(row);
          rows.push(row);
        }
      };
    };
  });
}
