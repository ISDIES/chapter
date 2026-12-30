(() => {
  const $ = id => document.getElementById(id);
  const STATUS_LABELS = { to_read: "Da leggere", reading: "In lettura", read: "Letto" };
  const SPINE_COLORS = ["#2d5a4b", "#7b3f3f", "#3d4b78", "#8a6a3b", "#5a3d6b", "#4a6b3d", "#8a4f2d", "#2f5a6b"];

  let books = [];
  let prefs = { ...BookDB.DEFAULT_PREFS };
  let shelves = [];
  let mensole = [];
  let searchQuery = "";
  let activeView = "books";
  let scanTargetForm = false;
  let draggedId = null;
  let movingBookId = null;
  let currentAnnotations = [];
  let annotationKind = "nota";
  let pendingPhotoData = "";
  let pendingPhotoCanvas = null;

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, ch => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[ch]));
  }

  function starsHtml(n) {
    const value = Number(n) || 0;
    if (!value) return "";
    return `<span class="stars-display" aria-label="${value} stelle su 5">` +
      [1, 2, 3, 4, 5].map(i => {
        const fill = Math.max(0, Math.min(1, value - (i - 1))) * 100;
        return `<span class="star"><span class="star-bg">★</span><span class="star-fg" style="width:${fill}%">★</span></span>`;
      }).join("") + `</span><span class="rating-num">${value}</span>`;
  }

  function coverHtml(b) {
    const initial = escapeHtml((b.title || "L").trim().charAt(0).toUpperCase());
    if (b.coverUrl) {
      return `<img src="${escapeHtml(b.coverUrl)}" alt="" loading="lazy" onerror="this.outerHTML='${initial}'">`;
    }
    return initial;
  }

  function tagsHtml(b) {
    if (!Array.isArray(b.tags) || !b.tags.length) return "";
    return `<div class="book-tags">${b.tags.map(t => `<span class="book-tag">${escapeHtml(t)}</span>`).join("")}</div>`;
  }

  function metaHtml(b) {
    const items = [b.type, b.genre, b.year, b.language].filter(v => v !== "" && v !== null && v !== undefined);
    if (!items.length) return "";
    return `<div class="meta-tags">${items.map(v => `<span class="meta-tag">${escapeHtml(v)}</span>`).join("")}</div>`;
  }

  function spineColor(title) {
    let h = 0;
    for (const ch of String(title || "")) h = (h * 31 + ch.charCodeAt(0)) | 0;
    return SPINE_COLORS[Math.abs(h) % SPINE_COLORS.length];
  }

  function getVisibleBooks() {
    const q = searchQuery.trim().toLowerCase();
    const list = books.filter(b => {
      if (prefs.status !== "all" && b.status !== prefs.status) return false;
      if (prefs.shelf && !(b.tags || []).includes(prefs.shelf)) return false;
      if (q && !(`${b.title} ${b.author} ${b.isbn || ""} ${b.genre || ""} ${b.type || ""} ${b.year || ""} ${b.language || ""}`.toLowerCase().includes(q))) return false;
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
        ${starsHtml(b.rating)}
        ${pages}
      </div>
      ${metaHtml(b)}
      ${tagsHtml(b)}
    </article>`;
  }

  function listCardHtml(b) {
    const pages = b.pagesTotal ? `<span>${b.pagesRead || 0}/${b.pagesTotal} pagg.</span>` : "";
    const finished = b.status === "read" && b.finishedAt ? `<span>${escapeHtml(b.finishedAt)}</span>` : "";
    const annCount = (b.annotations || []).length;
    return `<article class="book-card" data-id="${escapeHtml(b.id)}" tabindex="0" role="button">
      <div class="cover">${coverHtml(b)}</div>
      <div class="book-info">
        <h3 class="book-title">${escapeHtml(b.title)}</h3>
        <p class="book-author">${escapeHtml(b.author || "Autore sconosciuto")}</p>
        <div class="book-meta">
          <span class="badge ${escapeHtml(b.status)}">${STATUS_LABELS[b.status] || b.status}</span>
          ${starsHtml(b.rating)}
          ${pages}${finished}
          ${annCount ? `<span>${annCount} ${annCount === 1 ? "nota" : "note"}</span>` : ""}
        </div>
        ${metaHtml(b)}
        ${tagsHtml(b)}
        ${b.notes ? `<p class="book-notes">${escapeHtml(b.notes)}</p>` : ""}
      </div>
    </article>`;
  }

  function shelfBookHtml(b) {
    const visual = b.orientation === "spine"
      ? `<div class="spine" style="background:${spineColor(b.title)}"><span class="spine-text">${escapeHtml(b.title)}${b.author ? " — " + escapeHtml(b.author) : ""}</span></div>`
      : `<div class="cover">${coverHtml(b)}</div>`;
    const leanClass = b.lean ? "lean-" + b.lean : "";
    const id = escapeHtml(b.id);
    return `<div class="shelf-book" data-id="${id}" draggable="true" tabindex="0" role="button" title="${escapeHtml(b.title)}">
      <div class="book-visual ${leanClass}">${visual}</div>
      <div class="shelf-title">${escapeHtml(b.title)}</div>
      <div class="shelf-tools">
        <button type="button" data-move="${id}" title="Sposta su un'altra mensola" aria-label="Sposta">↔</button>
        <button type="button" data-orient="${id}" title="Dorso / copertina" aria-label="Gira libro" class="${b.orientation === "spine" ? "active" : ""}">⟳</button>
        <button type="button" data-lean="${id}" title="Inclina a destra o a sinistra" aria-label="Inclina" class="${b.lean ? "active" : ""}">⟋</button>
      </div>
    </div>`;
  }

  function mensolaHtml(label, items, dataName = label) {
    return `<div class="mensola" data-mensola="${escapeHtml(dataName)}">
      <div class="mensola-label">${escapeHtml(label)}<span class="count">${items.length}</span></div>
      <div class="mensola-books">
        ${items.length ? items.map(shelfBookHtml).join("") : `<span class="mensola-empty">Trascina qui un libro o usa «↔»</span>`}
      </div>
      <div class="mensola-plank" aria-hidden="true"></div>
    </div>`;
  }

  function sortShelfBooks(list) {
    return [...list].sort((a, b) => {
      const pa = a.position == null ? Number.MAX_SAFE_INTEGER : a.position;
      const pb = b.position == null ? Number.MAX_SAFE_INTEGER : b.position;
      return pa - pb || (a.createdAt || "").localeCompare(b.createdAt || "");
    });
  }

  function renderBookcase(list) {
    const first = mensole[0] || "";
    const buckets = new Map();
    mensole.forEach(m => buckets.set(m, []));
    const loose = [];
    list.forEach(b => {
      const target = b.mensola || first;
      if (buckets.has(target)) buckets.get(target).push(b);
      else loose.push(b);
    });
    let html = mensole.map(m => mensolaHtml(m, sortShelfBooks(buckets.get(m)))).join("");
    if (loose.length) html += mensolaHtml("Da sistemare", sortShelfBooks(loose), loose[0].mensola || "");
    $("book-list").innerHTML = html;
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
      renderBookcase(list);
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

  function renderMensoleSelect(selected = "") {
    $("field-mensola").innerHTML = `<option value="">Senza mensola</option>` +
      mensole.map(m => `<option value="${escapeHtml(m)}" ${m === selected ? "selected" : ""}>${escapeHtml(m)}</option>`).join("");
  }

  function renderMensolaManager() {
    $("mensola-manager").innerHTML = mensole.map((m, i) =>
      `<div class="mensola-item">
        <span class="name">${escapeHtml(m)}</span>
        <button type="button" data-mensola-act="up" data-index="${i}" aria-label="Sposta su" ${i === 0 ? "disabled" : ""}>↑</button>
        <button type="button" data-mensola-act="down" data-index="${i}" aria-label="Sposta giù" ${i === mensole.length - 1 ? "disabled" : ""}>↓</button>
        <button type="button" data-mensola-act="remove" data-index="${i}" aria-label="Rimuovi ${escapeHtml(m)}">✕</button>
      </div>`
    ).join("") || `<span class="muted">Nessuna mensola creata.</span>`;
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

  function renderStarPicker(value) {
    const v = Number(value) || 0;
    $("field-rating").value = v ? String(v) : "";
    $("star-picker").innerHTML = `
      <div class="star-slots">
        ${[1, 2, 3, 4, 5].map(i => {
          const cls = v >= i ? "full" : v >= i - 0.5 ? "half" : "";
          return `<span class="star-slot ${cls}">
            <span class="glyph">★</span>
            <button type="button" class="half-btn left" data-rating="${i - 0.5}" aria-label="${i - 0.5} stelle"></button>
            <button type="button" class="half-btn right" data-rating="${i}" aria-label="${i} stelle"></button>
          </span>`;
        }).join("")}
      </div>
      <span class="star-value">${v ? String(v).replace(/\.0$/, "") + " / 5" : "Nessuno"}</span>
      <button type="button" class="btn-star-clear" data-rating="">Azzera</button>`;
  }

  function renderAnnotations() {
    const wrap = $("annotations-list");
    if (!currentAnnotations.length) {
      wrap.innerHTML = `<span class="muted">Nessuna nota o citazione. Usa «+ Aggiungi nota o citazione» per segnare una pagina o fotografare una frase.</span>`;
      return;
    }
    wrap.innerHTML = currentAnnotations.map(a => `<div class="annotation-item" data-ann="${escapeHtml(a.id)}">
      <div class="annotation-head">
        <span class="annotation-badge">${a.kind === "citazione" ? "Citazione" : "Nota"}</span>
        ${a.page ? `<span>pag. ${escapeHtml(a.page)}</span>` : ""}
        <button class="annotation-delete" type="button" data-del="${escapeHtml(a.id)}">Elimina</button>
      </div>
      ${a.text ? `<p class="annotation-text">${escapeHtml(a.text)}</p>` : ""}
      ${a.photo ? `<img class="annotation-photo" src="${a.photo}" alt="Foto della frase">` : ""}
    </div>`).join("");
  }

  function fillForm(data = {}) {
    ["title", "author", "isbn", "status", "pagesTotal", "pagesRead", "coverUrl", "notes", "startedAt", "finishedAt", "genre", "type", "year", "language"]
      .forEach(name => { $("field-" + name).value = data[name] ?? ""; });
    $("field-id").value = data.id || "";
    if (!data.id) $("field-status").value = "reading";
    renderStarPicker(data.rating);
    renderMensoleSelect(data.mensola || (!data.id ? (mensole[0] || "") : ""));
    $("btn-delete").classList.toggle("hidden", !data.id);
    renderTagPickers(data.tags || []);
    currentAnnotations = Array.isArray(data.annotations) ? data.annotations.map(a => ({ ...a })) : [];
    renderAnnotations();
    $("field-tags").querySelectorAll("input").forEach(inp => {
      inp.addEventListener("change", () => inp.closest(".tag-option").classList.toggle("selected", inp.checked));
    });
  }

  function openBookModal(book = null, prefill = null, message = "") {
    $("modal-title").textContent = book ? "Modifica libro" : "Nuovo libro";
    $("form-message").textContent = message;
    $("isbn-status").textContent = "";
    fillForm(prefill || book || {});
    $("modal").classList.remove("hidden");
    $("field-title").focus();
  }

  function closeModal(id) { $(id).classList.add("hidden"); }

  async function refresh() {
    books = await BookDB.getAll();
    prefs = await BookDB.getPrefs();
    shelves = await BookDB.getShelves();
    mensole = await BookDB.getMensole();
    if (prefs.shelf && !shelves.includes(prefs.shelf)) prefs.shelf = "";
    syncPrefControls();
    renderMensoleSelect($("field-mensola").value);
    renderMensolaManager();
    renderBooks();
    if (activeView === "stats") renderStats();
  }

  // --- Scansione e ricerca ISBN ---
  async function lookupIsbnIntoForm() {
    const isbn = ISBNLookup.normalizeIsbn($("field-isbn").value);
    if (!isbn) {
      $("isbn-status").textContent = "Inserisci un ISBN valido (13 cifre, 978 o 979).";
      return;
    }
    $("field-isbn").value = isbn;
    $("isbn-status").textContent = "Ricerca dei dati del libro…";
    const found = await ISBNLookup.lookup(isbn);
    if (found.found) {
      ["title", "author", "pagesTotal", "coverUrl"].forEach(k => {
        if (found[k]) $("field-" + k).value = found[k];
      });
      $("isbn-status").textContent = `Dati compilati da ${found.source}. Verifica e salva.`;
    } else {
      $("isbn-status").textContent = "Nessun dato trovato online per questo ISBN: compila i campi manualmente.";
    }
  }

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
    const msg = found.found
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
      fillForm({ ...current, ...prefill, tags: getCheckedTags(), annotations: currentAnnotations });
      $("form-message").textContent = msg;
      $("isbn-status").textContent = msg;
      $("modal").classList.remove("hidden");
      $("field-title").focus();
    } else {
      openBookModal(null, prefill, msg);
      $("isbn-status").textContent = msg;
    }
  }

  function getCheckedTags() {
    return [...$("field-tags").querySelectorAll("input:checked")].map(i => i.value);
  }

  // --- Note, citazioni e OCR ---
  function openAnnotationModal() {
    annotationKind = "nota";
    pendingPhotoData = "";
    pendingPhotoCanvas = null;
    document.querySelectorAll("#annotation-kind button").forEach(b => b.classList.toggle("active", b.dataset.kind === "nota"));
    $("annotation-page").value = "";
    $("annotation-text").value = "";
    $("annotation-photo").value = "";
    $("annotation-photo-preview").innerHTML = "";
    $("annotation-photo-preview").classList.add("hidden");
    $("btn-ocr").classList.add("hidden");
    $("ocr-status").textContent = "";
    $("annotation-modal").classList.remove("hidden");
  }

  async function onAnnotationPhoto(e) {
    const file = e.target.files[0];
    pendingPhotoData = "";
    pendingPhotoCanvas = null;
    $("btn-ocr").classList.add("hidden");
    $("annotation-photo-preview").classList.add("hidden");
    $("ocr-status").textContent = "";
    if (!file) return;
    $("ocr-status").textContent = "Elaborazione foto…";
    try {
      const { canvas, dataUrl } = await PhotoOCR.compressPhoto(file);
      pendingPhotoCanvas = canvas;
      pendingPhotoData = dataUrl;
      $("annotation-photo-preview").innerHTML = `<img src="${dataUrl}" alt="Anteprima foto">`;
      $("annotation-photo-preview").classList.remove("hidden");
      $("btn-ocr").classList.remove("hidden");
      $("ocr-status").textContent = "Foto pronta. Puoi leggere il testo automaticamente oppure scriverlo a mano.";
    } catch {
      $("ocr-status").textContent = "Impossibile leggere l'immagine. Puoi comunque salvare la foto senza testo.";
    }
  }

  async function runOcr() {
    if (!pendingPhotoCanvas && !pendingPhotoData) return;
    const btn = $("btn-ocr");
    btn.disabled = true;
    $("ocr-status").textContent = "Avvio OCR italiano (al primo uso serve qualche secondo)…";
    try {
      const text = await PhotoOCR.recognize(pendingPhotoCanvas || pendingPhotoData, (status, progress) => {
        if (status) $("ocr-status").textContent = `${status} ${Math.round((progress || 0) * 100)}%`;
      });
      if (text) {
        $("annotation-text").value = text;
        $("ocr-status").textContent = "Testo riconosciuto: verifica e correggi prima di salvare.";
      } else {
        $("ocr-status").textContent = "Nessun testo rilevato nella foto: trascrivilo manualmente.";
      }
    } catch (err) {
      $("ocr-status").textContent = "OCR non riuscito: " + (err.message || "riposta con la foto o scrivi il testo a mano.");
    } finally {
      btn.disabled = false;
    }
  }

  function saveAnnotation() {
    const text = $("annotation-text").value.trim();
    const page = Number($("annotation-page").value) > 0 ? Math.floor(Number($("annotation-page").value)) : null;
    if (!text && !pendingPhotoData) {
      $("ocr-status").textContent = "Inserisci un testo o allega una foto.";
      return;
    }
    currentAnnotations.push({
      id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random(),
      kind: annotationKind,
      page,
      text,
      photo: pendingPhotoData,
      createdAt: new Date().toISOString()
    });
    renderAnnotations();
    closeModal("annotation-modal");
  }

  // --- Spostamento tra mensole e ordinamento ---
  async function moveBookToMensola(id, name) {
    const book = books.find(b => b.id === id);
    if (!book) return;
    const first = mensole[0] || "";
    const count = books.filter(b => b.id !== id && (b.mensola || first) === (name || first)).length;
    await BookDB.put({ ...book, mensola: name || "", position: count });
    await refresh();
  }

  async function assignPositions(name, ordered) {
    for (let i = 0; i < ordered.length; i++) {
      await BookDB.put({ ...ordered[i], mensola: name, position: i });
    }
    await refresh();
  }

  async function updateBookProp(id, patch) {
    const book = books.find(b => b.id === id);
    if (!book) return;
    await BookDB.put({ ...book, ...patch });
    await refresh();
  }

  function openMoveModal(id) {
    const book = books.find(b => b.id === id);
    if (!book) return;
    movingBookId = id;
    $("move-book-title").textContent = book.title;
    const first = mensole[0] || "";
    $("move-options").innerHTML = mensole.map(m => {
      const n = books.filter(b => (b.mensola || first) === m).length;
      return `<button class="move-option ${book.mensola === m ? "current" : ""}" type="button" data-target="${escapeHtml(m)}">
        ${escapeHtml(m)}<span class="count">${n} ${n === 1 ? "libro" : "libri"}</span>
      </button>`;
    }).join("");
    $("move-modal").classList.remove("hidden");
  }

  async function init() {
    await refresh();

    $("btn-add").addEventListener("click", () => openBookModal());
    $("btn-scan").addEventListener("click", () => openScanner(false));
    $("btn-scan-in-form").addEventListener("click", () => openScanner(true));
    $("btn-lookup-isbn").addEventListener("click", lookupIsbnIntoForm);
    $("field-isbn").addEventListener("keydown", e => {
      if (e.key === "Enter") { e.preventDefault(); lookupIsbnIntoForm(); }
    });
    $("star-picker").addEventListener("click", e => {
      const btn = e.target.closest("[data-rating]");
      if (btn) renderStarPicker(btn.dataset.rating);
    });

    $("btn-close-modal").addEventListener("click", () => closeModal("modal"));
    $("btn-cancel").addEventListener("click", () => closeModal("modal"));
    $("modal").addEventListener("click", e => { if (e.target.dataset.close === "modal") closeModal("modal"); });

    $("btn-add-annotation").addEventListener("click", openAnnotationModal);
    $("btn-close-annotation").addEventListener("click", () => closeModal("annotation-modal"));
    $("btn-cancel-annotation").addEventListener("click", () => closeModal("annotation-modal"));
    $("annotation-modal").addEventListener("click", e => { if (e.target.dataset.close === "annotation-modal") closeModal("annotation-modal"); });
    $("annotation-kind").addEventListener("click", e => {
      const btn = e.target.closest("button[data-kind]");
      if (!btn) return;
      annotationKind = btn.dataset.kind;
      document.querySelectorAll("#annotation-kind button").forEach(b => b.classList.toggle("active", b === btn));
    });
    $("annotation-photo").addEventListener("change", onAnnotationPhoto);
    $("btn-ocr").addEventListener("click", runOcr);
    $("btn-save-annotation").addEventListener("click", saveAnnotation);
    $("annotations-list").addEventListener("click", e => {
      const btn = e.target.closest("[data-del]");
      if (!btn) return;
      currentAnnotations = currentAnnotations.filter(a => a.id !== btn.dataset.del);
      renderAnnotations();
    });

    $("btn-close-prefs").addEventListener("click", () => closeModal("prefs-modal"));
    $("btn-done-prefs").addEventListener("click", () => closeModal("prefs-modal"));
    $("prefs-modal").addEventListener("click", e => { if (e.target.dataset.close === "prefs-modal") closeModal("prefs-modal"); });
    $("btn-customize").addEventListener("click", () => {
      renderTagPickers();
      renderMensolaManager();
      syncPrefControls();
      $("prefs-modal").classList.remove("hidden");
    });

    $("btn-close-scan").addEventListener("click", closeScanner);
    $("btn-cancel-scan").addEventListener("click", closeScanner);
    $("scan-modal").addEventListener("click", e => { if (e.target.dataset.close === "scan-modal") closeScanner(); });

    $("btn-close-move").addEventListener("click", () => closeModal("move-modal"));
    $("move-modal").addEventListener("click", e => {
      if (e.target.dataset.close === "move-modal") { closeModal("move-modal"); return; }
      const option = e.target.closest(".move-option");
      if (!option) return;
      const id = movingBookId;
      closeModal("move-modal");
      moveBookToMensola(id, option.dataset.target);
    });

    document.addEventListener("keydown", e => {
      if (e.key !== "Escape") return;
      ["modal", "prefs-modal", "scan-modal", "move-modal", "annotation-modal"].forEach(id => {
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

    $("btn-add-mensola").addEventListener("click", async () => {
      const input = $("new-mensola");
      const name = input.value.trim();
      if (!name) return;
      if (mensole.some(m => m.toLowerCase() === name.toLowerCase())) { input.value = ""; return; }
      mensole = await BookDB.saveMensole([...mensole, name]);
      input.value = "";
      renderMensolaManager();
      renderMensoleSelect($("field-mensola").value);
      renderBooks();
    });
    $("new-mensola").addEventListener("keydown", e => {
      if (e.key === "Enter") { e.preventDefault(); $("btn-add-mensola").click(); }
    });
    $("mensola-manager").addEventListener("click", async e => {
      const btn = e.target.closest("button[data-mensola-act]");
      if (!btn) return;
      const i = Number(btn.dataset.index);
      const act = btn.dataset.mensolaAct;
      if (act === "remove") {
        const name = mensole[i];
        if (!confirm(`Rimuovere la mensola "${name}"? I libri restano nella libreria.`)) return;
        mensole = await BookDB.saveMensole(mensole.filter((_, idx) => idx !== i));
        for (const b of books) {
          if (b.mensola === name) await BookDB.put({ ...b, mensola: "" });
        }
        await refresh();
        return;
      }
      const j = act === "up" ? i - 1 : i + 1;
      if (j < 0 || j >= mensole.length) return;
      const next = [...mensole];
      [next[i], next[j]] = [next[j], next[i]];
      mensole = await BookDB.saveMensole(next);
      renderMensolaManager();
      renderMensoleSelect($("field-mensola").value);
      renderBooks();
    });

    const openFromList = e => {
      const moveBtn = e.target.closest("[data-move]");
      if (moveBtn) { openMoveModal(moveBtn.dataset.move); return; }
      const orientBtn = e.target.closest("[data-orient]");
      if (orientBtn) {
        const b = books.find(x => x.id === orientBtn.dataset.orient);
        if (b) updateBookProp(b.id, { orientation: b.orientation === "spine" ? "front" : "spine" });
        return;
      }
      const leanBtn = e.target.closest("[data-lean]");
      if (leanBtn) {
        const b = books.find(x => x.id === leanBtn.dataset.lean);
        if (b) updateBookProp(b.id, { lean: b.lean === "" ? "right" : b.lean === "right" ? "left" : "" });
        return;
      }
      const card = e.target.closest("[data-id]");
      if (!card) return;
      const book = books.find(b => b.id === card.dataset.id);
      if (book) openBookModal(book);
    };
    $("book-list").addEventListener("click", openFromList);
    $("book-list").addEventListener("keydown", e => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openFromList(e); }
    });

    // Trascinamento fra mensole e riordino sulla mensola (PC)
    const clearDragHighlights = () => {
      document.querySelectorAll(".mensola.drag-over, .shelf-book.drop-before").forEach(el => el.classList.remove("drag-over", "drop-before"));
    };
    $("book-list").addEventListener("dragstart", e => {
      const card = e.target.closest(".shelf-book");
      if (!card) return;
      draggedId = card.dataset.id;
      card.classList.add("dragging");
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", draggedId);
    });
    $("book-list").addEventListener("dragend", e => {
      e.target.closest(".shelf-book")?.classList.remove("dragging");
      clearDragHighlights();
      draggedId = null;
    });
    $("book-list").addEventListener("dragover", e => {
      const row = e.target.closest(".mensola");
      if (!row || !draggedId) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      clearDragHighlights();
      row.classList.add("drag-over");
      const targetBook = e.target.closest(".shelf-book");
      if (targetBook && targetBook.dataset.id !== draggedId) targetBook.classList.add("drop-before");
    });
    $("book-list").addEventListener("drop", async e => {
      const row = e.target.closest(".mensola");
      if (!row || !draggedId) return;
      e.preventDefault();
      const id = draggedId;
      draggedId = null;
      clearDragHighlights();
      const targetBook = e.target.closest(".shelf-book");
      const name = row.dataset.mensola;
      if (targetBook && targetBook.dataset.id !== id) {
        const first = mensole[0] || "";
        const dragged = books.find(b => b.id === id);
        const list = sortShelfBooks(books.filter(b => b.id !== id && (b.mensola || first) === name));
        const idx = list.findIndex(b => b.id === targetBook.dataset.id);
        list.splice(idx < 0 ? list.length : idx, 0, { ...dragged, mensola: name });
        await assignPositions(name, list);
      } else {
        await moveBookToMensola(id, name);
      }
    });

    $("book-form").addEventListener("submit", async e => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(e.target).entries());
      data.id = $("field-id").value || undefined;
      data.rating = $("field-rating").value;
      data.tags = getCheckedTags();
      data.annotations = currentAnnotations;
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

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    }
  }

  init();
})();
