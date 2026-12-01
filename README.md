# Pixies

Jocs de tauler multijugador sobre grafs, sense registre. Python/FastAPI i Socket.IO
validen les accions; React dibuixa el tauler SVG. Les sales viuen en memòria i es
perden quan es reinicia el backend. Fes servir un únic procés de servidor.

## Desenvolupament

Cal Python 3.14+, `uv` i Node.js 22.12+.

```bash
cd backend
uv sync
uv run uvicorn main:app --reload
```

En un altre terminal:

```bash
cd frontend
npm install
npm run dev
```

Obre **http://localhost:5173**. El client connecta al mateix host de la web, al
port 8000. `VITE_BACKEND_URL` permet indicar un altre backend; deixa'l buit per
fer servir aquest comportament automàtic. `GET /` al backend comprova
que respon i Socket.IO utilitza `/socket.io`.

## Partides

Crea una sala amb un nom i comparteix el codi, l'enllaç `/?room=ABCDEF` o el QR
local. Una invitació prepara el mateix formulari d'entrada. Cada context de
navegador identifica un jugador: per provar-ne diversos, usa perfils separats o
el playtest. L'amfitrió inicia la partida; aleshores ja no entren participants nous.

Abans de començar, l'amfitrió tria el **Joc** al vestíbul:

- **Festa** (selecció inicial): cursa curta, moltes trobades, moviment en tots dos
  sentits, 16 reptes amb les cinc formes disponibles i tres caselles de maledicció.
- **Expedició**: ruta més llarga, trobades espaiades, només cap endavant,
  12 reptes de tres categories i quatre caselles de maledicció.
- **Cursa clàssica**: el joc bàsic sense reptes ni maledicció.

Les dues plantilles estan completes a `backend/example_game.json` i
`backend/example_expedition.json`; la cursa clàssica usa `backend/default_game.json`.
El frontend importa aquests JSON directament, sense duplicar-ne les regles;
el servidor valida la selecció amb el mateix `start_game.definition` de sempre.
Edita els JSON per canviar les proves, les categories o la maledicció; en producció
cal tornar a compilar el frontend. Les instruccions físiques les interpreta el grup.

El navegador desa una clau privada per sala a `localStorage`: refrescar o reobrir
recupera la posició, el torn i la tirada pendent. La clau no es comparteix al QR
ni als estats públics. Una segona finestra demana **Continuar aquí** abans de
prendre el control. Una confirmació perduda consulta l'estat sense repetir l'acció.

Desconnectar conserva la plaça. L'amfitrió pot saltar el torn o retirar un absent;
sortir explícitament o retirar-lo invalida la clau. L'amfitrió desconnectat té
15 segons per tornar abans del traspàs al primer jugador connectat. Les sales
sense connexions caduquen als quinze minuts; recuperar-les abans cancel·la el termini.

El dau compta arestes, sense repetir caselles durant un moviment. La meta exigeix
una tirada exacta; una captura retorna la fitxa a la seva sortida. El tauler admet
rutes alternatives, pan i zoom. `generate_board(players, seed=42)` reprodueix un
graf.

Un doble toc al tauler centra la teva fitxa i recupera el zoom inicial. La càmera
segueix qui juga i mostra el destí del moviment abans de passar al torn següent.
Pots arrossegar o fer pinça per explorar; les transicions respecten la preferència
de moviment reduït del dispositiu.

Les captures, els canvis de maledicció i les victòries mostren una targeta
animada compartida, amb el protagonista i les conseqüències. Es tanca sola al
cap d’uns cinc segons o amb **×**. Els avisos s’encuen i la victòria té prioritat;
sincronitzar o refrescar no repeteix un avís antic. `game_state.last_event`
identifica l’últim esdeveniment destacat amb un ID únic, `kind`, `player_id`,
`captured_ids`, `curse_from` i `curse_to`; només el servidor el publica.

