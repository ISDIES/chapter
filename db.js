// Accesso ai dati in IndexedDB (salvataggio locale sul dispositivo)
const BookDB = (() => {
  const DB_NAME = "chapter-db";
  const DB_VERSION = 2;
  const STORE = "books";
  const SETTINGS = "settings";

  const DEFAULT_PREFS = {
    layout: "grid",    // grid | shelf | list
    order: "updated",  // updated | rating | title | author | finished
    status: "all",     // all | reading | to_read | read
    shelf: ""          // "" = tutti gli scaffali/tag
  };
  const DEFAULT_MENSOLE = ["Mensola 1", "Mensola 2", "Mensola 3"];

  let dbPromise = null;

  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE)) {
          const store = db.createObjectStore(STORE, { keyPath: "id" });
          store.createIndex("updatedAt", "updatedAt");
        }
        if (!db.objectStoreNames.contains(SETTINGS)) {
          db.createObjectStore(SETTINGS, { keyPath: "key" });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return dbPromise;
  }

  async function run(storeName, mode, action) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const store = tx.objectStore(storeName);
      let result;
      const req = action(store);
      if (req) {
        req.onsuccess = () => { result = req.result; };
        req.onerror = () => reject(req.error);
      }
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  }

  function normalizeAnnotations(raw) {
    if (!Array.isArray(raw)) return [];
    return raw.filter(a => a && String(a.text || a.photo || "").trim()).map(a => ({
      id: a.id || (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random()),
      kind: a.kind === "citazione" ? "citazione" : "nota",
      page: Number(a.page) > 0 ? Math.floor(Number(a.page)) : null,
      text: String(a.text || "").trim(),
      photo: String(a.photo || ""),
      createdAt: a.createdAt || new Date().toISOString()
    }));
  }

  function normalizeBook(raw) {
    const now = new Date().toISOString();
    const pagesTotal = Number(raw.pagesTotal) > 0 ? Math.floor(Number(raw.pagesTotal)) : null;
    let pagesRead = Number(raw.pagesRead) > 0 ? Math.floor(Number(raw.pagesRead)) : null;
    if (pagesTotal !== null && pagesRead !== null && pagesRead > pagesTotal) pagesRead = pagesTotal;

    let rating = null;
    if (raw.rating !== "" && raw.rating !== null && raw.rating !== undefined && !Number.isNaN(Number(raw.rating))) {
      rating = Math.max(0, Math.min(5, Math.round(Number(raw.rating) * 2) / 2));
    }
    const year = Number(raw.year) > 0 ? Math.floor(Number(raw.year)) : null;

    return {
      id: raw.id || (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random()),
      title: String(raw.title || "").trim(),
      author: String(raw.author || "").trim(),
      status: ["to_read", "reading", "read"].includes(raw.status) ? raw.status : "to_read",
      rating,
      pagesTotal,
      pagesRead,
      isbn: String(raw.isbn || "").replace(/[^0-9Xx]/g, "").trim(),
      genre: String(raw.genre || "").trim(),
      type: String(raw.type || "").trim(),
      year,
      language: String(raw.language || "").trim(),
      mensola: String(raw.mensola || "").trim(),
      orientation: raw.orientation === "spine" ? "spine" : "front",
      lean: ["left", "right"].includes(raw.lean) ? raw.lean : "",
      position: Number.isFinite(Number(raw.position)) && raw.position !== "" ? Number(raw.position) : null,
      tags: Array.isArray(raw.tags)
        ? [...new Set(raw.tags.map(t => String(t).trim()).filter(Boolean))]
        : [],
      annotations: normalizeAnnotations(raw.annotations),
      coverUrl: String(raw.coverUrl || "").trim(),
      notes: String(raw.notes || "").trim(),
      startedAt: String(raw.startedAt || ""),
      finishedAt: String(raw.finishedAt || ""),
      createdAt: raw.createdAt || now,
      updatedAt: now
    };
  }

  return {
    DEFAULT_PREFS,
    DEFAULT_MENSOLE,
    normalizeBook,

    async getAll() {
      const books = await run(STORE, "readonly", store => store.getAll());
      return (books || []).sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));
    },
    async put(raw) {
      const book = normalizeBook(raw);
      await run(STORE, "readwrite", store => store.put(book));
      return book;
    },
    async delete(id) {
      await run(STORE, "readwrite", store => store.delete(id));
    },
    async clear() {
      await run(STORE, "readwrite", store => store.clear());
    },

    async getSetting(key, fallback = null) {
      const rec = await run(SETTINGS, "readonly", store => store.get(key));
      return rec ? rec.value : fallback;
    },
    async setSetting(key, value) {
      await run(SETTINGS, "readwrite", store => store.put({ key, value }));
    },
    async getPrefs() {
      const saved = await this.getSetting("prefs", {});
      return { ...DEFAULT_PREFS, ...(saved || {}) };
    },
    async savePrefs(prefs) {
      const merged = { ...DEFAULT_PREFS, ...prefs };
      await this.setSetting("prefs", merged);
      return merged;
    },
    async getShelves() {
      const saved = await this.getSetting("shelves", []);
      return Array.isArray(saved) ? saved : [];
    },
    async saveShelves(names) {
      const clean = [...new Set(names.map(n => String(n).trim()).filter(Boolean))];
      await this.setSetting("shelves", clean);
      return clean;
    },
    async getMensole() {
      const saved = await this.getSetting("mensole", null);
      return Array.isArray(saved) ? saved : [...DEFAULT_MENSOLE];
    },
    async saveMensole(names) {
      const clean = [...new Set(names.map(n => String(n).trim()).filter(Boolean))];
      await this.setSetting("mensole", clean);
      return clean;
    },

    async exportData() {
      const books = await this.getAll();
      const prefs = await this.getPrefs();
      const shelves = await this.getShelves();
      const mensole = await this.getMensole();
      return {
        version: 3,
        app: "Chapter",
        exportedAt: new Date().toISOString(),
        settings: { prefs, shelves, mensole },
        books
      };
    },
    async importData(payload, mode = "merge") {
      const incoming = Array.isArray(payload) ? payload : payload && Array.isArray(payload.books) ? payload.books : null;
      if (!incoming) throw new Error("File non valido: manca l'elenco books.");
      const cleaned = incoming.filter(b => b && String(b.title || "").trim()).map(normalizeBook);
      if (!cleaned.length) throw new Error("Nessun libro valido nel file.");

      if (mode === "replace") {
        await this.clear();
      }
      for (const book of cleaned) {
        await run(STORE, "readwrite", store => store.put(book));
      }
      if (payload && payload.settings) {
        if (payload.settings.prefs) await this.savePrefs(payload.settings.prefs);
        if (Array.isArray(payload.settings.shelves)) await this.saveShelves(payload.settings.shelves);
        if (Array.isArray(payload.settings.mensole)) await this.saveMensole(payload.settings.mensole);
      }
      return cleaned.length;
    }
  };
})();
