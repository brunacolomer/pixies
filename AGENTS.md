# Pixies

Jocs de tauler multijugador sobre grafs, inspirats en l'oca i el parxís.
L'objectiu és crear i modificar jocs amb llenguatge natural sobre un mateix motor.
La base de treball és aquest repositori petit; Ludo és només una referència.

## Manera de treballar

- Treballa en iteracions petites: un objectiu concret i un resultat que es pugui provar.
- Abans d'afegir codi, busca si pots eliminar, simplificar o reutilitzar el que ja existeix.
- Resol la necessitat actual amb solucions directes i llegibles. Les abstraccions,
  dependències i infraestructura han de justificar-se per un problema present.
- Conserva el que funciona; evita reescriptures generals i canvis aliens a la iteració.
- Retira el codi que el teu canvi deixa obsolet. Respecta els canvis locals previs de l'usuari.
- Comprova les regles afectades i prova la interacció quan correspongui. Els tests han
  de detectar errors reals, sense perseguir cobertura total ni provar detalls trivials.
- Explica breument què has canviat, com ho has comprovat i què queda pendent.

## Criteris del projecte

- Mantén un únic motor per a totes les temàtiques i separa les regles del dibuix.
  El servidor valida les accions i és l'autoritat de les partides.
- Separa la definició d'un joc de l'estat d'una partida quan incorporis la creació de jocs.
- La IA és central al producte: ha de configurar el motor amb dades validades i
  presentació CSS, sense executar JavaScript o Python generat per definir les regles.
- Prioritza el mòbil vertical i identificar jugadors sense dependre només del color.
- Dissenya per a dos o més jugadors, inclosos grups de deu; evita assumir quatre places fixes.

## Orientació i comprovacions

`backend/` conté Python, FastAPI i Socket.IO: `board.py` genera el graf,
`game.py` resol les regles, i `rooms.py` i `events.py` gestionen el multijugador.
`frontend/` conté React, TypeScript, Vite i el tauler SVG.

- Backend, des de `backend/`: `uv run uvicorn main:app --reload` (port 8000).
- Frontend, des de `frontend/`: `npm run dev` (port 5173).
- Tests del backend: `uv run python -m unittest discover -s tests -v`.
- Comprovació del frontend: `npm run build`; `npm run lint` quan afecti el codi de la interfície.

Executa les comprovacions proporcionades al canvi. Abans d'ampliar el joc,
prova la partida existent i identifica la limitació concreta que vols resoldre.
