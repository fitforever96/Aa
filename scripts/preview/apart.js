/* The first thing on every page of a preview, the map editor's included. A preview has the same address as the rep's own
   app, so the browser would hand it the app's proposals, its Residential jobs and its settings. Here everything a preview
   keeps gets a name of its own, whichever part of the app asks. The app's own data is read once, below, and never written. */
(() => {
  const { open, deleteDatabase } = IDBFactory.prototype;
  const named = (name) => (String(name).endsWith("-preview") ? String(name) : `${name}-preview`);
  IDBFactory.prototype.open = function (name, ...version) {
    return open.call(this, named(name), ...version);
  };
  IDBFactory.prototype.deleteDatabase = function (name) {
    return deleteDatabase.call(this, named(name));
  };

  const MINE = "preview:";
  for (const kind of ["localStorage", "sessionStorage"]) {
    let all;
    try {
      all = window[kind];
    } catch {
      continue; // Storage is switched off here. The app does without it.
    }
    const keys = () => Object.keys(all).filter((k) => k.startsWith(MINE));
    const own = {
      getItem: (k) => all.getItem(MINE + k),
      setItem: (k, v) => all.setItem(MINE + k, v),
      removeItem: (k) => all.removeItem(MINE + k),
      clear: () => keys().forEach((k) => all.removeItem(k)),
      key: (i) => keys()[i]?.slice(MINE.length) ?? null,
      get length() {
        return keys().length;
      },
    };
    Object.defineProperty(window, kind, { configurable: true, value: own });
  }

  /** One record of the rep's own app on this device, or null when it was never opened here. Then nothing is created either. */
  const ofTheApp = async (store, key) => {
    const APP = "orkin-proposal-studio";
    if (!(await indexedDB.databases?.())?.some((x) => x.name === APP)) return null;
    return new Promise((done) => {
      const ask = open.call(indexedDB, APP);
      ask.onupgradeneeded = () => ask.transaction.abort();
      ask.onerror = () => done(null);
      ask.onsuccess = () => {
        const base = ask.result;
        const end = (x) => (base.close(), done(x ?? null));
        if (!base.objectStoreNames.contains(store)) return end();
        const get = base.transaction(store, "readonly").objectStore(store).get(key);
        get.onsuccess = () => end(get.result);
        get.onerror = () => end();
      };
    });
  };
  window.settingsOfTheApp = () => ofTheApp("settings", "settings");
  window.memoryOfTheApp = () => ofTheApp("knowledge", "doc_master_memory");

  // The app's service worker also passes on this address and keeps a copy of every page it sees. This page takes its own copy out again.
  if (navigator.serviceWorker?.controller) {
    const page = location.pathname;
    const tidy = async () => {
      for (const name of await caches.keys()) await (await caches.open(name)).delete(page);
    };
    addEventListener("load", () => [300, 2000, 6000].forEach((ms) => setTimeout(() => void tidy().catch(() => {}), ms)));
  }
})();
