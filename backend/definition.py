"""Declarative game definition: the only artifact an AI writes to create rules.

The engine interprets these validated data; no generated code is executed.
Composition is the extension mechanism: the same effects serve tiles, zones,
cards and powers, so a new effect type is immediately available everywhere.
"""
import json
from pathlib import Path
from typing import Annotated, Literal, Union

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, ValidationError, model_validator

Id = Annotated[str, StringConstraints(pattern=r'^[\w-]{1,40}$')]
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=60)]
Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=240)]
LongText = Annotated[str, StringConstraints(strip_whitespace=True, max_length=600)]
Color = Annotated[str, StringConstraints(pattern=r'^#[0-9a-fA-F]{6}$')]
Symbol = Annotated[str, StringConstraints(min_length=1, max_length=4)]
Shape = Literal['square', 'circle', 'star', 'diamond', 'triangle', 'hexagon']
Face = Annotated[int, Field(ge=0, le=20)]


class Model(BaseModel):
    model_config = ConfigDict(extra='forbid', frozen=True)


# --- Effects -----------------------------------------------------------------
# Each effect applies to one player and, for piece effects, one of their pieces.

class Move(Model):
    """Forced move: positive steps toward the finish, negative toward the own start."""
    type: Literal['move']
    steps: Annotated[int, Field(ge=-30, le=30)]


class Teleport(Model):
    """Jump to the next (or previous) tile marked with a tile rule, zone or kind id."""
    type: Literal['teleport']
    to: Id
    which: Literal['next', 'previous'] = 'next'


class ToStart(Model):
    type: Literal['to_start']


class ExtraTurn(Model):
    type: Literal['extra_turn']


class SkipTurn(Model):
    type: Literal['skip_turn']
    turns: Annotated[int, Field(ge=1, le=3)] = 1


class Score(Model):
    type: Literal['score']
    points: Annotated[int, Field(ge=-20, le=20)]


class GiveStatus(Model):
    type: Literal['give_status']
    status: Id


class ClearStatus(Model):
    type: Literal['clear_status']
    status: Id


class DrawCard(Model):
    type: Literal['card']
    deck: Id


class Reroll(Model):
    """Only for powers used after rolling."""
    type: Literal['reroll']


class Bonus(Model):
    """Only for powers used after rolling: change the rolled total."""
    type: Literal['bonus']
    steps: Annotated[int, Field(ge=-3, le=6)]


Effect = Annotated[Union[Move, Teleport, ToStart, ExtraTurn, SkipTurn, Score, GiveStatus,
                         ClearStatus, DrawCard, Reroll, Bonus], Field(discriminator='type')]
PIECE_EFFECTS = ('move', 'teleport', 'to_start')
DICE_EFFECTS = ('reroll', 'bonus')
Effects = Annotated[tuple[Effect, ...], Field(max_length=6)]


# --- Boards --------------------------------------------------------------------

class BranchingBoard(Model):
    """Irregular race from one start per player to a shared finish, with local detours."""
    type: Literal['branching']
    length: Annotated[int, Field(ge=4, le=30)] = 10
    encounter_frequency: Annotated[float, Field(ge=0, le=1)] = 0.75


class RingBoard(Model):
    """Circular track: each player enters from a nest; optional home lanes to a central finish."""
    type: Literal['ring']
    segment: Annotated[int, Field(ge=3, le=15)] = 6
    home_length: Annotated[int, Field(ge=0, le=8)] = 0


class PathBoard(Model):
    """One shared winding path from a common start to the finish."""
    type: Literal['path']
    length: Annotated[int, Field(ge=10, le=90)] = 40
    width: Annotated[int, Field(ge=3, le=10)] = 6


class GraphNode(Model):
    id: Id
    kind: Literal['start', 'normal', 'finish'] = 'normal'
    x: Annotated[float, Field(ge=-100, le=100)] | None = None
    y: Annotated[float, Field(ge=-100, le=100)] | None = None


class GraphEdge(Model):
    source: Id
    target: Id
    both: bool = False


class GraphBoard(Model):
    """A designed map. Starts are slots: one per player, or one shared start."""
    type: Literal['graph']
    nodes: Annotated[tuple[GraphNode, ...], Field(min_length=3, max_length=250)]
    edges: Annotated[tuple[GraphEdge, ...], Field(min_length=2, max_length=600)]
    starts: Annotated[tuple[Id, ...], Field(min_length=1, max_length=10)]

    @model_validator(mode='after')
    def check_graph(self):
        ids = [node.id for node in self.nodes]
        if len(set(ids)) != len(ids):
            raise ValueError('Graph node ids must be unique.')
        known = set(ids)
        for edge in self.edges:
            if edge.source not in known or edge.target not in known or edge.source == edge.target:
                raise ValueError(f'Edge {edge.source}->{edge.target} must join two different existing nodes.')
        for start in self.starts:
            if start not in known:
                raise ValueError(f'Unknown start node: {start}.')
        placed = [node.x is not None and node.y is not None for node in self.nodes]
        if any(placed) and not all(placed):
            raise ValueError('Give x and y to every node, or to none for an automatic layout.')
        return self


