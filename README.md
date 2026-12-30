# Chapter

PWA per tracciare i libri letti, con dati salvati **in locale** sul dispositivo (IndexedDB).

## Funzioni
- Libreria personalizzabile: vista Griglia / Scaffale / Lista, ordinamento, scaffali/etichette
- Vista **Scaffale** realistica: mensole personalizzabili, libri in copertina o con il **dorso** rivolto verso di te, libri **inclinati** appoggiati agli altri; trascina per spostarli e riordinarli (PC) oppure usa i pulsanti «↔» «⟳» «⟋» (anche su iPhone)
- Voto da **0 a 5 stelle con mezze stelle**
- Metadati: genere, tipo (romanzo, saggio…), anno di pubblicazione, lingua originale
- **Note per pagina e citazioni**, con possibilità di **fotografare una frase** e leggerne il testo con **OCR italiano locale** (Tesseract WASM + modello italiano in `vendor/ocr/`, funziona offline dopo il primo caricamento)
- Aggiunta libro con scansione codice a barre (ISBN) e compilazione automatica da Open Library (JSONP, compatibile con iOS Safari) / Google Books; ricerca manuale per ISBN digitato
- Ricerca, filtri per stato e scaffale, statistiche
- Backup/import JSON (include libri, preferenze, etichette, mensole, note e citazioni con foto)

## Struttura
- `index.html` — interfaccia
- `styles.css` — stili responsive
- `db.js` — accesso a IndexedDB (v2) ed export/import
- `app.js` — logica dell'interfaccia
- `isbn.js` — ricerca metadati da ISBN
- `scanner.js` + `vendor/zxing*` — scansione barcode (BarcodeDetector o ZXing WASM locale)
- `ocr.js` + `vendor/ocr/` — lettura testo da foto (Tesseract WASM + italiano)
- `manifest.webmanifest` + `sw.js` — installazione e supporto offline
- `icons/` — icone app

## Uso in locale (PC)
Serve un server HTTP (non aprire direttamente `index.html`):

```powershell
python -m http.server 8000
```

Poi apri http://localhost:8000.

## Pubblicazione su GitHub Pages (per iPhone)
1. Crea un repository su GitHub (es. `chapter`).
2. Carica tutti i file di questa cartella nella radice del repository (branch `main`).
3. Su GitHub: **Settings → Pages → Build and deployment → Source: Deploy from a branch → main / (root) → Save**.
4. Apri l'URL `https://isdies.github.io/chapter/` su iPhone con Safari.
5. **Condividi → Aggiungi alla schermata Home** per usarlo come app.

## Backup
I dati non si sincronizzano tra dispositivi. Nella scheda **Dati** puoi esportare/importare un file JSON.
