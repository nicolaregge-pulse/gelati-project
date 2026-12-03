# Bilanciatore gelato assistito

Web app per bilanciare ricette di gelato (gelato, sorbetto, granita, vegano, gastronomico) con il metodo del file Excel *Cucina.li Bilanciali Professional 1.3.0*: zuccheri, grassi, SLNG, altri solidi, solidi totali, POD, PAC, frutta, alcolici, neutri, calorie e temperatura di servizio. Le formule riproducono quelle del foglio "Bilanciamento" e danno gli stessi valori.

Pagina statica, senza build: `index.html` + `engine.js` + `data.json` + `config.js`.

## File

| File | Contenuto |
|---|---|
| `index.html` | Interfaccia: Assistente, Bilanciatore, Ricette, Ingredienti (con dispensa), Profili |
| `engine.js` | Motore di calcolo (`Engine.calcola`) e auto-bilanciatore (`Engine.bilancia`, minimi quadrati con vincoli). Funziona anche in Node (`require('./engine.js')`) |
| `data.json` | 265 ingredienti, 7 profili con minimi e massimi, 30 ricette, estratti dal file Excel |
| `config.js` | `aiEndpoint`: indirizzo del server per l'assistente (vuoto = assistente spento fuori da claude.ai) |
| `server/worker.js` | Esempio di server (Cloudflare Worker) che inoltra le richieste a Claude |

## Cosa funziona dove

| Funzione | Dentro claude.ai (artifact) | Su GitHub Pages, senza server | Su GitHub Pages con `aiEndpoint` |
|---|---|---|---|
| Bilanciatore, auto-bilanciamento, ricette, ingredienti, profili | sì | sì | sì |
| Salvataggio di ricette, alimenti e dispensa | account claude.ai | solo nel browser (localStorage) | solo nel browser (localStorage) |
| Esporta Excel | sì | sì (SheetJS da cdnjs) | sì |
| Dettatura vocale | sì | Chrome/Edge (Web Speech API, `it-IT`) | Chrome/Edge |
| Assistente, lettura foto di etichette e dispensa, importa ricetta dal web | sì | **no** | sì |

## Server necessario per l'assistente

L'assistente chiama un modello Claude. Fuori da claude.ai serve un piccolo server che custodisce la chiave API, perché la chiave non può stare nel codice pubblico.

Contratto richiesto dalla pagina:

```
POST {aiEndpoint}
Content-Type: application/json
{ "prompt": "<istruzioni + contesto + richiesta>", "images": ["data:image/jpeg;base64,..."], "tier": "default" | "complex" }

200 OK
{ "text": "<risposta del modello, che contiene un oggetto JSON>" }
```

La pagina estrae l'oggetto JSON dal testo. Con 429 mostra "troppe richieste", con altri errori "riprova".

`server/worker.js` implementa questo contratto con le Messages API di Anthropic. Per usarlo:
1. Crea un Worker su Cloudflare e incolla il file.
2. Imposta il secret `ANTHROPIC_API_KEY` e la variabile `ALLOWED_ORIGIN` (l'indirizzo della pagina GitHub Pages).
3. Metti l'URL del Worker in `config.js` → `aiEndpoint`.

Consigli: aggiungere un limite di richieste o un'autenticazione, perché il Worker è raggiungibile da chiunque conosca l'indirizzo e ogni chiamata ha un costo.

## Database (facoltativo)

Fuori da claude.ai i dati dell'utente restano nel browser: chiave `localStorage` `gelato-ov`, con la struttura `{ ing, rec, prof, pan }`. Sono modifiche sopra ai dati di base di `data.json`, e una voce `{deleted:true}` cancella un elemento di base. Per sincronizzare più dispositivi o più persone serve un database. Il punto da cambiare è l'oggetto `Store` in `index.html` (`init`, `put`).

## Nota sui dati

`data.json` contiene ingredienti, profili e ricette presi dal file Excel commerciale *Bilanciali Professional*. Con il repository pubblico questi dati sono visibili a chiunque.