Board = Annotated[Union[BranchingBoard, RingBoard, PathBoard, GraphBoard], Field(discriminator='type')]


class Placement(Model):
    """Which normal tiles receive a zone or tile rule. Filters combine; then every/count select."""
    tiles: tuple[Id, ...] = ()
    progress: tuple[Annotated[float, Field(ge=0, le=1)], Annotated[float, Field(ge=0, le=1)]] | None = None
    every: Annotated[int, Field(ge=2, le=30)] | None = None
    count: Annotated[int, Field(ge=1, le=60)] | None = None


# --- Rules -----------------------------------------------------------------------

class PieceKind(Model):
    id: Id
    name: Name
    count: Annotated[int, Field(ge=1, le=12)] = 1
    symbol: Symbol | None = None
    step_bonus: Annotated[int, Field(ge=-2, le=3)] = 0
    can_capture: bool = True
    capturable: bool = True


class Dice(Model):
    count: Annotated[int, Field(ge=1, le=3)] = 1
    faces: Annotated[tuple[Face, ...], Field(min_length=2, max_length=12)] = (1, 2, 3, 4, 5, 6)


class Movement(Model):
    direction: Literal['forward', 'any'] = 'forward'
    finish: Literal['exact', 'stop'] = 'exact'
    leave_start_on: tuple[Face, ...] = ()


class Capture(Model):
    mode: Literal['send_to_start', 'eliminate', 'swap', 'none'] = 'send_to_start'


class Turn(Model):
    extra_turn_on: tuple[Face, ...] = ()
    max_rounds: Annotated[int, Field(ge=5, le=300)] | None = None


class Card(Model):
    text: Text
    on_skip: Effects = ()


class Deck(Model):
    id: Id
    name: Name
    description: LongText = ''
    color: Color = '#8553b8'
    shape: Shape = 'square'
    cards: Annotated[tuple[Card, ...], Field(min_length=1, max_length=60)]


class Status(Model):
    id: Id
    name: Name
    text: LongText = ''
    symbol: Symbol = '✦'
    unique: bool = False
    transfer_on_capture: bool = False
    immune: bool = False
    expires: Literal['never', 'next_turn'] = 'never'


class TileRule(Model):
    id: Id
    name: Name
    description: LongText = ''
    symbol: Symbol | None = None
    color: Color = '#d84c4d'
    shape: Shape = 'circle'
    place: Placement
    trigger: Literal['land', 'pass'] = 'land'
    effects: Annotated[tuple[Effect, ...], Field(min_length=1, max_length=6)]


class Zone(Model):
    id: Id
    name: Name
    description: LongText = ''
    color: Color
    place: Placement
    safe: bool = False
    on_land: Effects = ()


class Power(Model):
    id: Id
    name: Name
    description: LongText = ''
    symbol: Symbol = '✦'
    uses: Annotated[int, Field(ge=1, le=9)] | None = 1
    when: Literal['before_roll', 'after_roll'] = 'before_roll'
    target: Literal['none', 'own_piece', 'rival_piece'] = 'none'
    effects: Annotated[tuple[Effect, ...], Field(min_length=1, max_length=4)]


class Reach(Model):
    type: Literal['reach']
    pieces: Annotated[int, Field(ge=1, le=36)] | None = None  # None means all pieces.


class Captures(Model):
    type: Literal['captures']
    count: Annotated[int, Field(ge=1, le=50)]


class LastStanding(Model):
    type: Literal['last_standing']


class Points(Model):
    type: Literal['score']
    points: Annotated[int, Field(ge=1, le=200)]


Win = Annotated[Union[Reach, Captures, LastStanding, Points], Field(discriminator='type')]


class PlayerRange(Model):
    min: Annotated[int, Field(ge=2, le=10)] = 2
    max: Annotated[int, Field(ge=2, le=10)] = 10


