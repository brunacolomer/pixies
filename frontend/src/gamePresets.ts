import classic from '../../backend/default_game.json'
import party from '../../backend/example_game.json'
import expedition from '../../backend/example_expedition.json'

export const gamePresets = {
  party: {
    name: 'Festa',
    description: 'Cursa curta amb moltes trobades, moviment en tots dos sentits, 16 reptes, cinc categories, penalitzacions opcionals en passar i una maledicció que es passa capturant.',
    definition: party,
  },
  expedition: {
    name: 'Expedició',
    description: 'Ruta més llarga, trobades espaiades i moviment només cap endavant. Inclou 12 reptes, tres categories, penalitzacions opcionals en passar i una maledicció que es passa capturant.',
    definition: expedition,
  },
  classic: {
    name: 'Cursa clàssica',
    description: 'La cursa bàsica amb dau, rutes alternatives i captures, sense reptes ni maledicció.',
    definition: classic,
  },
}

export type GamePresetName = keyof typeof gamePresets
