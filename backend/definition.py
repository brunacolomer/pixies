import json
import re
from dataclasses import asdict, dataclass
from pathlib import Path


def validate_text(value, label, limit):
    if not isinstance(value, str) or not value.strip() or len(value) > limit:
        raise ValueError(f'{label} must be a non-empty text of at most {limit} characters.')


@dataclass(frozen=True)
class ChallengeCategory:
    id: str
    name: str
    color: str
    shape: str
    description: str = ''

    def __post_init__(self):
        validate_text(self.id, 'Category id', 40)
        validate_text(self.name, 'Category name', 60)
        if not isinstance(self.color, str) or not re.fullmatch(r'#[0-9a-fA-F]{6}', self.color):
            raise ValueError('Category color must be a six-digit hex color, such as #2f8a4b.')
        if self.shape not in ('square', 'circle', 'star', 'diamond', 'triangle'):
            raise ValueError('Category shape must be square, circle, star, diamond or triangle.')
        if not isinstance(self.description, str) or len(self.description) > 240:
            raise ValueError('Category description must be a text of at most 240 characters.')

    @classmethod
    def from_dict(cls, value):
        required = {'id', 'name', 'color', 'shape'}
        if (not isinstance(value, dict) or not required <= set(value)
                or set(value) - required - {'description'}):
            raise ValueError('A category requires id, name, color and shape; description is optional.')
        return cls(**value)


@dataclass(frozen=True)
class SkipPenalty:
    type: str
    steps: int | None = None

    def __post_init__(self):
        if self.type == 'skip_turn' and self.steps is None:
            return
        if self.type == 'move_back' and type(self.steps) is int and self.steps > 0:
            return
        raise ValueError('skip_penalty must skip_turn or move_back with a positive integer number of steps.')

    def to_dict(self):
        return {'type': self.type, **({'steps': self.steps} if self.steps is not None else {})}

    @classmethod
    def from_dict(cls, value):
        if (not isinstance(value, dict) or set(value) != (
                {'type', 'steps'} if value.get('type') == 'move_back' else {'type'})):
            raise ValueError('skip_penalty requires type; only move_back requires steps.')
        return cls(**value)


@dataclass(frozen=True)
class Challenge:
    text: str
    category: str | None = None
    skip_penalty: SkipPenalty | None = None

    def __post_init__(self):
        validate_text(self.text, 'Challenge', 240)
        if self.category is not None:
            validate_text(self.category, 'Challenge category', 40)
        if self.skip_penalty is not None and not isinstance(self.skip_penalty, SkipPenalty):
            raise ValueError('skip_penalty must be a penalty definition or null.')

    def to_dict(self):
        result = {'text': self.text}
        if self.category is not None:
            result['category'] = self.category
        if self.skip_penalty is not None:
            result['skip_penalty'] = self.skip_penalty.to_dict()
        return result


@dataclass(frozen=True)
class CurseDefinition:
    text: str
    tiles: int = 3

    def __post_init__(self):
        validate_text(self.text, 'Curse', 240)
        if type(self.tiles) is not int or not 1 <= self.tiles <= 10:
            raise ValueError('Curse tiles must be an integer between 1 and 10.')

    @classmethod
    def from_dict(cls, value):
        if (not isinstance(value, dict) or 'text' not in value
                or set(value) - {'text', 'tiles'}):
            raise ValueError('A curse requires text; only tiles is optional.')
        return cls(**value)


@dataclass(frozen=True)
class GameDefinition:
    length: int
    encounter_frequency: float
    allow_backward: bool
    challenges: tuple[str | Challenge, ...] = ()
    challenge_categories: tuple[ChallengeCategory, ...] = ()
    curse: CurseDefinition | None = None

    def __post_init__(self):
        if type(self.length) is not int or not 6 <= self.length <= 30:
            raise ValueError('length must be an integer between 6 and 30.')
        if (type(self.encounter_frequency) not in (int, float)
                or not 0 <= self.encounter_frequency <= 1):
            raise ValueError('encounter_frequency must be a number between 0 and 1.')
        if type(self.allow_backward) is not bool:
            raise ValueError('allow_backward must be a boolean.')
        if self.curse is not None and not isinstance(self.curse, CurseDefinition):
            raise ValueError('curse must be a curse definition or null.')
        if type(self.challenges) is not tuple or len(self.challenges) > 20:
            raise ValueError('challenges must contain at most 20 texts.')
        if (type(self.challenge_categories) is not tuple or len(self.challenge_categories) > 20
                or any(not isinstance(category, ChallengeCategory) for category in self.challenge_categories)):
            raise ValueError('challenge_categories must contain at most 20 categories.')
        category_ids = {category.id for category in self.challenge_categories}
        if len(category_ids) != len(self.challenge_categories):
            raise ValueError('Category ids must be unique.')
        for challenge in self.challenges:
            if isinstance(challenge, str):
                validate_text(challenge, 'Challenge', 240)
            elif isinstance(challenge, Challenge):
                if challenge.category is not None and challenge.category not in category_ids:
                    raise ValueError(f'Unknown challenge category: {challenge.category}.')
            else:
                raise ValueError('Each challenge must be a text or an object with text, optional category and skip_penalty.')

    def to_dict(self):
        result = asdict(self)
        result['challenges'] = [challenge.to_dict() if isinstance(challenge, Challenge) else challenge
                                for challenge in self.challenges]
        result['challenge_categories'] = list(result['challenge_categories'])
        return result

    @classmethod
    def from_dict(cls, value):
        required = {'length', 'encounter_frequency', 'allow_backward'}
        if (not isinstance(value, dict) or not required <= set(value)
                or set(value) - required - {'challenges', 'challenge_categories', 'curse'}):
            raise ValueError('Definition requires length, encounter_frequency and allow_backward; '
                             'challenges, challenge_categories and curse are optional.')
        challenges = value.get('challenges', [])
        if type(challenges) is not list:
            raise ValueError('challenges must be an array.')
        categories = value.get('challenge_categories', [])
        if type(categories) is not list:
            raise ValueError('challenge_categories must be an array.')
        parsed = []
        for challenge in challenges:
            if isinstance(challenge, dict):
                if 'text' not in challenge or set(challenge) - {'text', 'category', 'skip_penalty'}:
                    raise ValueError('A challenge requires text; category and skip_penalty are optional.')
                penalty = challenge.get('skip_penalty')
                challenge = Challenge(challenge['text'], challenge.get('category'),
                                      SkipPenalty.from_dict(penalty) if penalty is not None else None)
            parsed.append(challenge)
        curse = value.get('curse')
        return cls(**{key: value[key] for key in required}, challenges=tuple(parsed),
                   challenge_categories=tuple(ChallengeCategory.from_dict(category) for category in categories),
                   curse=CurseDefinition.from_dict(curse) if curse is not None else None)


DEFAULT_DEFINITION = GameDefinition.from_dict(
    json.loads(Path(__file__).with_name('default_game.json').read_text())
)
