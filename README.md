# Aura

Gioco 3D in prima persona: raccogli l'energia tra le mani e scatenala con i gesti davanti alla webcam
(stesso motore di riconoscimento di Starblade: MediaPipe, calibrazione, controllo della webcam), oppure
con mouse e tastiera. Due modalità: **Canyon libero** (demo di distruzione) e due **combattimenti**.

## Avvio in locale

```
node scripts/serve.mjs        # http://localhost:8124/aura/
node scripts/anteprima.mjs    # copia per l'anteprima Claude in dist-anteprima/ (solo mouse: lì la webcam è bloccata)
```

`web/vendor/` è la stessa cartella di Starblade (Three.js 0.187, MediaPipe tasks-vision 1.2.3, modello della mano, font).

## Tecniche e gesti

| Tecnica | Gesto (webcam) | Mouse / tastiera |
|---|---|---|
| Onda Primaria | mani unite **a coppa** (meglio **al fianco**: carica ×1.5), poi **spinta** in avanti a palmi aperti verso lo schermo; più la spingi verso la webcam, più è forte. Mentre esce la guidi muovendo le mani | tieni premuto il sinistro, rilascia |
| Colpo Rapido | pugno chiuso che si apre di scatto (una mano) | tasto destro |
| Raffica | colpi rapidi alternando le mani (4 in 2 s) | destro ripetuto |
| Raggio Perforante | indice teso, altre dita chiuse: scava solchi e taglia la roccia | F |
| Sfera Titanica | due mani aperte **sopra la testa** (cresce finché le tieni su), poi abbassale in avanti per lanciarla | Q (tieni premuto, rilascia) |
| Guardia | due pugni vicini davanti al viso: riduce i danni dell'80% | Spazio |
| Concentrazione | due pugni lontani, ai fianchi: ricarica l'energia (ma sei più esposto) | R |
| Scontro di onde | quando la tua onda incontra quella nemica: pompa le mani avanti e indietro | clic rapidi / Spazio |

Il voto della tecnica (debole / buona / perfetta) premia la postura: carica al fianco, spinta piena, carica lunga.
Se dalla coppa non passi subito alla spinta, la carica si disperde.

## Struttura

`web/js/`: `mano.js` (riconoscimento, pose a due mani), `poteri.js` (tecniche del giocatore),
`mondo.js` (cielo, terreno deformabile con crateri e roccia fusa, formazioni distruttibili con crolli),
`fx.js` (esplosioni, fumo, onde, fulmini), `nemici.js` (avversari e scontro di onde), `main.js` (flusso, HUD, input).
`window.__A` è l'aggancio per le prove (`__A.sim(secondi)` fa avanzare il gioco senza disegnare);
`tests/mano3d.cjs` crea mani sintetiche in 3D per provare le pose senza webcam.
