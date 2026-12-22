"""Train the optional browser spelling predictor on the pinned Nepali training split."""

import argparse
import base64
from collections import Counter
import hashlib
import json
from multiprocessing import Pool
from pathlib import Path
import re
import time
from zipfile import ZipFile

import torch
from torch import nn

ARCHIVE_SHA256 = "c43998103083d247af5060dc87d3c35fa9094308545678cd845942bc18a196f9"

# Align a Devanagari unit to one or more Roman letters. The pinned archive
# stores a Python dictionary literal per line, with these two fields adjacent.
CONSONANTS = dict(
    zip(
        "कखगघङचछजझञटठडढणतथदधनपफबभमयरलवशषसह",
        "k kh g gh ng ch chh j jh ny t th d dh n t th d dh n p ph b bh m y r l w sh sh s h".split(),
    )
)
SOUNDS = {k: (v,) for k, v in CONSONANTS.items()}
SOUNDS.update(
    {
        "ङ": ("ng", "n"),
        "च": ("ch", "c"),
        "छ": ("chh", "ch", "x", "c"),
        "ज": ("j", "z"),
        "ञ": ("ny", "n"),
        "फ": ("ph", "f"),
        "ब": ("b", "v", "w"),
        "भ": ("bh", "v"),
        "व": ("w", "v", "b"),
        "श": ("sh", "s"),
        "ष": ("sh", "s"),
        "स": ("s", "sh"),
        "ं": ("n", "m", "ng"),
        "ँ": ("n",),
        "ः": ("h",),
        "क्ष": ("ksh", "kchh", "x", "kch"),
        "ज्ञ": ("gya", "gy", "jya", "jn", "gn"),
    }
)
for symbols, forms in [
    ("अ", ("a",)),
    ("आा", ("aa", "a")),
    ("इि", ("i", "ee")),
    ("ईी", ("ee", "ii", "i")),
    ("उु", ("u", "oo")),
    ("ऊू", ("oo", "uu", "u")),
    ("एे", ("e", "ey")),
    ("ऋृ", ("ri", "ru")),
    ("ऐै", ("ai", "ei")),
    ("ओो", ("o",)),
    ("औौ", ("au", "ou")),
]:
    for c in symbols:
        SOUNDS[c] = forms
UNITS = re.compile(r"्?(?:क्ष|ज्ञ|[क-ह])|.")
PAIRS = re.compile(rb"'native word': '([^']+)', 'english word': '([a-zA-Z]{3,24})'")


def align(native, roman):
    # A virama is emitted with the following consonant. Silent letters
    # (the h of kh, inherent a) get an empty output label.
    paths = {0: ()}
    prev = ""
    for unit in UNITS.findall(native):
        sound = unit.lstrip("्")
        forms = SOUNDS.get(sound)
        if not forms:
            if unit == "्" and prev:
                # Attach a final halant to the last non-empty emission.
                for i, seq in paths.items():
                    j = len(seq) - 1
                    while j and not seq[j]:
                        j -= 1
                    paths[i] = seq[:j] + (seq[j] + unit,) + seq[j + 1 :]
                prev = ""
                continue
            return
        optional = (
            prev in CONSONANTS
            and (
                sound in CONSONANTS
                or sound in ("क्ष", "ज्ञ", "ं", "ँ")
                or sound in "अआइईउऊएऐओऔ"
            )
            and unit[0] != "्"
        )
        new = {}
        for pos, seq in paths.items():
            for start in (
                (pos + 1, pos) if optional and roman.startswith("a", pos) else (pos,)
            ):
                for form in forms:
                    if roman.startswith(form, start):
                        new.setdefault(
                            start + len(form),
                            seq
                            + ("",) * (start - pos)
                            + (unit,)
                            + ("",) * (len(form) - 1),
                        )
        if not new:
            return
        paths, prev = new, unit[-1]
    if len(roman) in paths:
        return paths[len(roman)]
    if prev in CONSONANTS and roman.endswith("a") and len(roman) - 1 in paths:
        return paths[len(roman) - 1] + ("",)


def batch(lines):
    out = []
    for match in PAIRS.finditer(lines):
        word, roman = match[1].decode(), match[2].decode().lower()
        seq = align(word, roman)
        if seq and len(seq) == len(roman) and "".join(seq) == word:
            out.append(roman + "\t" + "|".join(seq) + "\n")
    return "".join(out)


def blocks(stream):
    while data := stream.read(1024 * 1024):
        yield data + stream.readline()


def dataset(path):
    # Drop rare fragments. Each example holds up to 24 Roman letters and
    # 24 aligned targets. Zero pads the input and 255 masks output positions.
    counts = Counter()
    with open(path, encoding="utf8") as f:
        for line in f:
            counts.update(line.rstrip("\n").split("\t")[1].split("|"))
    labels = sorted(x for x, cnt in counts.items() if cnt >= 50)
    lookup = {x: i for i, x in enumerate(labels)}
    lut = bytes.maketrans(b"abcdefghijklmnopqrstuvwxyz", bytes(range(1, 27)))
    data = bytearray()
    with open(path, encoding="utf8") as f:
        for line in f:
            roman, tag = line.rstrip("\n").split("\t")
            if len(roman) > 24:
                continue
            try:
                y = bytes(lookup[t] for t in tag.split("|"))
            except KeyError:
                continue
            data.extend(roman.encode().translate(lut).ljust(24, b"\0"))
            data.extend(y.ljust(24, b"\xff"))
    return torch.frombuffer(data, dtype=torch.uint8).view(-1, 48), labels


