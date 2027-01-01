"""How a metre moves, drawn from a verse written in it.

Every syllable is half a wave: a गुरु exactly twice as wide and twice as high as a लघु, as it is twice as long to say.
The gap is the breath (यति). In sung lines, where only the syllables are counted, all waves are alike. The verses come
from assets/chhanda/beats.json, which chhanda_writer/pipeline/beats.mjs works out with the engine of the writer.
"""

import json
import re
from pathlib import Path

from .text import esc

# Width of a syllable and the pull of its curve, in tenths of a मात्रा: counted (sung), लघु, गुरु.
SIZE = {0: (15, 6, 12, 9), 1: (10, 4, 8, 6), 2: (20, 8, 16, 12)}
NIB = 2.2       # the slant of a reed pen: the line and the same line a step aside, filled between
BREATH = 9
TOP, HEIGHT = 14, 31
LONGEST = 18    # मात्रा in one piece of a line; a longer one may break on a phone, between words
ROW = 17        # मात्रा that fill the width of a phone: small enough for two short pieces beside each other


def load_beats(root):
    return json.loads((Path(root) / "assets/chhanda/beats.json").read_text(encoding="utf-8"))["beats"]


def parse(line):
    """The parts of a line between breaths, each a list of words, each a list of [syllable, weight, what follows it]."""
    parts = [[]]
    for token in line.split():
        if token == "|":
            parts.append([])
            continue
        pieces = re.split("([012])", token)
        word = [[pieces[i], int(pieces[i + 1]), ""] for i in range(0, len(pieces) - 1, 2)]
        if word:
            word[-1][2] = pieces[-1]
            parts[-1].append(word)
        else:    # a mark that stands alone belongs to the word before it
            parts[-1][-1][-1][2] += " " + token
    return parts


def plain(line):
    return re.sub(r"[012]| \|", "", line)


def verse_line(guide):
    """The first line of a guide's example; the mark at its end stays with the last word."""
    return re.sub(r" (?=[।॥!?])", "&nbsp;", esc(guide["example"]["lines"][0].strip()))


def _weights(words):
    return [weight for word in words for _, weight, _ in word]


def matras(line):
    return sum(SIZE[int(weight)][0] for weight in re.findall("[012]", line)) / 10


def _curve(weights, up=True):
    """The outline of the pen over these syllables, and whether the next one rises."""
    there, back = "", ""
    for weight in weights:
        width, near, far, pull = SIZE[weight][0], SIZE[weight][1], SIZE[weight][3], SIZE[weight][2]
        high = -pull if up else pull
        there += _join("c", near, high, far, high, width, 0)
        back = _join("c", -near, high, -far, high, -width, 0) + back
        up = not up
    return there + _join("l", NIB, NIB) + back + "z", up


def _join(command, *numbers):
    text = ""
    for number in map(lambda n: f"{n:g}", numbers):
        text += number if not text or number[0] == "-" else " " + number
    return command + text


def _svg(path, width):
    return f'<svg class="chal" viewBox="0 {-TOP} {width:g} {HEIGHT}" aria-hidden="true"><path d="{path}"/></svg>'


def wave(line):
    """The whole line as one drawing, small enough for a list."""
    path, x = "M0 0", 0
    for part in parse(line):
        weights = _weights(part)
        width = sum(SIZE[weight][0] for weight in weights)
        if x:
            path += _join("m", last + BREATH, 0)
            x += BREATH
        path += _curve(weights)[0]
        x, last = x + width, width
    return _svg(path, x)


def _pieces(words):
    """A part cut between words where it is too long for a phone."""
    pieces, total = [[]], sum(SIZE[w][0] for w in _weights(words)) / 10
    room = total / max(1, -(-total // LONGEST))
    for word in words:
        held = sum(SIZE[w][0] for w in _weights(pieces[-1])) / 10
        if pieces[-1] and held + sum(SIZE[w][0] for w in _weights([word])) / 20 > room:
            pieces.append([])
        pieces[-1].append(word)
    return pieces


def timed(line):
    """The verse spread out in time: every syllable stands below its own wave and takes the room it takes to say."""
    html, longest = "", 0
    for part in parse(line):
        up, pieces = True, _pieces(part)
        for number, words in enumerate(pieces):
            weights = _weights(words)
            width = sum(SIZE[weight][0] for weight in weights)
            longest = max(longest, width / 10)
            path, up = _curve(weights, up)
            text = "".join("<span>" + "".join(
                f'<i class="m{weight}">{esc(syllable + after)}</i>' for syllable, weight, after in word) + "</span>" for word in words)
            html += (f'<span class="part{" breath" if number + 1 == len(pieces) else ""}" style="--w:{width / 10:g}">'
                     f'{_svg("M0 0" + path, width)}<span class="words">{text}</span></span>')
    return f'<p class="timed" style="--n:{max(longest, ROW):g}" role="img" aria-label="{esc(plain(line))}">{html}</p>'
