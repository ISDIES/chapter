(() => {
  const $ = id => document.getElementById(id);
  const STATUS_LABELS = { to_read: "Da leggere", reading: "In lettura", read: "Letto" };

  let books = [];
  let prefs = { ...BookDB.DEFAULT_PREFS };
  let shelves = [];
  let searchQuery = "";
  let activeView = "books";
  let scanTargetForm = false;

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, ch => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[ch]));
  }

  function stars(n) { return n ? "★".repeat(n) : ""; }

  function coverHtml(b, extraClass = "") {
    if (b.coverUrl) {
      return `<img src="${escapeHtml(b.coverUrl)}" alt="" loading="lazy" onerror="this.remove()">`;
    }
    return escapeHtml((b.title || "L").trim().charAt(0).toUpperCase());
  }

  function tagsHtml(b) {
    if (!Array.isArray(b.tags) || !b.tags.length) return "";
    return `<div class="book-tags">${b.tags.map(t => `<span class="book-tag">${escapeHtml(t)}</span>`).join("")}</div>`;
  }

  function getVisibleBooks() {
    const q = searchQuery.trim().toLowerCase();
    const list = books.filter(b => {
      if (prefs.status !== "all" && b.status !== prefs.status) return false;
      if (prefs.shelf && !(b.tags || []).includes(prefs.shelf)) return false;
      if (q && !(`${b.title} ${b.author} ${b.isbn || ""}`.toLowerCase().includes(q))) return false;
      return true;
    });
    const sorters = {
      updated: (a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""),
      finished: (a, b) => (b.finishedAt || "").localeCompare(a.finishedAt || "") || (b.createdAt || "").localeCompare(a.createdAt || ""),
      rating: (a, b) => (b.rating || 0) - (a.rating || 0) || (b.updatedAt || "").localeCompare(a.updatedAt || ""),
      title: (a, b) => (a.title || "").localeCompare(b.title || "", "it"),
      author: (a, b) => (a.author || "").localeCompare(b.author || "", "it")
    };
    return list.sort(sorters[prefs.order] || sorters.updated);
  }

  function gridCardHtml(b) {
    const pages = b.pagesTotal ? `<span>${b.pagesRead || 0}/${b.pagesTotal} p</span>` : "";
    return `<article class="grid-card" data-id="${escapeHtml(b.id)}" tabindex="0" role="button">
      <div class="cover">${coverHtml(b)}</div>
      <div>
        <h3 class="book-title">${escapeHtml(b.title)}</h3>
        <p class="book-author">${escapeHtml(b.author || "Autore sconosciuto")}</p>
      </div>
      <div class="book-meta">
        <span class="badge ${escapeHtml(b.status)}">${STATUS_LABELS[b.status] || b.status}</span>
        ${b.rating ? `<span class="rating">${stars(b.rating)}</span>` : ""}
        ${pages}
      </div>
      ${tagsHtml(b)}
    </article>`;
  }

  function listCardHtml(b) {
    const pages = b.pagesTotal ? `<span>${b.pagesRead || 0}/${b.pagesTotal} pagg.</span>` : "";
    const finished = b.status === "read" && b.finishedAt ? `<span>${escapeHtml(b.finishedAt)}</span>` : "";
    return `<article class="book-card" data-id="${escapeHtml(b.id)}" tabindex="0" role="button">
      <div class="cover">${coverHtml(b)}</div>
      <div class="book-info">
        <h3 class="book-title">${escapeHtml(b.title)}</h3>
        <p class="book-author">${escapeHtml(b.author || "Autore sconosciuto")}</p>
        <div class="book-meta">
          <span class="badge ${escapeHtml(b.status)}">${STATUS_LABELS[b.status] || b.status}</span>
          ${b.rating ? `<span class="rating">${stars(b.rating)}</span>` : ""}
          ${pages}${finished}
        </div>
        ${tagsHtml(b)}
        ${b.notes ? `<p class="book-notes">${escapeHtml(b.notes)}</p>` : ""}
      </div>
    </article>`;
  }

  function renderBooks() {
    const list = getVisibleBooks();
    const container = $("book-list");
    container.className = "book-list layout-" + prefs.layout;

    if (!list.length) {
      container.innerHTML = `<div class="empty"><strong>Nessun libro trovato</strong>${
        books.length ? "Prova a cambiare filtro o ricerca." : "Aggiungi il primo libro o scansiona un codice a barre."
      }</div>`;
      return;
    }

    if (prefs.layout === "list") {
      container.innerHTML = list.map(listCardHtml).join("");
      return;
    }

    if (prefs.layout === "shelf") {
      const perRow = window.innerWidth >= 720 ? 4 : 3;
      const rows = [];
      for (let i = 0; i < list.length; i += perRow) {
        rows.push(`<div class="shelf-row">${list.slice(i, i + perRow).map(gridCardHtml).join("")}</div>`);
      }
      container.innerHTML = rows.join("");
      return;
    }

    container.innerHTML = list.map(gridCardHtml).join("");
  }

  function renderShelfFilters() {
    const wrap = $("shelf-filters");
    if (!shelves.length) {
      wrap.innerHTML = "";
      return;
    }
    wrap.innerHTML = [`<button class="chip shelf-chip ${prefs.shelf === "" ? "active" : ""}" data-shelf="" type="button">Tutti gli scaffali</button>`]
      .concat(shelves.map(s => `<button class="chip shelf-chip ${prefs.shelf === s ? "active" : ""}" data-shelf="${escapeHtml(s)}" type="button">${escapeHtml(s)}</button>`))
      .join("");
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

  function syncPrefControls() {
    document.querySelectorAll("#status-filters .chip").forEach(c => c.classList.toggle("active", c.dataset.status === prefs.status));
    document.querySelectorAll("#pref-layout button").forEach(b => b.classList.toggle("active", b.dataset.layout === prefs.layout));
    $("pref-order").value = prefs.order;
    renderShelfFilters();
  }

  async function updatePrefs(patch) {
    prefs = await BookDB.savePrefs({ ...prefs, ...patch });
    syncPrefControls();
    renderBooks();
  }

  function setView(view) {
    activeView = view;
    document.querySelectorAll(".tab").forEach(t => t.classList.toggle("active", t.dataset.view === view));
    ["books", "stats", "settings"].forEach(v => $("view-" + v).classList.toggle("hidden", v !== view));
    if (view === "stats") renderStats();
  }

  function renderTagPickers(selected = []) {
    const isSelected = t => selected.includes(t);
    $("field-tags").innerHTML = shelves.length
      ? shelves.map(s => `<label class="tag-option ${isSelected(s) ? "selected" : ""}">
          <input type="checkbox" name="tags" value="${escapeHtml(s)}" ${isSelected(s) ? "checked" : ""}>
          ${escapeHtml(s)}
        </label>`).join("")
      : `<span class="muted">Nessuno scaffale: creane uno da ⚙ Personalizza.</span>`;

    $("shelf-manager").innerHTML = shelves.length
      ? shelves.map(s => `<span class="tag-option selected">${escapeHtml(s)}<button class="tag-remove" data-shelf="${escapeHtml(s)}" type="button" aria-label="Rimuovi ${escapeHtml(s)}">✕</button></span>`).join("")
      : `<span class="muted">Nessuno scaffale creato.</span>`;
  }

  function fillForm(data = {}) {
    ["title", "author", "isbn", "status", "rating", "pagesTotal", "pagesRead", "coverUrl", "notes", "startedAt", "finishedAt"]
      .forEach(name => { $("field-" + name).value = data[name] ?? ""; });
    $("field-id").value = data.id || "";
    if (!data.id) $("field-status").value = "reading";
    $("btn-delete").classList.toggle("hidden", !data.id);
    renderTagPickers(data.tags || []);
    $("field-tags").querySelectorAll("input").forEach(inp => {
      inp.addEventListener("change", () => inp.closest(".tag-option").classList.toggle("selected", inp.checked));
    });
  }

  function openBookModal(book = null, prefill = null, message = "") {
    $("modal-title").textContent = book ? "Modifica libro" : "Nuovo libro";
    $("form-message").textContent = message;
    fillForm(prefill || book || {});
    $("modal").classList.remove("hidden");
    $("field-title").focus();
  }

  function closeModal(id) { $(id).classList.add("hidden"); }

  async function refresh() {
    books = await BookDB.getAll();
    prefs = await BookDB.getPrefs();
    shelves = await BookDB.getShelves();
    if (prefs.shelf && !shelves.includes(prefs.shelf)) prefs.shelf = "";
    syncPrefControls();
    renderBooks();
    if (activeView === "stats") renderStats();
  }

  // --- Scansione ---
  function openScanner(targetForm = false) {
    scanTargetForm = targetForm;
    $("scan-error").classList.add("hidden");
    $("scan-status").textContent = "Avvio fotocamera…";
    $("scan-modal").classList.remove("hidden");
    BookScanner.start($("scan-video"), $("scan-status"), onBarcode)
      .catch(err => {
        $("scan-status").textContent = "Fotocamera non disponibile.";
        $("scan-error").textContent = err.message || "Controlla i permessi del browser per la fotocamera.";
        $("scan-error").classList.remove("hidden");
      });
  }

  function closeScanner() {
    BookScanner.stop();
    closeModal("scan-modal");
  }

  async function onBarcode(isbn) {
    closeScanner();
    $("scan-status").textContent = `Ricerca di ${isbn}…`;
    const found = await ISBNLookup.lookup(isbn);
    const msg = found.title
      ? `Dati da ${found.source || "ISBN"}. Verifica e salva.`
      : `ISBN ${isbn} rilevato: completa i dati manualmente.`;
    const prefill = {
      isbn,
      title: found.title || "",
      author: found.author || "",
      pagesTotal: found.pagesTotal || "",
      coverUrl: found.coverUrl || ""
    };
    if (scanTargetForm) {
      const current = Object.fromEntries(new FormData($("book-form")).entries());
      fillForm({ ...current, ...prefill, tags: getCheckedTags() });
      $("form-message").textContent = msg;
      $("modal").classList.remove("hidden");
      $("field-title").focus();
    } else {
      openBookModal(null, prefill, msg);
    }
  }

  function getCheckedTags() {
    return [...$("field-tags").querySelectorAll("input:checked")].map(i => i.value);
  }

  async function init() {
    await refresh();

    $("btn-add").addEventListener("click", () => openBookModal());
    $("btn-scan").addEventListener("click", () => openScanner(false));
    $("btn-scan-in-form").addEventListener("click", () => openScanner(true));

    $("btn-close-modal").addEventListener("click", () => closeModal("modal"));
    $("btn-cancel").addEventListener("click", () => closeModal("modal"));
    $("modal").addEventListener("click", e => { if (e.target.dataset.close === "modal") closeModal("modal"); });

    $("btn-close-prefs").addEventListener("click", () => closeModal("prefs-modal"));
    $("btn-done-prefs").addEventListener("click", () => closeModal("prefs-modal"));
    $("prefs-modal").addEventListener("click", e => { if (e.target.dataset.close === "prefs-modal") closeModal("prefs-modal"); });
    $("btn-customize").addEventListener("click", () => {
      renderTagPickers();
      syncPrefControls();
      $("prefs-modal").classList.remove("hidden");
    });

    $("btn-close-scan").addEventListener("click", closeScanner);
    $("btn-cancel-scan").addEventListener("click", closeScanner);
    $("scan-modal").addEventListener("click", e => { if (e.target.dataset.close === "scan-modal") closeScanner(); });
    document.addEventListener("keydown", e => {
      if (e.key !== "Escape") return;
      ["modal", "prefs-modal", "scan-modal"].forEach(id => {
        if (!$(id).classList.contains("hidden")) {
          if (id === "scan-modal") closeScanner(); else closeModal(id);
        }
      });
    });

    document.querySelectorAll(".tab").forEach(tab =>
      tab.addEventListener("click", () => setView(tab.dataset.view)));

    $("search").addEventListener("input", e => { searchQuery = e.target.value; renderBooks(); });
    $("status-filters").addEventListener("click", e => {
      const chip = e.target.closest(".chip");
      if (chip) updatePrefs({ status: chip.dataset.status });
    });
    $("shelf-filters").addEventListener("click", e => {
      const chip = e.target.closest(".chip");
      if (chip) updatePrefs({ shelf: chip.dataset.shelf });
    });

    $("pref-layout").addEventListener("click", e => {
      const btn = e.target.closest("button[data-layout]");
      if (btn) updatePrefs({ layout: btn.dataset.layout });
    });
    $("pref-order").addEventListener("change", e => updatePrefs({ order: e.target.value }));
    $("btn-add-shelf").addEventListener("click", async () => {
      const input = $("new-shelf");
      const name = input.value.trim();
      if (!name) return;
      if (shelves.some(s => s.toLowerCase() === name.toLowerCase())) {
        input.value = "";
        return;
      }
      shelves = await BookDB.saveShelves([...shelves, name]);
      input.value = "";
      renderTagPickers();
      syncPrefControls();
      renderBooks();
    });
    $("new-shelf").addEventListener("keydown", e => {
      if (e.key === "Enter") { e.preventDefault(); $("btn-add-shelf").click(); }
    });
    $("shelf-manager").addEventListener("click", async e => {
      const btn = e.target.closest(".tag-remove");
      if (!btn) return;
      const name = btn.dataset.shelf;
      if (!confirm(`Rimuovere lo scaffale "${name}"? I libri restano nella libreria.`)) return;
      shelves = await BookDB.saveShelves(shelves.filter(s => s !== name));
      for (const b of books) {
        if ((b.tags || []).includes(name)) {
          await BookDB.put({ ...b, tags: b.tags.filter(t => t !== name) });
        }
      }
      if (prefs.shelf === name) prefs.shelf = "";
      await refresh();
      renderTagPickers();
    });

    const openFromList = e => {
      const card = e.target.closest("[data-id]");
      if (!card) return;
      const book = books.find(b => b.id === card.dataset.id);
      if (book) openBookModal(book);
    };
    $("book-list").addEventListener("click", openFromList);
    $("book-list").addEventListener("keydown", e => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openFromList(e); }
    });

    $("book-form").addEventListener("submit", async e => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(e.target).entries());
      data.id = $("field-id").value || undefined;
      data.tags = getCheckedTags();
      await BookDB.put(data);
      closeModal("modal");
      await refresh();
    });

    $("btn-delete").addEventListener("click", async () => {
      const id = $("field-id").value;
      if (!id || !confirm("Eliminare questo libro?")) return;
      await BookDB.delete(id);
      closeModal("modal");
      await refresh();
    });

    $("btn-export").addEventListener("click", async () => {
      const data = await BookDB.exportData();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `chapter-backup-${new Date().toISOString().slice(0, 10)}.json`;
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

    window.addEventListener("resize", () => {
      if (prefs.layout === "shelf") renderBooks();
    });

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    }
  }

  init();
})();
