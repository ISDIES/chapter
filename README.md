# I Miei Libri

PWA per tracciare i libri letti, con dati salvati **in locale** sul dispositivo (IndexedDB).

## Struttura
- `index.html` — interfaccia
- `styles.css` — stili responsive
- `db.js` — accesso a IndexedDB ed export/import
- `app.js` — logica dell'interfaccia
- `manifest.webmanifest` + `sw.js` — installazione e supporto offline
- `icons/` — icone app

## Uso in locale (PC)
Serve un server HTTP (non aprire direttamente `index.html`):

```powershell
python -m http.server 8000
```

Poi apri http://localhost:8000.

## Pubblicazione su GitHub Pages (per iPhone)
1. Crea un repository su GitHub (es. `app-libri`).
2. Carica tutti i file di questa cartella nella radice del repository (branch `main`).
3. Su GitHub: **Settings → Pages → Build and deployment → Source: Deploy from a branch → main / (root) → Save**.
4. Apri l'URL `https://<tuo-utente>.github.io/<nome-repo>/` su iPhone con Safari.
5. **Condividi → Aggiungi alla schermata Home** per usarlo come app.

## Backup
I dati non si sincronizzano tra dispositivi. Nella scheda **Dati** puoi esportare/importare un file JSON.
