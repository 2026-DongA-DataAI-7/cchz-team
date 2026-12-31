"""Second-stage inference. No approval decisions are made here."""

import os, threading, time
import torch
from .search_test import cfg, read, Search

R = cfg["rerank"]


class BGE:
    def __init__(self, device="cpu", batch=R["batch_size"]):
        from transformers import AutoTokenizer, AutoModelForSequenceClassification

        if device not in ("cpu", "cuda", "mps") or batch < 1:
            raise ValueError("device/batch")
        self.device = device
        self.batch = batch
        self.dtype = torch.float32 if device == "cpu" else torch.float16
        path = os.getenv("NADEURI_BGE")
        args = dict(revision=None if path else R["revision"])
        self.tok = AutoTokenizer.from_pretrained(path or R["model"], **args)
        self.model = (
            AutoModelForSequenceClassification.from_pretrained(
                path or R["model"], dtype=self.dtype, **args
            )
            .to(device)
            .eval()
        )
        self.docs = {}
        for r in read("embedding_input.csv"):
            title, sep, body = r["document"].partition(" | text: ")
            if not sep or not body.strip():
                raise ValueError(r["content_id"])
            self.docs[r["content_id"]] = body

    @torch.inference_mode()
    def run(self, query, hits, docs=None):
        if not hits:
            return []
        if docs is None:
            docs = self.docs
        ids = [str(i) for i, _ in hits]
        pairs = [docs[i] for i in ids]
        encoded = self.tok(
            [query] * len(ids),
            pairs,
            truncation=True,
            max_length=R["max_length"],
            padding=False,
        )
        order = sorted(
            range(len(ids)), key=lambda i: len(encoded["input_ids"][i]), reverse=True
        )
        scores = torch.empty(len(ids), dtype=torch.float32)
        for j in range(0, len(order), self.batch):
            ix = order[j : j + self.batch]
            data = self.tok.pad(
                [{k: v[i] for k, v in encoded.items()} for i in ix],
                padding=True,
                return_tensors="pt",
            ).to(self.device)
            logits = self.model(**data).logits.flatten().float().cpu()
            if not torch.isfinite(logits).all():
                raise ValueError("nonfinite BGE score")
            scores[ix] = logits
        return sorted(zip(ids, scores.tolist()), key=lambda item: -item[1])


ALIASES = {
    x["content_id"]: x["representative_id"] for x in read("content_alias_import.csv")
}


def unique_places(ranking, allowed):
    allowed = set(map(str, allowed))
    seen = set()
    for i, s in ranking:
        if i not in allowed:
            continue
        rep = ALIASES.get(i, i)
        if rep in seen:
            continue
        seen.add(rep)
        yield (rep if rep in allowed else i, s)


class Pipeline:
    def __init__(self, device="cpu", base_device=None, batch=R["batch_size"]):
        self.first = Search("hybrid", base_device or device)
        self.bge = BGE(device, batch)
        self.lock = threading.Lock()

    def stages(self, query, menu, allowed):
        with self.lock:
            start = time.perf_counter()
            top = self.first.rank(query, menu, allowed)[:30]
            mid = time.perf_counter()
            final = self.bge.run(query.strip(), top)
            end = time.perf_counter()
        return top, final, (mid - start, end - mid, end - start)

    def search(self, query, menu=None, k=5, approved_ids=()):
        if approved_ids is None or k <= 0 or not query.strip():
            return []
        approved_ids = set(map(str, approved_ids))
        top, final, _ = self.stages(query, menu, approved_ids)
        final = list(unique_places(final, approved_ids))
        return [
            dict(
                content_id=int(i),
                service_id=self.first.rows[self.first.lookup[i]]["service_id"],
                score=s,
            )
            for i, s in final[:k]
        ]
