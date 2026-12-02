/* =============================================================
   Cover photo cache (IndexedDB)
   localStorage refuses blob:/data: URLs, and live cards are often
   still local-only — so without this, a cover vanishes on refresh.
   ============================================================= */
(function () {
  const DB_NAME = "aurum_cover_cache_v1";
  const STORE = "covers";

  function openDb() {
    return new Promise((resolve, reject) => {
      if (!window.indexedDB) return reject(new Error("no indexedDB"));
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error("idb open failed"));
    });
  }

  async function idbPut(key, value) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(value, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  }

  async function idbGet(key) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const req = tx.objectStore(STORE).get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  }

  async function idbDel(key) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).delete(key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  }

  function keysFor(card) {
    const out = [];
    if (card?.id) out.push(String(card.id));
    if (card?.dbId && String(card.dbId) !== String(card.id)) out.push(String(card.dbId));
    return out;
  }

  async function fileToDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error || new Error("read failed"));
      reader.readAsDataURL(file);
    });
  }

  window.CoverCache = {
    async save(card, { file, dataUrl, remoteUrl } = {}) {
      if (!card) return null;
      let url = remoteUrl || null;
      let payload = dataUrl || null;
      if (!payload && file) {
        try { payload = await fileToDataUrl(file); } catch (e) { payload = null; }
      }
      // Prefer a short remote URL in the record; keep dataUrl as fallback bytes.
      const record = {
        remoteUrl: url && !String(url).startsWith("blob:") ? url : null,
        dataUrl: payload && String(payload).startsWith("data:image/") ? payload : null,
        updatedAt: Date.now(),
      };
      if (!record.remoteUrl && !record.dataUrl) return null;
      for (const key of keysFor(card)) {
        try { await idbPut(key, record); } catch (e) { console.warn("[CoverCache] save failed", key, e); }
      }
      return record.remoteUrl || record.dataUrl;
    },

    async read(card) {
      for (const key of keysFor(card)) {
        try {
          const record = await idbGet(key);
          if (!record) continue;
          if (record.remoteUrl) return record.remoteUrl;
          if (record.dataUrl) return record.dataUrl;
        } catch (e) {}
      }
      return null;
    },

    async remove(card) {
      for (const key of keysFor(card)) {
        try { await idbDel(key); } catch (e) {}
      }
    },

    async rehydrateAll() {
      const cards = (typeof DATA !== "undefined" && DATA.cards) || [];
      for (const c of cards) {
        if (!c || c.coverImage) continue;
        try {
          const url = await CoverCache.read(c);
          if (url) c.coverImage = url;
        } catch (e) {}
      }
    },
  };
})();