class GameDefinition(Model):
    """A complete, self-contained game: one immutable version of rules and their presentation hints."""
    format: Literal['pixies/1'] = 'pixies/1'
    name: Name
    tagline: Annotated[str, StringConstraints(strip_whitespace=True, max_length=120)] = ''
    intro: LongText = ''
    theme: Id | None = None
    players: PlayerRange = PlayerRange()
    board: Board
    pieces: Annotated[tuple[PieceKind, ...], Field(min_length=1, max_length=4)] = (PieceKind(id='piece', name='Fitxa'),)
    dice: Dice = Dice()
    movement: Movement = Movement()
    capture: Capture = Capture()
    turn: Turn = Turn()
    zones: Annotated[tuple[Zone, ...], Field(max_length=12)] = ()
    tile_rules: Annotated[tuple[TileRule, ...], Field(max_length=16)] = ()
    decks: Annotated[tuple[Deck, ...], Field(max_length=12)] = ()
    statuses: Annotated[tuple[Status, ...], Field(max_length=12)] = ()
    powers: Annotated[tuple[Power, ...], Field(max_length=12)] = ()
    power_mode: Literal['all', 'deal'] = 'all'
    win: Annotated[tuple[Win, ...], Field(min_length=1, max_length=4)] = (Reach(type='reach'),)

    @model_validator(mode='after')
    def check_references(self):
        if self.players.min > self.players.max:
            raise ValueError('players.min cannot exceed players.max.')
        groups = {'piece kind': self.pieces, 'zone': self.zones, 'tile rule': self.tile_rules,
                  'deck': self.decks, 'status': self.statuses, 'power': self.powers}
        for label, items in groups.items():
            ids = [item.id for item in items]
            if len(set(ids)) != len(ids):
                raise ValueError(f'Each {label} id must be unique.')
        markers = {item.id for item in (*self.zones, *self.tile_rules)} | {'start', 'finish'}
        decks = {deck.id for deck in self.decks}
        statuses = {status.id for status in self.statuses}
        total_pieces = sum(kind.count for kind in self.pieces)
        if total_pieces > 12:
            raise ValueError('A player can have at most 12 pieces in total.')

        def check(effects, where, *, allow_card=True, allow_dice=False, piece_ok=True):
            for effect in effects:
                if effect.type == 'card' and (not allow_card or effect.deck not in decks):
                    raise ValueError(f'{where}: card effects need an existing deck and cannot be nested.')
                if effect.type in ('give_status', 'clear_status') and effect.status not in statuses:
                    raise ValueError(f'{where}: unknown status {effect.status}.')
                if effect.type == 'teleport' and effect.to not in markers:
                    raise ValueError(f'{where}: teleport needs a zone, tile rule, start or finish id.')
                if effect.type in DICE_EFFECTS and not allow_dice:
                    raise ValueError(f'{where}: reroll and bonus are only valid in powers used after rolling.')
                if effect.type in PIECE_EFFECTS and not piece_ok:
                    raise ValueError(f'{where}: piece effects need a target piece.')

        for rule in self.tile_rules:
            check(rule.effects, f'Tile rule {rule.id}')
        for zone in self.zones:
            check(zone.on_land, f'Zone {zone.id}')
        for deck in self.decks:
            for card in deck.cards:
                check(card.on_skip, f'Deck {deck.id}', allow_card=False)
        for power in self.powers:
            dice = any(effect.type in DICE_EFFECTS for effect in power.effects)
            if dice and (power.when != 'after_roll' or power.target != 'none'):
                raise ValueError(f'Power {power.id}: reroll and bonus need when=after_roll and target=none.')
            check(power.effects, f'Power {power.id}', allow_card=False, allow_dice=True,
                  piece_ok=power.target != 'none' or total_pieces == 1)
        has_finish = (self.board.type in ('branching', 'path')
                      or (self.board.type == 'ring' and self.board.home_length > 0)
                      or (self.board.type == 'graph' and any(node.kind == 'finish' for node in self.board.nodes)))
        for condition in self.win:
            if condition.type == 'reach':
                if not has_finish:
                    raise ValueError('A reach victory needs a board with a finish.')
                if condition.pieces is not None and condition.pieces > total_pieces:
                    raise ValueError('A reach victory cannot require more pieces than a player has.')
            if condition.type == 'last_standing' and self.capture.mode != 'eliminate':
                raise ValueError('last_standing needs capture mode eliminate.')
            if condition.type == 'captures' and self.capture.mode == 'none':
                raise ValueError('A captures victory needs a capture mode.')
        if self.board.type == 'graph':
            if len(self.board.starts) > 1 and len(self.board.starts) < self.players.max:
                raise ValueError('A graph with one start per player needs at least players.max starts.')
        return self

    def to_dict(self):
        return self.model_dump(mode='json')

    @classmethod
    def from_dict(cls, value):
        """Validate untrusted data; raise ValueError with readable, located messages."""
        if isinstance(value, cls):
            return value
        try:
            return cls.model_validate(value)
        except ValidationError as error:
            raise ValueError(readable(error)) from None


def readable(error: ValidationError, limit=6):
    lines = []
    for item in error.errors()[:limit]:
        location = '.'.join(str(part) for part in item['loc'])
        lines.append(f'{location}: {item["msg"]}' if location else item['msg'])
    if error.error_count() > limit:
        lines.append(f'… and {error.error_count() - limit} more problems.')
    return '\n'.join(lines)


def schema():
    """JSON Schema given to the AI generator and to editors."""
    return GameDefinition.model_json_schema()


GAMES_DIR = Path(__file__).with_name('games')
DEFAULT_DEFINITION = GameDefinition.from_dict(json.loads((GAMES_DIR / 'classica.json').read_text()))
