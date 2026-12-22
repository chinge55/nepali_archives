"""Fit a sparse context model to the Leipzig Nepali 2010 news sentences."""

import argparse
from collections import Counter, defaultdict
import hashlib
import json
from pathlib import Path
import re

# Roman aliases share a decision table. For verbs, only the most recent
# subject cue in the current clause competes. The two nasal spellings of
# the first-person plural are pooled when counting the source material.
# Pool evidence within inflection classes so rare verbs need not occur
# verbatim with their subject. Each entry supplies the unmarked form.
VERBS = {
    "transitive": {
        "gare": "गरे",
        "paye pae": "पाए",
        "dekhe": "देखे",
        "khaye khae": "खाए",
        "padhe": "पढे",
        "lekhe": "लेखे",
        "here": "हेरे",
        "kine": "किने",
        "bujhe": "बुझे",
        "sune": "सुने",
        "sodhe": "सोधे",
        "bhete": "भेटे",
    },
    "intransitive": {
        "gaye gae": "गए",
        "aaye aae": "आए",
        "bhaye bhae": "भए",
        "base": "बसे",
        "puge": "पुगे",
        "sute": "सुते",
        "uthe": "उठे",
        "hinde hide": "हिँडे",
    },
    "past": {"thiye thie": "थिए"},
    "plural": {
        "chhau chau xau": "छौ",
        "thiyau thiyou": "थियौ",
        "garchhau garchau garxau": "गर्छौ",
        "janchhau janchau janxau": "जान्छौ",
        "aauchhau aauchau aauxau aunchhau aunchau": "आउँछौ",
        "khanchhau khanchau khanxau khaanchhau khaanchau": "खान्छौ",
        "baschhau baschau basxau": "बस्छौ",
        "padhchhau padhchau": "पढ्छौ",
        "hunchhau hunchau hunxau": "हुन्छौ",
        "sakchhau sakchau sakxau": "सक्छौ",
    },
}
# For lexical ambiguity, the first form is the existing default. Keep
# the editor's choices unless a collocation strongly favors another form.
WORDS = {
    "ma": "मा म",
    "pani": "पनि पानी",
    "kam": "काम कम",
    "khana": "खाना खान",
    "gaun": "गाउँ गाउन",
    "na": "ना न",
    "bani": "बनी बानी वाणी",
    "gaera": "गाएर गएर",
    "lina": "लिना लीना लिन",
    "aaphno": "आआफ्नो आफ्नो",
    "ban": "बन वन",
    "sajha": "साझा साँझ",
    "saman samaan": "समान सामान",
    "gaana": "गगन गान गाना",
    "gauna": "गाउँ गाउन गौना",
}
# For a few spellings, also estimate a fallback in nonempty sentences.
BACKOFF = {"na", "gaera", "aaphno", "lina"}
TOPIC = {"pani", "gaera"}
PERSONS = {
    "म": "1",
    "मैले": "1e",
    "हामी": "1p",
    "हामीले": "1p",
    "तिमी": "2",
    "तिमीले": "2",
    "तँ": "2",
    "तैँले": "2",
    "ऊ": "3",
    "उनी": "3",
    "तपाईं": "3",
    "उहाँ": "3",
    "उसले": "3",
    "उनले": "3",
    "उनीहरु": "3",
    "उनीहरू": "3",
    "उनीहरुले": "3",
    "उनीहरूले": "3",
    "तपाईंले": "3",
    "उहाँले": "3",
}
BREAK = {"तर", "यदि", "कि", "भने", "किनभने", "त्यसैले", "जब", "जसले", "जुन", "त्यसपछि"}
WINDOW = 8
WORD = re.compile(r"[ऄ-ह][ऀ-ॣॱ-ॿ]*|[a-zA-Z]+|[०-९0-9]+")
SOURCE_SHA256 = "ce25e80c705fb280beb4396b2e959ebc70cebc561f10c9c8f9b43398ba78b991"


def train(src):
    lookup = defaultdict(set)
    for kind, verbs in VERBS.items():
        for base in verbs.values():
            lookup[base].add(kind)
            lookup[base + "ँ"].add(kind)
    for roman, forms in WORDS.items():
        for w in forms.split():
            lookup[w].add(roman)
    counts = defaultdict(lambda: defaultdict(Counter))
    for line in src:
        history = []
        for word in line.split("\t", 1)[1].split():
            token = word.replace("ौं", "ौँ")
            if history and token in lookup:
                for key in lookup[token]:
                    table = counts[key]
                    if key in VERBS:
                        for prev in reversed(history):
                            if prev in PERSONS:
                                table["@" + PERSONS[prev]][token.endswith("ँ")] += 1
                                break
                    else:
                        table["*"][token] += 1
                        table["+" + history[-1]][token] += 1
                        if key in TOPIC:
                            for prev in set(history[:-1]):
                                table["~" + prev][token] += 1
            if word in BREAK or not WORD.fullmatch(word):
                history = []
            else:
                history.append(word)
                if len(history) > WINDOW:
                    history.pop(0)

    choices, aliases = {}, {}
    for key, table in counts.items():
        cues = {}
        # Support and precision thresholds for the subject (@), immediate
        # neighbor (+), earlier topic (~), and contextual fallback (*).
        for cue, counter in table.items():
            form, n = counter.most_common(1)[0]
            support, precision = {"@": (20, 0.70), "+": (6, 0.90), "~": (4, 1), "*": (100, 0.90)}[
                cue[0]
            ]
            if n < support or n < sum(counter.values()) * precision:
                continue
            if cue == "*" and key not in BACKOFF:
                continue
            # Topic evidence must identify a minority reading. Avoid
            # rewarding a common word just because it occurs everywhere.
            if cue[0] == "~" and table["*"][form] * 10 > sum(table["*"].values()):
                continue
            cues[cue] = form
        if key in WORDS:
            default = cues.get("*", WORDS[key].split()[0])
            cues = {k: v for k, v in cues.items() if k == "*" or v != default}
        if not cues:
            continue
        # Retain positive agreement evidence. Negative evidence is only
        # needed for auxiliary forms where a local rule can supply a nasal.
        forms = VERBS[key] if key in VERBS else {key: None}
        for names, base in forms.items():
            primary, *others = names.split()
            row = cues
            if base:
                row = {
                    feature: base + "ँ" if value else base
                    for feature, value in cues.items()
                    if value or key == "past"
                }
            if row:
                choices[primary] = row
                aliases.update({other: primary for other in others})
    return {
        "window": WINDOW,
        "persons": PERSONS,
        "breaks": sorted(BREAK),
        "aliases": aliases,
        "choices": choices,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("sentences", type=Path)
    parser.add_argument("out", type=Path)
    args = parser.parse_args()
    if hashlib.sha256(args.sentences.read_bytes()).hexdigest() != SOURCE_SHA256:
        parser.error("Expected the Leipzig Nepali news 2010 300K sentence file")
    with args.sentences.open(encoding="utf8") as src:
        data = train(src)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(
        json.dumps(data, ensure_ascii=False, sort_keys=True, separators=(",", ":")) + "\n",
        encoding="utf8",
    )
