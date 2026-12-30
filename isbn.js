// Ricerca metadati libro a partire da ISBN / EAN-13 (Open Library + Google Books)
const ISBNLookup = (() => {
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

  async function fromOpenLibrary(isbn) {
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

  return {
    normalizeIsbn,
    async lookup(raw) {
      const isbn = normalizeIsbn(raw);
      if (!isbn) return null;
      return (await fromOpenLibrary(isbn)) || (await fromGoogleBooks(isbn)) || { isbn, title: "", author: "", pagesTotal: null, coverUrl: "", source: "" };
    }
  };
})();
