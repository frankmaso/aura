# Aura

Gioco 3D in prima persona: raccogli l'energia tra le mani e scatenala con i gesti davanti alla webcam
(stesso motore di riconoscimento di Starblade: MediaPipe, calibrazione, controllo della webcam), oppure
con mouse e tastiera. Nel menu scegli **Canyon** o **Isole di Lyra** per l’allenamento libero e i due combattimenti.
La scelta resta salvata nel browser. Cambiando arena si azzera la distruzione.
Su Lyra puoi abbattere gli alberi colpendo i tronchi e aprire crateri che si riempiono d’acqua.

## Avvio in locale

```
node scripts/serve.mjs        # http://localhost:8124/aura/
node scripts/anteprima.mjs    # copia per l'anteprima Claude in dist-anteprima/ (solo mouse: lì la webcam è bloccata)
```

`web/vendor/` è la stessa cartella di Starblade (Three.js 0.187, MediaPipe tasks-vision 1.2.3, modello della mano, font).

## Tecniche e gesti

| Tecnica | Gesto (webcam) | Mouse / tastiera |
|---|---|---|
| Onda Primaria | mani **a coppa molto vicine, quasi a toccarsi**, davanti a te e ben visibili alla webcam, per caricare; poi aprile e **spingile** in avanti verso lo schermo: più è decisa la spinta, più è forte. Mentre esce la guidi muovendo le mani | tieni premuto il sinistro, rilascia |
| Colpo Rapido | **pugno chiuso**: nella mano si accende il colpo (pronto per 1 s); **apri la mano** e parte subito | tasto destro |
| Raffica | colpi rapidi **alternando le due mani** (4 in 2,5 s) | destro ripetuto |
| Disco Tagliente | **pugno con l'indice verso l'alto**: sopra il dito si forma un disco che gira; **spingi la mano in avanti** (o fai un movimento deciso) per lanciarlo. Taglia di netto le colonne di roccia: la parte sopra scivola via | F (tieni premuto, rilascia) |
| Sfera Titanica | due mani aperte **sopra la testa, ben distanziate** (la coppa dell'onda vuole invece le mani quasi a toccarsi: a metà distanza non succede niente): cresce finché le tieni su, e un cerchio a terra mostra dove cadrà (in combattimento segue l'avversario). **Abbassa le mani di scatto** e si schianta sul bersaglio | Q (tieni premuto, rilascia) |
| Guardia | due pugni vicini davanti al viso: riduce i danni dell'80% | Spazio |
| Aura! | due pugni lontani, ai fianchi: sprigioni l'aura del tuo colore in stile anime: onda d'urto all'accensione, poi fiamme di energia a strati che salgono dai bordi dello schermo e pulsano a ondate, fasci di luce e saette e ricarichi l'energia, ma sei più esposto | R |
| Scontro di onde | quando la tua onda incontra quella nemica: pompa le mani avanti e indietro | clic rapidi / Spazio |

Il voto della tecnica (debole / buona / perfetta) premia la carica lunga e la spinta piena.
Colore dell'energia (nella schermata iniziale): rosso, blu o giallo. Le tecniche hanno il centro bianco e il contorno del colore scelto.
Se dalla coppa non passi subito alla spinta, la carica si disperde.

## Struttura

`web/js/`: `mano.js` (riconoscimento, pose a due mani), `poteri.js` (tecniche del giocatore),
`mondo.js` (cielo, terreno deformabile con crateri e roccia fusa, formazioni distruttibili con crolli),
`fx.js` (esplosioni, fumo, onde, fulmini), `nemici.js` (avversari e scontro di onde), `main.js` (flusso, HUD, input).
`window.__A` è l'aggancio per le prove (`__A.sim(secondi)` fa avanzare il gioco senza disegnare);
`tests/mano3d.cjs` crea mani sintetiche in 3D per provare le pose senza webcam.
