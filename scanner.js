// Scansione codice a barre: BarcodeDetector nativo dove disponibile,
// altrimenti decoder WASM locale (ZXing) compatibile con iPhone/Safari.
const BookScanner = (() => {
  const NATIVE_FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e"];
  let stream = null;
  let running = false;
  let timer = null;
  let detector = null;
  let usingNative = false;
  let canvas = null;
  let ctx = null;

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src;
      s.onload = resolve;
      s.onerror = reject;
      document.head.appendChild(s);
    });
  }

  async function ensureDetector() {
    if ("BarcodeDetector" in window) {
      try {
        const supported = await BarcodeDetector.getSupportedFormats();
        const usable = NATIVE_FORMATS.filter(f => supported.includes(f));
        if (usable.length) {
          detector = new BarcodeDetector({ formats: usable });
          usingNative = true;
          return;
        }
      } catch { /* fallback a ZXing */ }
    }
    usingNative = false;
    if (!window.ZXingWASM) await loadScript("./vendor/zxing-reader.js");
    window.ZXingWASM.setZXingModuleOverrides({ locateFile: file => "./vendor/" + file });
  }

  function grabFrame(video) {
    if (!canvas) {
      canvas = document.createElement("canvas");
      ctx = canvas.getContext("2d", { willReadFrequently: true });
    }
    const maxW = 640;
    const scale = video.videoWidth > maxW ? maxW / video.videoWidth : 1;
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    return ctx.getImageData(0, 0, canvas.width, canvas.height);
  }

  async function detectOnce(video) {
    const frame = grabFrame(video);
    if (usingNative) {
      const codes = await detector.detect(canvas);
      return codes.map(c => c.rawValue || c.value).filter(Boolean);
    }
    const results = await window.ZXingWASM.readBarcodes(frame, {
      formats: ["EAN-13", "EAN-8", "UPC-A", "UPC-E"]
    });
    return results.map(r => r.text).filter(Boolean);
  }

  function stop() {
    running = false;
    if (timer) { clearTimeout(timer); timer = null; }
    if (stream) {
      stream.getTracks().forEach(t => t.stop());
      stream = null;
    }
  }

  async function start(video, statusEl, onDetected) {
    stop();
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("Fotocamera non disponibile in questo browser.");
    }
    statusEl.textContent = "Avvio fotocamera…";
    await ensureDetector();

    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false
    });
    video.srcObject = stream;
    await video.play();
    running = true;
    statusEl.textContent = "Inquadra il codice a barre sul retro del libro…";

    let busy = false;
    const loop = async () => {
      if (!running) return;
      if (!busy && video.readyState >= 2) {
        busy = true;
        try {
          const codes = await detectOnce(video);
          const isbn = codes.map(c => ISBNLookup.normalizeIsbn(c)).find(Boolean);
          if (isbn) {
            stop();
            statusEl.textContent = `ISBN rilevato: ${isbn}`;
            onDetected(isbn);
            return;
          }
        } catch {
          // frame non leggibile: si riprova
        } finally {
          busy = false;
        }
      }
      if (running) timer = setTimeout(loop, 220);
    };
    loop();
  }

  return { start, stop };
})();