def export(net, labels, name):
    net.eval()
    layers = []
    for i, mod in enumerate(net):
        if not isinstance(mod, nn.Conv1d):
            continue
        if i + 1 < len(net):
            mod = torch.nn.utils.fusion.fuse_conv_bn_eval(mod, net[i + 1])
        a = mod.weight.detach().permute(0, 2, 1).contiguous()
        scales = a.abs().amax((1, 2)).clamp(min=1.0e-6) / 127
        q = (a / scales[:, None, None]).round().to(torch.int8).numpy()
        layers.append(
            {
                "width": mod.kernel_size[0],
                "bias": mod.bias.tolist(),
                "scale": scales.tolist(),
                "weights": base64.b64encode(q.tobytes()).decode(),
            }
        )
    Path(name).write_text(
        json.dumps(
            {"version": 1, "labels": labels, "layers": layers},
            separators=(",", ":"),
            ensure_ascii=False,
        )
        + "\n",
        encoding="utf8",
    )
    net.train()


def train(path, out):
    torch.set_num_threads(1)
    torch.manual_seed(42)
    data, labels = dataset(path)
    n = 0
    print("aligned", data.shape, len(labels), flush=True)
    # Reserve an internal development subset before optimization.
    ids = torch.randperm(len(data))
    validation = data[ids[:8192]]
    rest = data[ids[8192:]]
    w = 11
    layers = nn.Sequential(
        nn.Linear(27 * w, 160, bias=False),
        nn.BatchNorm1d(160),
        nn.ReLU(),
        nn.Linear(160, 112, bias=False),
        nn.BatchNorm1d(112),
        nn.ReLU(),
        nn.Linear(112, len(labels)),
    )
    opt = torch.optim.AdamW(layers.parameters(), lr=0.006)
    eye = torch.eye(27)

    def inputs(rows):
        x = nn.functional.pad(rows[:, :24], (w // 2, w // 2)).unfold(1, w, 1)
        y = rows[:, 24:]
        return x, y

    xv, yv = inputs(validation)

    def forward(x):
        return layers(eye[x.long()].flatten(1))

    # Keep the checkpoint schedule fixed. Initializing the export layers
    # also advances the seeded generator used to shuffle training rows.
    def save():
        layers.eval()
        with torch.no_grad():
            pred = torch.cat(
                [forward(v).argmax(1) for v in xv.flatten(0, 1).split(4096)]
            ).view_as(yv)
            acc = ((pred == yv) | (yv == 255)).all(1).float().mean()
            print(n, round(time.time() - start, 2), loss.item(), acc.item(), flush=True)
            # Express the window classifier as convolutions so normalization
            # can be folded into weights and biases before int8 quantization.
            net = nn.Sequential(
                nn.Conv1d(27, 160, w, bias=False),
                layers[1],
                nn.ReLU(),
                nn.Conv1d(160, 112, 1, bias=False),
                layers[4],
                nn.ReLU(),
                nn.Conv1d(112, len(labels), 1),
            )
            for i in (0, 3, 6):
                net[i].weight.copy_(
                    layers[i]
                    .weight.view(
                        layers[i].out_features, -1, layers[i].in_features if i else 27
                    )
                    .transpose(1, 2)
                )
                if i == 6:
                    net[i].bias.copy_(layers[i].bias)
            export(net, labels, out)
        layers.train()

    start = time.time()
    # Shuffle groups of words, then all active positions in the group.
    for lr in (0.006, 0.003, 0.001):
        opt.param_groups[0]["lr"] = lr
        for ids in torch.randperm(len(rest)).split(32768):
            x, y = inputs(rest[ids])
            keep = y != 255
            x, y = x[keep], y[keep]
            for ix in torch.randperm(len(y)).split(4096):
                z = forward(x[ix])
                loss = nn.functional.cross_entropy(z, y[ix].long())
                opt.zero_grad(set_to_none=True)
                loss.backward()
                opt.step()
                n += 1
                if n % 1000 == 0 or n in (100, 500):
                    save()
        save()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    if hashlib.sha256(args.archive.read_bytes()).hexdigest() != ARCHIVE_SHA256:
        parser.error("Expected the pinned Aksharantar Nepali archive")
    args.output.mkdir(parents=True, exist_ok=True)
    path = args.output / "aligned.tsv"
    with (
        ZipFile(args.archive) as archive,
        archive.open("nep/nep_train.json") as data,
        Pool(5) as pool,
        path.open("w", encoding="utf8") as out,
    ):
        for block in pool.imap(batch, blocks(data)):
            out.write(block)
    train(path, args.output / "spelling.json")


if __name__ == "__main__":
    main()