El selector **Appearance on this device**, al vestíbul i al menú de partida,
canvia l'estètica en aquest dispositiu i desa la preferència. **Bàsica** ofereix
una interfície mínima; **Atles**, inicial si no hi ha cap preferència desada, és un
arxipèlag mediterrani de tintes turquesa, coral, violeta i verd. Combina una portada
il·lustrada amb capes de profunditat, gra d'impressió, un far interactiu i illes que
segueixen els camins reals de cada partida. També es conserven les cinc aparences anteriors.
El tauler d'Atles afegeix medallons festonejats, corda trenada, motius d'exploració,
platges amb relleu, vegetació i petits vaixells. Els motius són ornamentals: les
categories conserven el seu color i forma, i només les regles del joc els donen efectes.
Canviar l'aparença conserva la partida, les regles i l'estètica dels altres jugadors.

**Crim de mitjanit** és un pack independent a `frontend/src/themes/midnight/`:
cartell de terror amb una mansió i una llanterna interactiva, expedients de paper
tacats de sang, un plànol de passadissos amb fil vermell, empremtes i espelmes,
fitxes de proves i cartes de repte com dossiers policials. La boira, la llum,
la pols i els detalls de tinta tenen animacions lentes; el moviment reduït les
atura. Les il·lustracions del crim són decoratives i no afegeixen rols ni regles.
Es pot escollir al mateix selector d'aparença del vestíbul o del menú de partida.

### Crear o reutilitzar una estètica

Cada aparença viu en una carpeta pròpia de `frontend/src/themes/`:

```text
themes/
  base.css              # aspecte compartit per defecte
  minimal/
    theme.json          # { "name": "Bàsica" }
    theme.css
  atlas/
    theme.json
    theme.css
    art.tsx             # il·lustració interactiva i paisatge generat, opcionals
    BoardWorld.tsx      # costa, sorra i decoració generades des del graf
    BoardTokens.tsx     # gravats i motius ornamentals de les caselles
    ocean.svg           # recursos locals de l'aparença
    paper.svg
```

Per afegir-ne una, copia una carpeta, canvia el nom a `theme.json` i ajusta els
selectors de `theme.css` al nom de la carpeta. Es descobreix automàticament;
no cal editar React ni registrar-la en una llista. En producció cal recompilar.

```css
/* Exemple per a themes/nova/theme.css */
:root[data-theme="nova"] {
  --bg-color: #f5edda;
  --surface-color: #fffaf0;
  --text-color: #273d38;
  --primary-color: #ae482e;
  --font-family: Georgia, serif;
}
:root[data-theme="nova"] .dice { border-radius: 2px; }
```

`styles/layout.css` conserva l'estructura, les mides i els gestos; `themes/base.css`
conté l'aspecte compartit. Els packs poden canviar variables i qualsevol regla visual
de panells, controls, dau, camins, caselles i fitxes, amb recursos relatius com
`url('./ocean.svg')`. Limita **tots** els selectors a `:root[data-theme="nova"]`
per evitar que l'aparença afecti les altres; els estils dels packs es carreguen junts.
Les variables de referència són a les carpetes `minimal/` i `atlas/`.

Mantén els controls tàctils accessibles, les transformacions de càmera i posició,
les inicials dels jugadors i els colors i formes de les categories definits pel joc.
La identitat de jugador arriba com `--player-hue`; el tema en deriva `--player-color`.
La configuració estètica és CSS i recursos visuals, sense lògica de regles.

Un pack també pot incloure un `art.tsx` opcional amb un component React per a
il·lustracions i interaccions purament visuals. El contracte és `ArtworkProps`, a
`themes/types.ts`: rep `scene: 'lobby'`, o `scene: 'board'` amb les caselles públiques
ja orientades per al dispositiu i les arestes. Es dibuixa abans de camins, caselles
i fitxes, sense capturar gestos ni accedir a accions o estat privat. Atles genera
costa, vegetació i pobles amb SVG; no afegeix un altre motor ni dependències.
Respecta `prefers-reduced-motion` en totes les animacions i efectes de cursor.

`scene: 'tokens'` rep les mateixes coordenades i categories i dibuixa els ornaments
per sobre de les caselles i per sota de les fitxes. Les dues capes del mapa tenen
`pointer-events: none`: les accions continuen a les caselles originals. El manifest
pot afegir `tilePaths` amb camins SVG locals per a `normal`, `start` i `finish`;
no altera la forma i el color de les categories ni les connexions del graf.

## Definició del joc

`backend/default_game.json` conserva el joc actual:

