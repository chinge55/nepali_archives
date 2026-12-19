"""Train a first-order fragment decoder attending to the frozen spelling encoder."""

import argparse
import base64
import hashlib
import json
from pathlib import Path
import time
import torch
from torch import nn
import torch.nn.functional as F

from train_spelling import dataset

ALIGNED_SHA256 = "ee86965451659f7e1d10fdfb6c4fd48b156e894d809f4e90e8518ee0fc4d56ba"


def read_linear(data):
    bias = torch.tensor(data["bias"])
    scale = torch.tensor(data["scale"])
    q = torch.frombuffer(bytearray(base64.b64decode(data["weights"])), dtype=torch.int8)
    return q.view(len(bias), -1).float() * scale[:, None], bias


def pack(weight, bias):
    scale = weight.abs().amax(1).clamp(min=1.0e-6) / 127
    q = (weight / scale[:, None]).round().to(torch.int8)
    return dict(
        scale=scale.tolist(),
        bias=bias.tolist(),
        width=1,
        weights=base64.b64encode(q.numpy().tobytes()).decode(),
    )


class Decoder(nn.Module):
    """Monotonic sequence-to-sequence decoder with one step per input letter.

    A target is an aligned Devanagari fragment, possibly empty. The decoder
    conditions on its previous fragment and attends to all source positions.
    The existing local classifier supplies a frozen residual path.
    """

    def __init__(self, base):
        super().__init__()
        self.encoder, self.hidden, self.readout = [
            read_linear(layer) for layer in base["layers"]
        ]
        self.memory = nn.Linear(160, 64)
        self.relative = nn.Parameter(torch.zeros(47))
        self.local = nn.Linear(160, 96)
        self.context = nn.Linear(32, 96, bias=False)
        self.previous = nn.Embedding(99, 96)
        self.emit = nn.Linear(96, 98)
        # Initially reproduce the local classifier.
        nn.init.zeros_(self.emit.weight)
        nn.init.zeros_(self.emit.bias)
        nn.init.normal_(self.previous.weight, std=0.2)
        self.eye = torch.eye(27)
        idx = torch.arange(24)
        self.distance = idx[None, :] - idx[:, None] + 23

    def prepare(self, x):
        size = x.size(1)
        windows = F.pad(x, (5, 5)).unfold(1, 11, 1)
        enc = F.linear(self.eye[windows].flatten(2), *self.encoder).relu()
        base = F.linear(F.linear(enc, *self.hidden).relu(), *self.readout)
        # Each position supplies a 16-dimensional query and key and a
        # 32-dimensional value. Relative offsets cover lengths up to 24.
        q, k, v = self.memory(enc).split([16, 16, 32], -1)
        scores = (
            q.bmm(k.transpose(1, 2)) * 0.25 + self.relative[self.distance[:size, :size]]
        )
        weights = scores.masked_fill((x == 0)[:, None, :], -torch.inf).softmax(-1)
        return base, self.local(enc) + self.context(weights.bmm(v))

    def forward(self, x, y):
        base, z = self.prepare(x)
        # Teacher forcing. Label 98 starts a word. At inference each beam
        # carries its own previous label, including empty fragments.
        prev = F.pad(y[:, :-1], (1, 0), value=98).clamp_max(98)
        return base + self.emit((z + self.previous(prev)).relu())

    @torch.no_grad()
    def accuracy(self, dev):
        # Greedy development scores only. Evaluate the actual quantized
        # beam search with eval/score.mjs after exporting the weights.
        good = base_good = 0
        for batch in dev.split(256):
            x, y = batch.long().chunk(2, 1)
            base, z = self.prepare(x)
            p = torch.full((len(batch),), 98)
            out = []
            for i in range(24):
                p = (
                    base[:, i] + self.emit((z[:, i] + self.previous(p)).relu())
                ).argmax(1)
                out.append(p)
            good += ((torch.stack(out, 1) == y) | (y == 255)).all(1).sum().item()
            base_good += ((base.argmax(-1) == y) | (y == 255)).all(1).sum().item()
        return good, base_good

    @torch.no_grad()
    def save(self, base, out):
        decoder = dict(
            layers=[
                pack(
                    m.weight,
                    m.bias if m.bias is not None else torch.zeros(m.out_features),
                )
                for m in (self.memory, self.local, self.context, self.emit)
            ],
            previous=pack(self.previous.weight, torch.zeros(99)),
            relative=self.relative.tolist(),
        )
        Path(out).write_text(
            json.dumps(
                dict(base, decoder=decoder), ensure_ascii=False, separators=(",", ":")
            )
            + "\n",
            encoding="utf8",
        )


def train(data, base, out):
    torch.set_num_threads(1)
    torch.manual_seed(42)
    # Match train_spelling.py's row order, seed and held-out 8,192 rows.
    ids = torch.randperm(len(data))
    dev = data[ids[:8192]]
    rest = data[ids[8192:]]
    net = Decoder(base)
    opt = torch.optim.AdamW(net.parameters(), lr=0.003)
    lengths = rest[:, :24].ne(0).sum(-1)
    # Bucket equal lengths so loss never includes a padding target.
    by_size = [torch.where(lengths == size)[0] for size in range(3, 25)]
    step = 0
    start = time.time()
    for lr in [0.003, 0.0015, 0.0006]:
        opt.param_groups[0]["lr"] = lr
        batches = [
            (size, chunk)
            for size, bucket in enumerate(by_size, 3)
            for chunk in bucket[torch.randperm(len(bucket))].split(512)
            if len(chunk)
        ]
        for j in torch.randperm(len(batches)):
            size, ix = batches[j]
            batch = rest[ix].long()
            x, y = batch[:, :size], batch[:, 24 : 24 + size]
            pred = net(x, y)
            loss = F.cross_entropy(pred.flatten(0, 1), y.flatten())
            opt.zero_grad(set_to_none=True)
            loss.backward()
            opt.step()
            step += 1
            if step in (100, 500) or step % 1000 == 0:
                print(
                    step,
                    round(time.time() - start, 2),
                    loss.item(),
                    net.accuracy(dev),
                    flush=True,
                )

        print(
            "epoch", step, round(time.time() - start, 2), net.accuracy(dev), flush=True
        )
    net.save(base, out)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("aligned", type=Path, help="aligned.tsv from train_spelling.py")
    parser.add_argument(
        "base", type=Path, help="Local classifier weights from the same run"
    )
    parser.add_argument("sentences", type=Path, help="Output of train_sentence.py")
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    if hashlib.sha256(args.aligned.read_bytes()).hexdigest() != ALIGNED_SHA256:
        parser.error("Expected the alignment of the pinned Nepali training split")
    data, labels = dataset(args.aligned)
    base = json.loads(args.base.read_text(encoding="utf8"))
    if (
        base["version"] != 1
        or labels != base["labels"]
        or len(labels) != 98
        or "decoder" in base
    ):
        parser.error("Expected the original local classifier with 98 aligned labels")
    base["sentence"] = json.loads(args.sentences.read_text(encoding="utf8"))
    train(data, base, args.output)


if __name__ == "__main__":
    main()
