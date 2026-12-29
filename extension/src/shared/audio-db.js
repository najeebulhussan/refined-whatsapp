(function (root) {
  'use strict';

  const DB_NAME = 'SmartWAAudioDB';
  const DB_VERSION = 1;
  const STORE_NAME = 'tracks';

  let dbPromise = null;

  function isSupported() {
    return typeof indexedDB !== 'undefined' && indexedDB !== null;
  }

  function openDB() {
    if (!isSupported()) {
      return Promise.reject(new Error('IndexedDB is unavailable in this environment.'));
    }
    if (dbPromise) return dbPromise;

    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        dbPromise = null;
        reject(req.error || new Error('Failed to open SmartWAAudioDB.'));
      };
    });

    return dbPromise;
  }

  async function putTrack({ id, name, mimeType, buffer }) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const record = {
        id: String(id),
        name: String(name || 'Custom Audio'),
        mimeType: String(mimeType || 'audio/mpeg'),
        buffer
      };
      store.put(record);
      tx.oncomplete = () => resolve(record);
      tx.onerror = () => reject(tx.error || new Error('Failed to save audio track.'));
    });
  }

  async function getTrack(id) {
    if (!isSupported() || !id) return null;
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(String(id));
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error || new Error('Failed to read audio track.'));
    });
  }

  async function deleteTrack(id) {
    if (!isSupported() || !id) return;
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(String(id));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to delete audio track.'));
    });
  }

  async function listTrackIds() {
    if (!isSupported()) return [];
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAllKeys();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result.map(String) : []);
      req.onerror = () => reject(req.error || new Error('Failed to list audio tracks.'));
    });
  }

  const AudioDB = {
    DB_NAME,
    STORE_NAME,
    isSupported,
    putTrack,
    getTrack,
    deleteTrack,
    listTrackIds
  };

  root.SmartWA = root.SmartWA || {};
  root.SmartWA.AudioDB = AudioDB;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = AudioDB;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