```json
{
  "length": 10,
  "encounter_frequency": 0.75,
  "allow_backward": true
}
```

- `length`: enter de 6 a 30, nombre de trams de la ruta principal. Cada tram
  conté diverses caselles; no és una durada exacta en torns.
- `encounter_frequency`: nombre de 0 a 1. Valors baixos allarguen els camins
  d'entrada abans de compartir-los i generen menys retrobaments, més espaiats.
  Valors alts afavoreixen confluències primerenques i retrobaments propers.
  No és una probabilitat de captura: coincidir en una casella sempre captura.
  El valor 0 minimitza les trobades; es continua compartint la ruta fins a la meta.
- `allow_backward`: booleà. Amb `false`, els moviments només segueixen les
  arestes de `source` a `target`, independentment de les coordenades del dibuix.
  Les captures continuen retornant les fitxes a la sortida.

L'esdeveniment Socket.IO `start_game` accepta `{ "definition": { ... } }` de
l'amfitrió. Sense aquest camp utilitza el JSON per defecte, carregat en arrencar
el servidor. El servidor exigeix els tres camps de regles, accepta `challenges`
i `challenge_categories` i `curse` com a camps opcionals, i rebutja altres camps desconeguts i
tipus o rangs incorrectes abans de crear el tauler. Cada partida guarda una
`GameDefinition` immutable, separada de les posicions, el torn i el dau; s'envia
com a `game_state.definition` i es conserva en recuperar la sessió. Canviar la
definició d'una altra partida no modifica les que ja han començat.

En Python: `generate_board(players, GameDefinition.from_dict(data), seed=42)`.
La configuració és només dades; el xat i la integració amb IA queden per a més
endavant.

### Caselles amb reptes

El mateix JSON pot afegir una llista opcional de textos:

```json
{
  "length": 10,
  "encounter_frequency": 0.75,
  "allow_backward": true,
  "challenges": [
    "Imita un animal i que el grup l'endevini.",
    "Explica una anècdota divertida.",
    "Beu un xupito, si et ve de gust."
  ]
}
```

Cada entrada representa una casella de repte. Repetir un text crea més caselles
amb el mateix repte. S'admeten fins a 20 textos no buits de 240 caràcters com a
màxim; no són HTML ni instruccions executables. Sense `challenges`, o amb `[]`,
el joc funciona com abans. La cursa clàssica no incorpora reptes.

El generador reparteix els textos entre caselles normals diferents, mai sortides
ni meta. Amb la mateixa definició, jugadors i llavor, la col·locació es reprodueix;
els reptes no canvien les connexions del graf. Si no hi hagués prou caselles
normals, el servidor rebutjaria l'inici sense començar la partida.

Les caselles es marquen amb **?**. El repte s'activa només en aterrar-hi, després
de resoldre les captures; passar-hi durant un moviment no l'activa. Tothom veu
el text, però només qui té el torn pot prémer **Fet** o **Passo**. Totes dues
opcions acaben el torn. **Fet** no penalitza; **Passo** només penalitza si el repte
ho configura explícitament. La casella
conserva el repte i el torna a activar en cada aterrat futur.

El pendent viu a `game_state.pending_challenge`: `null` o un objecte amb `id`,
`player_id`, `tile_id` i `text`. Mentre existeix, el servidor rebutja tirar el dau
i moure. L'esdeveniment `resolve_challenge` accepta
`{ "challenge_id": "id del pendent", "outcome": "done" }` o `"skip"`.
Cada activació té un ID nou: una confirmació antiga no pot resoldre un altre
repte. Refrescar o reconnectar conserva el pendent. Si l'amfitrió salta el torn
d'un absent o el retira, el pendent es neteja; retirar un altre jugador el conserva.
El snapshot sempre publica `definition.challenges` com una llista JSON.

Els reptes i missatges sorpresa apareixen com una **carta al centre de la pantalla**,
amb símbol i color de la categoria, il·lustració del tema i una entrada animada
com si es repartís d'una baralla. Tots els participants veuen la mateixa carta;
només qui té el torn pot prémer **Fet** o **Passo**. El contingut llarg es pot
desplaçar amb el dit; els botons i la conseqüència de passar queden visibles.
El menú continua accessible. Recuperar la connexió o refrescar conserva la carta
pendent, i sincronitzar no repeteix l'animació. Les animacions respecten la
preferència de moviment reduït. L'aparença es defineix als packs de tema; un
`art.tsx` pot dibuixar una cara pròpia amb `scene: 'challenge'`.

