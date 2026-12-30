// OCR italiano locale per leggere il testo da una foto di una frase
// (Tesseract.js + modello italiano serviti dalla stessa origine e messi in cache dal SW)
const PhotoOCR = (() => {
  const BASE = new URL("./vendor/ocr/", location.href).href;
  let scriptPromise = null;
  let workerPromise = null;

  function loadScript() {
    if (scriptPromise) return scriptPromise;
    scriptPromise = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = BASE + "tesseract.min.js";
      s.onload = resolve;
      s.onerror = () => reject(new Error("Impossibile caricare il modulo OCR."));
      document.head.appendChild(s);
    });
    return scriptPromise;
  }

  async function getWorker(logger) {
    if (workerPromise) return workerPromise;
    workerPromise = (async () => {
      await loadScript();
      return Tesseract.createWorker("ita", 1, {
        workerPath: BASE + "worker.min.js",
        workerBlobURL: false,
        corePath: BASE,
        langPath: BASE,
        gzip: true,
        logger: m => { if (logger && m.status) logger(m.status, m.progress); }
      });
    })().catch(err => { workerPromise = null; throw err; });
    return workerPromise;
  }

  // Riduce e comprime la foto per salvarla nel backup senza occupare troppo spazio
  async function compressPhoto(file, maxW = 1200) {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = url;
      });
      const scale = img.naturalWidth > maxW ? maxW / img.naturalWidth : 1;
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      return { canvas, dataUrl: canvas.toDataURL("image/jpeg", 0.72) };
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function recognize(image, logger) {
    const worker = await getWorker(logger);
    const { data } = await worker.recognize(image);
    return (data.text || "").replace(/\s+/g, " ").trim();
  }

  return { compressPhoto, recognize };
})();
