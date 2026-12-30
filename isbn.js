// Ricerca metadati libro a partire da ISBN / EAN-13.
// Usa JSONP come via principale (funziona su iOS Safari anche senza CORS)
// con fallback su API CORS di Open Library e Google Books.
const ISBNLookup = (() => {
  let jsonpSeq = 0;

  function normalizeIsbn(raw) {
    const digits = String(raw || "").replace(/[^0-9Xx]/g, "").toUpperCase();
    if (digits.length === 13 && /^(978|979)/.test(digits)) return digits;
    if (digits.length === 10 && /^\d{9}[\dX]$/.test(digits)) return isbn10to13(digits);
    return null;
  }

  function isbn10to13(isbn10) {
    const body = "978" + isbn10.slice(0, 9);
    let sum = 0;
    for (let i = 0; i < 12; i++) sum += Number(body[i]) * (i % 2 === 0 ? 1 : 3);
    return body + String((10 - (sum % 10)) % 10);
  }

  function jsonp(urlTemplate, timeoutMs = 9000) {
    return new Promise(resolve => {
      const cb = "__chapterJsonp_" + (++jsonpSeq);
      const script = document.createElement("script");
      let done = false;
      let timer;
      const finish = value => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        delete window[cb];
        script.remove();
        resolve(value || null);
      };
      window[cb] = finish;
      script.src = urlTemplate.replace("__CALLBACK__", cb);
      script.onerror = () => finish(null);
      timer = setTimeout(() => finish(null), timeoutMs);
      document.head.appendChild(script);
    });
  }

  async function fetchJson(url, timeoutMs = 8000) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, { signal: ctrl.signal });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  function pickCover(cover) {
    if (!cover) return "";
    return cover.large || cover.medium || cover.small || "";
  }

  // Via principale: Open Library Books API in JSONP (nessun CORS richiesto)
  async function fromOpenLibraryJsonp(isbn) {
    const data = await jsonp(
      `https://openlibrary.org/api/books?bibkeys=ISBN:${isbn}&format=json&jscmd=data&callback=__CALLBACK__`
    );
    const b = data && (data[`ISBN:${isbn}`] || Object.values(data)[0]);
    if (!b || !b.title) return null;
    return {
      isbn,
      title: String(b.title).trim(),
      author: Array.isArray(b.authors) ? b.authors.map(a => a.name || "").filter(Boolean).join(", ") : "",
      pagesTotal: Number(b.number_of_pages) > 0 ? Number(b.number_of_pages) : null,
      coverUrl: pickCover(b.cover),
      source: "Open Library"
    };
  }

  // Fallback 1: Open Library edition + ricerca per ISBN
  async function fromOpenLibraryFetch(isbn) {
    let data = await fetchJson(`https://openlibrary.org/isbn/${isbn}.json`);
    if (!data || !data.title) {
      const search = await fetchJson(`https://openlibrary.org/search.json?q=isbn:${isbn}&limit=1`);
      const doc = search?.docs?.[0];
      if (doc) {
        data = {
          title: doc.title,
          authors: (doc.author_name || []).map(name => ({ name })),
          number_of_pages: doc.number_of_pages_median || doc.number_of_pages,
          covers: doc.cover_i ? [doc.cover_i] : []
        };
      }
    }
    if (!data || !data.title) return null;

    let author = "";
    if (Array.isArray(data.authors) && data.authors.length) {
      if (data.authors[0].name) author = data.authors[0].name;
      else if (data.authors[0].key) {
        const a = await fetchJson(`https://openlibrary.org${data.authors[0].key}.json`);
        author = a?.name || "";
      }
    }
    const coverId = Array.isArray(data.covers) && data.covers[0];
    return {
      isbn,
      title: String(data.title).trim(),
      author: author.trim(),
      pagesTotal: Number(data.number_of_pages) > 0 ? Number(data.number_of_pages) : null,
      coverUrl: coverId ? `https://covers.openlibrary.org/b/id/${coverId}-L.jpg` : "",
      source: "Open Library"
    };
  }

  // Fallback 2: Google Books (a volte limita le richieste, usato solo se serve)
  async function fromGoogleBooks(isbn) {
    const data = await fetchJson(`https://www.googleapis.com/books/v1/volumes?q=isbn:${isbn}`);
    const item = data?.items?.[0]?.volumeInfo;
    if (!item || !item.title) return null;
    const thumb = item.imageLinks?.large || item.imageLinks?.thumbnail || "";
    return {
      isbn,
      title: String(item.title).trim(),
      author: Array.isArray(item.authors) ? item.authors.join(", ").trim() : "",
      pagesTotal: Number(item.pageCount) > 0 ? Number(item.pageCount) : null,
      coverUrl: thumb ? thumb.replace(/^http:\/\//, "https://") : "",
      source: "Google Books"
    };
  }

  // Copertina aggiuntiva da Google Books viewapi (JSONP), se manca
  async function enrichCover(result, isbn) {
    if (result.coverUrl) return result;
    const data = await jsonp(
      `https://books.google.com/books?jscmd=viewapi&bibkeys=ISBN:${isbn}&format=json&callback=__CALLBACK__`,
      6000
    );
    const thumb = data && data[`ISBN:${isbn}`]?.thumbnail_url;
    if (thumb) result.coverUrl = String(thumb).replace(/^http:\/\//, "https://");
    return result;
  }

  return {
    normalizeIsbn,
    async lookup(raw) {
      const isbn = normalizeIsbn(raw);
      if (!isbn) return { isbn: "", title: "", author: "", pagesTotal: null, coverUrl: "", source: "", found: false };
      const result =
        (await fromOpenLibraryJsonp(isbn)) ||
        (await fromOpenLibraryFetch(isbn)) ||
        (await fromGoogleBooks(isbn)) ||
        { isbn, title: "", author: "", pagesTotal: null, coverUrl: "", source: "" };
      if (result.title) await enrichCover(result, isbn);
      return { ...result, found: Boolean(result.title) };
    }
  };
})();
