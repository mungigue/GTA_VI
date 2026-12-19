# VICE COAST — browser open-world

Una vertical slice 3D per browser costruita con Three.js 0.187. Include una città costiera procedurale, edifici istanziati, asfalto PBR, HDRI, acqua animata, traffico e auto in scala reale. La build 0.6.0 aggiunge cittadini persistenti, conversazioni contestuali, smartphone diegetico, economia, social cittadini, meteo e risposta della polizia.

## Avvio con un doppio clic (Windows)

1. Scarica la versione aggiornata della repository con **Code → Download ZIP** ed estrai la cartella.
2. Nella cartella estratta fai doppio clic su **AVVIA_GIOCO.bat**.
3. Si aprirà automaticamente il browser su localhost. Premi **ENTRA IN CITTÀ**.

**Non aprire `index.html` direttamente:** Chrome blocca i moduli JavaScript ES con `file://`. Il launcher crea un server HTTP limitato a `127.0.0.1`, solo sul PC locale. Non richiede Python, Node.js o Visual Studio Code.

Per chiudere, torna alla finestra del launcher e premi **CTRL+C**.

È necessaria una connessione Internet per Three.js, le texture PBR, l'HDRI e i font. Auto, palme, edifici e personaggi procedurali sono generati localmente.

## Ray tracing reale

Durante la guida il gioco usa il renderer WebGPU con fallback WebGL 2, ombre, materiali fisici e risoluzione adattiva per privilegiare la fluidità.

Premi **P** oppure il pulsante **RT FOTO** per avviare la modalità path tracing:
- costruisce una struttura BVH della scena con worker dedicati;
- traccia raggi per riflessioni e trasporto della luce;
- accumula progressivamente fino a 96 campioni;
- ferma la simulazione mentre la vista viene calcolata, per non rallentare la guida.

Questa modalità richiede un browser con **WebGPU** e una GPU compatibile. Se WebGPU non è disponibile, il gioco continua in modalità PBR/WebGL 2 e il pulsante RT resta disabilitato. Il path tracing è una modalità statica/cinematica, non un ray tracing continuo mentre l'auto si muove.

## Comandi

| Tasto | Azione |
|---|---|
| W / A / S / D | Guida o movimento a piedi |
| SHIFT | Boost / corsa |
| SPACE | Freno a mano |
| E | Scendi / entra nel veicolo |
| P | Ray tracing foto (solo WebGPU) |
| ESC | Pausa |

## Città viva — sistemi 0.4.0

- **12 cittadini identificabili** con età, professione, quartiere, stato civile, tratti caratteriali e profili di memoria differenti. Le persone camminano, cambiano destinazione e reagiscono a paura, fiducia, rabbia e gratitudine.
- **Dialogo libero contestuale**: avvicinati a un cittadino e premi **F**. Puoi scrivere domande, scuse, complimenti, minacce, richieste di lavoro o offerte di denaro. Le risposte e le reazioni dipendono dal profilo e dagli incontri precedenti.
- **Dossier cittadini**: i profili vengono sbloccati quando incontri una persona; la cronologia delle conversazioni rimane consultabile dallo smartphone.
- **Economia**: denaro contante, saldo bancario, depositi e prelievi. Puoi offrire denaro durante i dialoghi; le persone ricordano i favori e reagiscono.
- **Ordine pubblico**: minacce e rapine possono generare testimoni, chiamate alla polizia, livello di ricercato e pattuglie che inseguono il giocatore.
- **Mondo dinamico**: orologio accelerato, variazioni del meteo, pioggia 3D e asfalto più riflettente durante gli acquazzoni. Il feed social riceve aggiornamenti generati dagli eventi e dalla vita quotidiana.
- **Salvataggio locale**: progressi, contanti, conto, contatti, relazioni e conversazioni sono salvati in `localStorage` nel browser utilizzato.

Le conversazioni sono gestite da un **motore locale a regole e stato**: non è collegato a un servizio LLM remoto e non genera dialoghi vocali. La persistenza è locale al browser, non sincronizzata fra dispositivi. La simulazione è una vertical slice giocabile, non una riproduzione letterale di ogni sistema AAA descritto nel master prompt.

Comandi rapidi da provare: esci dall'auto con **E**, avvicinati alla persona sul marciapiede e premi **F**; chiedi `come ti chiami?`, `che lavoro fai?`, `che ora è?` oppure scrivi `ti offro 50`. Premi **TAB** per aprire il telefono e consultare il dossier, la banca e i social.

## Grafica e asset

- Auto: carrozzerie procedurali locali con tre sagome, ruote e dettagli generati in scena.
- Asfalto PBR e HDRI: Poly Haven CC0.
- Edifici, illuminazione, palme, traffico, cittadini e dettagli: scena procedurale locale.
- Edifici, lampioni, segnaletica e traffico usano instancing per ridurre le draw call.
- La risoluzione del renderer si adatta in base al frame time, con limite iniziale al pixel ratio.

Il progetto è originale e indipendente: non include asset o contenuti ufficiali Rockstar Games.

## Pubblicazione online con GitHub Pages

Per il primo utilizzo, apri **Settings → Pages**:
https://github.com/mungigue/GTA_VI/settings/pages

**Nota:** Pages deve essere abilitato una volta dal proprietario della repository. Al momento il workflow segnala che il sito Pages non è ancora configurato; dopo aver selezionato GitHub Actions, ogni push su `main` pubblicherà automaticamente la build.

In **Build and deployment**, imposta **Source: GitHub Actions**. Dopo che il workflow termina con esito verde, il gioco sarà disponibile a:

**https://mungigue.github.io/GTA_VI/**

## Stato del progetto

**0.4.0 — Pre-alpha.** Renderer WebGPU, modalità path tracing statica, auto in scala reale e orientamento corretto, edifici e strade ottimizzati. Non è ancora un gioco AAA: il progetto è una vertical slice browser con guida 3D, città procedurale e simulazione sociale locale. Restano da sviluppare animazioni avanzate, collisioni complete, audio spaziale, missioni ramificate, backend LLM e persistenza remota.
