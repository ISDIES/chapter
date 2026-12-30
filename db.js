// Accesso ai dati in IndexedDB (salvataggio locale sul dispositivo)
const BookDB = (() => {
  const DB_NAME = "app-libri-db";
  const DB_VERSION = 1;
  const STORE = "books";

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
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return dbPromise;
  }

  async function run(mode, action) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const store = tx.objectStore(STORE);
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

  function normalizeBook(raw) {
    const now = new Date().toISOString();
    const pagesTotal = Number(raw.pagesTotal) > 0 ? Math.floor(Number(raw.pagesTotal)) : null;
    let pagesRead = Number(raw.pagesRead) > 0 ? Math.floor(Number(raw.pagesRead)) : null;
    if (pagesTotal !== null && pagesRead !== null && pagesRead > pagesTotal) pagesRead = pagesTotal;

    return {
      id: raw.id || (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random()),
      title: String(raw.title || "").trim(),
      author: String(raw.author || "").trim(),
      status: ["to_read", "reading", "read"].includes(raw.status) ? raw.status : "to_read",
      rating: Number(raw.rating) >= 1 && Number(raw.rating) <= 5 ? Number(raw.rating) : null,
      pagesTotal,
      pagesRead,
      coverUrl: String(raw.coverUrl || "").trim(),
      notes: String(raw.notes || "").trim(),
      startedAt: String(raw.startedAt || ""),
      finishedAt: String(raw.finishedAt || ""),
      createdAt: raw.createdAt || now,
      updatedAt: now
    };
  }

  return {
    async getAll() {
      const books = await run("readonly", store => store.getAll());
      return (books || []).sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));
    },
    async put(raw) {
      const book = normalizeBook(raw);
      await run("readwrite", store => store.put(book));
      return book;
    },
    async delete(id) {
      await run("readwrite", store => store.delete(id));
    },
    async clear() {
      await run("readwrite", store => store.clear());
    },
    async exportData() {
      const books = await this.getAll();
      return {
        version: 1,
        app: "App Libri",
        exportedAt: new Date().toISOString(),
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
        await run("readwrite", store => store.put(book));
      }
      return cleaned.length;
    }
  };
})();
