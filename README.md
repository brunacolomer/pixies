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
graf; els paràmetres de geometria són a `backend/board.py`.

## Proves

- Des de `backend/`: `uv run python -m unittest discover -s tests -v`.
- Des de `frontend/`: `npm run build` i `npm run lint`.
- `npm run playtest`: obre dos jugadors aïllats, un en vista mòbil.
- `npm run playtest -- --check --players=6`: comprova recuperació, transferència
  entre finestres i una partida completa. Admet també deu jugadors.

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
