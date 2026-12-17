# Wolink

Tutti i tuoi account di messaggistica in una sola finestra, per macOS (Electron).
Codice originale: non è derivato da altre app e non è affiliato a nessuna.

## Cosa fa

- Signal e iMessage (che non hanno versione web) sono scorciatoie che aprono l'app installata sul Mac, senza badge.
- Un servizio per ogni account, scelto da un catalogo di oltre 180 servizi con ricerca (WhatsApp, Slack, Gmail, Notion, ChatGPT, …) o con URL personalizzato, ognuno con **sessione isolata** (`persist:svc-<id>`): cookie e login non si mescolano.
- **Workspace** personalizzabili (nome, emoji, colore) e 4 **aspetti** grafici (Impostazioni ⌘,).
- Badge dei non letti sul Dock, notifiche, **Non disturbare** globale e silenzio per servizio.
- Blocco pubblicità e tracker (Ghostery adblocker), attivabile per servizio.
- Ricerca nella pagina, cambio rapido ⌘K, riordino con il trascinamento.
- Assistente AI (⌘J) opzionale: usa **la tua** chiave API Anthropic, salvata cifrata con `safeStorage`. Quando lo usi, il testo della pagina viene inviato ad Anthropic.

## Usarlo

```
npm install
npm start        # sviluppo
npm test
npm run pack     # crea dist/Wolink-darwin-arm64/Wolink.app
```

Richiede Node 20+ e macOS su Apple Silicon (per `pack`). L'app impacchettata è firmata solo ad-hoc: non è notarizzata.

## Sicurezza

I servizi girano in `<webview>` senza preload, con sandbox, solo `https` e solo partizioni `persist:svc-*`. Il CSP della finestra principale è `default-src 'self'`.

## Licenza

MIT, vedi `LICENSE`.
