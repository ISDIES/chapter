(() => {
  const $ = id => document.getElementById(id);
  const STATUS_LABELS = { to_read: "Da leggere", reading: "In lettura", read: "Letto" };

  let books = [];
  let filterStatus = "all";
  let searchQuery = "";
  let activeView = "books";

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, ch => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[ch]));
  }

  function stars(n) {
    return n ? "★".repeat(n) : "";
  }

  function renderBooks() {
    const list = books.filter(b => {
      if (filterStatus !== "all" && b.status !== filterStatus) return false;
      const q = searchQuery.trim().toLowerCase();
      if (q && !(`${b.title} ${b.author}`.toLowerCase().includes(q))) return false;
      return true;
    });

    const container = $("book-list");
    if (!list.length) {
      container.innerHTML = `<div class="empty"><strong>Nessun libro trovato</strong>${
        books.length ? "Prova a cambiare filtro o ricerca." : "Aggiungi il primo libro con il pulsante + Libro."
      }</div>`;
      return;
    }

    container.innerHTML = list.map(b => {
      const cover = b.coverUrl
        ? `<img src="${escapeHtml(b.coverUrl)}" alt="" loading="lazy" onerror="this.remove()">`
        : escapeHtml((b.title || "L").trim().charAt(0).toUpperCase());
      const pages = b.pagesTotal
        ? `<span>${b.pagesRead || 0}/${b.pagesTotal} pagg.</span>`
        : "";
      const finished = b.status === "read" && b.finishedAt
        ? `<span>${escapeHtml(b.finishedAt)}</span>`
        : "";
      return `<article class="book-card" data-id="${escapeHtml(b.id)}" tabindex="0" role="button">
        <div class="cover">${cover}</div>
        <div class="book-info">
          <h3 class="book-title">${escapeHtml(b.title)}</h3>
          <p class="book-author">${escapeHtml(b.author || "Autore sconosciuto")}</p>
          <div class="book-meta">
            <span class="badge ${escapeHtml(b.status)}">${STATUS_LABELS[b.status] || b.status}</span>
            ${b.rating ? `<span class="rating">${stars(b.rating)}</span>` : ""}
            ${pages}${finished}
          </div>
          ${b.notes ? `<p class="book-notes">${escapeHtml(b.notes)}</p>` : ""}
        </div>
      </article>`;
    }).join("");
  }

  function renderStats() {
    const read = books.filter(b => b.status === "read");
    const reading = books.filter(b => b.status === "reading");
    const pagesRead = books.reduce((sum, b) => sum + (Number(b.pagesRead) || 0), 0);
    const rated = read.filter(b => b.rating);
    const avg = rated.length ? (rated.reduce((s, b) => s + b.rating, 0) / rated.length).toFixed(1) : "—";

    $("stats-grid").innerHTML = [
      ["Letti", read.length],
      ["In lettura", reading.length],
      ["Da leggere", books.filter(b => b.status === "to_read").length],
      ["Pagine lette", pagesRead],
      ["Voto medio", avg],
      ["Totale libri", books.length]
    ].map(([label, value]) => `<div class="stat"><div class="stat-value">${value}</div><div class="stat-label">${label}</div></div>`).join("");

    const byYear = {};
    read.forEach(b => {
      const year = (b.finishedAt || b.createdAt || "").slice(0, 4);
      if (/^\d{4}$/.test(year)) byYear[year] = (byYear[year] || 0) + 1;
    });
    const years = Object.keys(byYear).sort().reverse();
    const max = Math.max(1, ...years.map(y => byYear[y]));
    $("year-stats").innerHTML = years.length
      ? years.map(y => `<div class="year-row"><span class="year">${y}</span><div class="year-bar"><span style="width:${(byYear[y] / max) * 100}%"></span></div><span class="count">${byYear[y]}</span></div>`).join("")
      : `<p class="muted">Nessun libro completato con una data di fine.</p>`;
  }

  function setView(view) {
    activeView = view;
    document.querySelectorAll(".tab").forEach(t => t.classList.toggle("active", t.dataset.view === view));
    ["books", "stats", "settings"].forEach(v => $("view-" + v).classList.toggle("hidden", v !== view));
    if (view === "stats") renderStats();
  }

  function openModal(book = null) {
    $("modal-title").textContent = book ? "Modifica libro" : "Nuovo libro";
    $("field-id").value = book ? book.id : "";
    ["title", "author", "status", "rating", "pagesTotal", "pagesRead", "coverUrl", "notes", "startedAt", "finishedAt"]
      .forEach(name => { $("field-" + name).value = book ? (book[name] ?? "") : ""; });
    if (!book) $("field-status").value = "reading";
    $("btn-delete").classList.toggle("hidden", !book);
    $("modal").classList.remove("hidden");
    $("field-title").focus();
  }

  function closeModal() {
    $("modal").classList.add("hidden");
  }

  async function refresh() {
    books = await BookDB.getAll();
    renderBooks();
    if (activeView === "stats") renderStats();
  }

  async function init() {
    await refresh();

    $("btn-add").addEventListener("click", () => openModal());
    $("btn-close-modal").addEventListener("click", closeModal);
    $("btn-cancel").addEventListener("click", closeModal);
    $("modal").addEventListener("click", e => { if (e.target.dataset.close) closeModal(); });
    document.addEventListener("keydown", e => { if (e.key === "Escape") closeModal(); });

    document.querySelectorAll(".tab").forEach(tab =>
      tab.addEventListener("click", () => setView(tab.dataset.view)));

    $("search").addEventListener("input", e => { searchQuery = e.target.value; renderBooks(); });
    $("status-filters").addEventListener("click", e => {
      const chip = e.target.closest(".chip");
      if (!chip) return;
      filterStatus = chip.dataset.status;
      document.querySelectorAll(".chip").forEach(c => c.classList.toggle("active", c === chip));
      renderBooks();
    });

    $("book-list").addEventListener("click", e => {
      const card = e.target.closest(".book-card");
      if (!card) return;
      const book = books.find(b => b.id === card.dataset.id);
      if (book) openModal(book);
    });
    $("book-list").addEventListener("keydown", e => {
      if (e.key !== "Enter" && e.key !== " ") return;
      const card = e.target.closest(".book-card");
      if (!card) return;
      e.preventDefault();
      const book = books.find(b => b.id === card.dataset.id);
      if (book) openModal(book);
    });

    $("book-form").addEventListener("submit", async e => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(e.target).entries());
      data.id = $("field-id").value || undefined;
      await BookDB.put(data);
      closeModal();
      await refresh();
    });

    $("btn-delete").addEventListener("click", async () => {
      const id = $("field-id").value;
      if (!id || !confirm("Eliminare questo libro?")) return;
      await BookDB.delete(id);
      closeModal();
      await refresh();
    });

    $("btn-export").addEventListener("click", async () => {
      const data = await BookDB.exportData();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `libri-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      $("import-message").textContent = "Backup esportato.";
    });

    $("input-import").addEventListener("change", async e => {
      const file = e.target.files[0];
      if (!file) return;
      $("import-message").textContent = "";
      try {
        const payload = JSON.parse(await file.text());
        const count = await BookDB.importData(payload, "merge");
        await refresh();
        $("import-message").textContent = `Importati ${count} libri.`;
      } catch (err) {
        $("import-message").textContent = "Errore: " + err.message;
      }
      e.target.value = "";
    });

    $("btn-clear").addEventListener("click", async () => {
      if (!confirm("Cancellare TUTTI i libri salvati su questo dispositivo? Consiglia di esportare prima un backup.")) return;
      await BookDB.clear();
      await refresh();
      $("import-message").textContent = "Dati cancellati.";
    });

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    }
  }

  init();
})();
