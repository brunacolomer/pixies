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

Obre **http://localhost:5173**. `VITE_BACKEND_URL` configura el backend (per defecte,
`http://localhost:8000`); reinicia Vite si el canvies. `GET /` al backend comprova
que respon i Socket.IO utilitza `/socket.io`.

## Partides

Crea una sala amb un nom i comparteix el codi, l'enllaç `/?room=ABCDEF` o el QR
local. Una invitació prepara el mateix formulari d'entrada. Cada context de
navegador identifica un jugador: per provar-ne diversos, usa perfils separats o
el playtest. L'amfitrió inicia la partida; aleshores ja no entren participants nous.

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

El selector d'aparença del vestíbul canvia els colors de la interfície i el
tauler en aquest dispositiu, sense modificar les regles ni la resta de jugadors.
Els cinc temes comparteixen les variables CSS i són a `frontend/src/themes/`.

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
el servidor. El servidor exigeix els tres camps, rebutja camps desconeguts i
tipus o rangs incorrectes abans de crear el tauler. Cada partida guarda una
`GameDefinition` immutable, separada de les posicions, el torn i el dau; s'envia
com a `game_state.definition` i es conserva en recuperar la sessió. Canviar la
definició d'una altra partida no modifica les que ja han començat.

En Python: `generate_board(players, GameDefinition.from_dict(data), seed=42)`.
La configuració és només dades; el xat i la integració amb IA queden per a més
endavant.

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
CORS_ORIGINS="http://192.168.1.42:5173,http://localhost:5173,http://127.0.0.1:5173" uv run uvicorn main:app --host 0.0.0.0 --port 8000
```

Des de `frontend/`:

```bash
VITE_BACKEND_URL=http://192.168.1.42:8000 npm run dev -- --host 0.0.0.0 --port 5173 --strictPort
```

Obre `http://192.168.1.42:5173` abans de compartir el QR perquè inclogui l'adreça
accessible des del mòbil. Permet els ports 5173 i 8000 al tallafoc i usa la mateixa
Wi-Fi, sense aïllament entre dispositius. CORS ha de contenir l'origen exacte del
frontend, amb esquema i port. En HTTP, si el navegador impedeix copiar, el camp
seleccionable permet copiar manualment. Reobre la partida amb la mateixa adreça:
les claus desades pertanyen al navegador i a l'origen de la web.