### Penalitzacions opcionals en passar un repte

Cada repte pot configurar una única `skip_penalty`; ometre-la o posar-hi `null`
permet passar sense penalització. Els textos simples antics continuen funcionant.
Un objecte requereix `text` i pot tenir `category` i `skip_penalty`:

```json
"challenges": [
  "Pots passar aquest repte sense penalització.",
  { "text": "Imita un animal.", "skip_penalty": { "type": "skip_turn" } },
  { "text": "Inventa una història.", "category": "lila",
    "skip_penalty": { "type": "move_back", "steps": 6 } }
]
```

`skip_turn` fa perdre exactament el pròxim torn d'aquest jugador, automàticament
i sense tirar el dau. `move_back` requereix un enter positiu de caselles i segueix el
camí més curt cap a la pròpia sortida, amb un desempat estable segons les arestes
del tauler. El retrocés s'atura a la sortida: des de tres caselles de distància,
retrocedir-ne sis acaba a la sortida. També s'aplica amb `allow_backward: false`.
Aquest moviment forçat no captura ni activa reptes o malediccions del destí;
la maledicció activa es conserva. Completar amb **Fet** mai aplica la penalització.

La carta avisa de la conseqüència abans de **Passo**, i els participants mostren
qui ha de perdre el pròxim torn. `pending_challenge.skip_penalty` identifica la
penalització del repte actiu; `game_state.skipped_turns` conserva els torns pendents
de perdre quan es refresca o reconnecta. Les caselles públiques no revelen quina
penalització tenen assignada abans d'aterrar-hi. Retirar un jugador neteja el seu
torn pendent. Saltar administrativament el torn d'un absent no compta com **Passo**.
Els exemples **Festa** i **Expedició** combinen reptes amb les dues penalitzacions
i reptes sense penalització.

### Categories lliures i missatges sorpresa

`backend/example_game.json` mostra el joc Festa amb cinc categories: estrella verda,
cercle taronja, rombe lila, quadrat marró i triangle blau. Selecciona **Festa** al
vestíbul per provar-lo; **Expedició** ofereix una altra combinació de textos i regles.

Les categories són dades de presentació amb un nom i instruccions en llenguatge
natural. Es poden inventar categories sense afegir regles al motor:

```json
{
  "length": 10,
  "encounter_frequency": 0.75,
  "allow_backward": true,
  "challenge_categories": [
    {
      "id": "lila",
      "name": "Tu tries",
      "description": "La persona que ha caigut a la casella decideix qui ho fa.",
      "color": "#8553b8",
      "shape": "diamond"
    }
  ],
  "challenges": [
    { "category": "lila", "text": "Tria algú perquè imiti un personatge famós." },
    "Aquest missatge no té categoria."
  ]
}
```

Cada categoria requereix `id`, `name`, `color` i `shape`; `description` és opcional.
Els IDs són referències lliures i úniques, no tipus de destinatari. S'admeten fins
a 20 categories: ID de fins a 40 caràcters, nom de 60 i descripció de 240. El color
és hexadecimal `#RRGGBB`; les formes disponibles són `square`, `circle`, `star`,
`diamond` i `triangle`. Els reptes mantenen el límit de 20 entrades i 240 caràcters
per text. Una referència a una categoria inexistent o camps desconeguts fan
rebutjar la definició abans d'iniciar la partida.

El motor no interpreta «la persona de la dreta», «tot el grup», «tria algú» ni
cap altra instrucció. Mostra el nom, les instruccions i el missatge; el grup ho
interpreta. No canvia destinataris, puntuació, posicions ni regles. Qui té el torn
tanca el missatge amb **Fet** o **Passo**. Només una `skip_penalty` explícita al
repte aplica una penalització en passar; la categoria no hi afegeix cap efecte.

