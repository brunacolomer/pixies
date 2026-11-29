import json
from dataclasses import dataclass, fields
from pathlib import Path


@dataclass(frozen=True)
class GameDefinition:
    length: int
    encounter_frequency: float
    allow_backward: bool

    def __post_init__(self):
        if type(self.length) is not int or not 6 <= self.length <= 30:
            raise ValueError('length must be an integer between 6 and 30.')
        if (type(self.encounter_frequency) not in (int, float)
                or not 0 <= self.encounter_frequency <= 1):
            raise ValueError('encounter_frequency must be a number between 0 and 1.')
        if type(self.allow_backward) is not bool:
            raise ValueError('allow_backward must be a boolean.')

    @classmethod
    def from_dict(cls, value):
        expected = {field.name for field in fields(cls)}
        if not isinstance(value, dict) or set(value) != expected:
            raise ValueError(f'Definition must contain exactly: {", ".join(sorted(expected))}.')
        return cls(**value)


DEFAULT_DEFINITION = GameDefinition.from_dict(
    json.loads(Path(__file__).with_name('default_game.json').read_text())
)
