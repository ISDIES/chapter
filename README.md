# Chapter

PWA per tracciare i libri letti, con dati salvati **in locale** sul dispositivo (IndexedDB).

## Funzioni
- Libreria personalizzabile: vista Griglia / Scaffale / Lista, ordinamento, scaffali/tag
- Aggiunta libro con scansione codice a barre (ISBN) e compilazione automatica da Open Library / Google Books
- Ricerca, filtri per stato e scaffale, statistiche
- Backup/import JSON (include anche preferenze e scaffali)

## Struttura
- `index.html` — interfaccia
- `styles.css` — stili responsive
- `db.js` — accesso a IndexedDB (v2) ed export/import
- `app.js` — logica dell'interfaccia
- `isbn.js` — ricerca metadati da ISBN
- `scanner.js` + `vendor/` — scansione barcode (BarcodeDetector o ZXing WASM locale)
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