Al tauler es veuen color i forma, i el botó **Llegenda** obre la llegenda amb
els noms i les instruccions. El text concret d'una casella es revela només en
aterrar-hi, a la carta compartida. No apareix als títols ni a les etiquetes accessibles
de les caselles: el tauler públic envia `challenge: true` i `challenge_category`,
mentre que l'assignació del text es conserva al servidor. `pending_challenge`
afegeix `category` quan el missatge pertany a una categoria. Les llistes antigues
de textos continuen funcionant i es poden barrejar amb missatges categoritzats.

### Maledicció que es passa capturant

Una mecànica explícita i opcional, separada de les categories de missatges:

```json
"curse": {
  "text": "Parla cantant fins que passis la maledicció capturant un rival.",
  "tiles": 3
}
```

Afegeix aquest camp al JSON del joc, al mateix nivell que `challenges`.
`backend/example_game.json` ja inclou la maledicció i les cinc categories.
La cursa clàssica la té desactivada: ometre `curse` o posar-hi `null` manté la
cursa sense maledicció. El text és lliure, no buit i de fins a 240 caràcters;
`tiles` és opcional, val 3 per defecte i admet enters d'1 a 10.

El generador col·loca les caselles **☠** en caselles normals diferents dels
missatges, les sortides i la meta, de manera reproduïble amb la llavor.
Passar-hi no activa res. La primera persona que hi aterra, quan ningú no té
la maledicció, la rep. Només hi ha una maledicció activa: aterrar en altres
caselles **☠** mentre algú la té no la substitueix.

Qui porta la maledicció la passa al rival que captura. Si, en canvi, el capturen,
torna a la sortida i la conserva. Les captures es resolen abans d'activar una
casella, de manera que rebre la maledicció i capturar en el mateix moviment no
la traspassa immediatament. Si es capturen diversos rivals apilats, la rep el
primer segons l'ordre de jugadors de la partida.

`game_state.active_curse` és `null` o `{ "player_id": "…", "text": "…" }`.
Tothom veu qui la porta i el text en un avís persistent, una marca a la fitxa
i la llista de participants. Refrescar, reconnectar o saltar el torn d'un absent
la conserva. Sortir explícitament o retirar qui la porta l'allibera; aleshores
es pot tornar a activar en una casella **☠**.

La instrucció física la interpreta el grup: el motor no l'executa ni la comprova.
La maledicció no modifica el dau, els moviments, les captures ni l'arribada
exacta; es pot guanyar portant-la. Tampoc crea un torn o una confirmació extra.
Una categoria anomenada «Malediccions» continua sent només una categoria de
missatges; aquest efecte s'activa únicament amb el camp explícit `curse`.

## Proves

- Des de `backend/`: `uv run python -m unittest discover -s tests -v`.
- Des de `frontend/`: `npm run build` i `npm run lint`.
- `npm run playtest`: obre dos jugadors aïllats, un en vista mòbil.
- `npm run playtest -- --check --players=6`: comprova el vestíbul, les invitacions,
  els temes, la gestió d'absents, la recuperació, la transferència entre finestres
  i una partida completa. Admet també deu jugadors.

El playtest necessita Chrome, Chromium o Brave instal·lat (`BROWSER_PATH` permet
indicar-ne el camí). Arrenca els servidors que falten i atura només els que ha
arrencat. Tanca el navegador o prem Ctrl+C per acabar la prova manual.

## Invitacions per Wi-Fi

Substitueix `192.168.1.42` per la IP local de l'ordinador. Des de `backend/`:

```bash
uv run uvicorn main:app --host 0.0.0.0 --port 8000
```

Des de `frontend/`:

```bash
npm run dev -- --host 0.0.0.0 --port 5173 --strictPort
```

Obre `http://192.168.1.42:5173` abans de compartir el QR perquè inclogui l'adreça
accessible des del mòbil. Permet els ports 5173 i 8000 al tallafoc i usa la mateixa
Wi-Fi, sense aïllament entre dispositius. El backend admet per defecte els orígens
locals de l'ordinador al port 5173; `CORS_ORIGINS` permet substituir aquesta llista.
Deixa `VITE_BACKEND_URL` buit perquè el mòbil connecti a l'ordinador, no al seu
propi localhost. En HTTP, si el navegador impedeix copiar, el camp
seleccionable permet copiar manualment. Reobre la partida amb la mateixa adreça:
les claus desades pertanyen al navegador i a l'origen de la web.
