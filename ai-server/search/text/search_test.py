import os, csv, hashlib, json
from pathlib import Path
import numpy as np

P = Path(os.environ["NADEURI_TEXT_DIR"]).expanduser().resolve()
cfg = json.loads((P / "model_config.json").read_text("utf-8-sig"))


def read(name):
    with (P / name).open(encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def require(ok, msg):
    if not ok:
        raise ValueError(msg)


class Search:
    def __init__(self, method="hybrid", device=None):
        require(method in ("gemma", "hybrid", "tfidf"), method)
        self.method = method
        for name, h in [
            ("content_embeddings.npy", cfg["vector_sha256"]),
            ("content_id_map.csv", cfg["map_sha256"]),
            ("embedding_input.csv", cfg["input_sha256"]),
            (
                "lora_v2/adapter_config.json",
                "bb1498dba6072548c7d7d3c5f703eb25b3d85b7a65bd84136dfd1e9f5b11f004",
            ),
            (
                "lora_v2/adapter_model.safetensors",
                "02b2af5ef3508a5b5b6586cc35076a14d7ea099b22b47e4be03dac9b72a1fc2f",
            ),
        ]:
            require(hashlib.sha256((P / name).read_bytes()).hexdigest() == h, name)
        self.v = np.load(P / "content_embeddings.npy", allow_pickle=False)
        self.rows = read("content_id_map.csv")
        docs = read("embedding_input.csv")
        self.lookup = {r["content_id"]: i for i, r in enumerate(self.rows)}
        n = cfg["rows"]
        require(len(self.lookup) == len(docs) == len(self.rows) == n == 8393, "size")
        require(
            self.v.shape == (n, 768)
            and self.v.dtype == np.float32
            and np.allclose(np.linalg.norm(self.v, axis=1), 1, atol=1e-4),
            "vectors",
        )
        self.pool = {None: list(range(n))}
        for i, (r, d) in enumerate(zip(self.rows, docs)):
            require(
                int(r["row"]) == i
                and all(r[k] and r[k] == d[k] for k in ("content_id", "service_id"))
                and d["document"].strip(),
                str(i),
            )
            for menu in r["menus"].split("|"):
                self.pool.setdefault(menu, []).append(i)
        if method != "tfidf":
            import torch
            from sentence_transformers import SentenceTransformer
            from peft import PeftModel

            device = device or "cpu"
            if device == "cpu":
                torch.set_num_threads(4)
            local = os.getenv("NADEURI_MODEL")
            m = SentenceTransformer(
                local or cfg["model"],
                device=device,
                revision=None if local else "f9972ac22e696a105c482202646979e33e4b5a1e",
                config_kwargs={"vision_config": None, "audio_config": None},
                model_kwargs={"dtype": torch.bfloat16},
            )
            m.max_seq_length = 512
            m[0].model = PeftModel.from_pretrained(
                m[0].model, str(P / "lora_v2"), is_trainable=False
            )
            require(isinstance(m[0].model, PeftModel), "adapter")
            self.model = m.to(device).eval()
        if method != "gemma":
            from sklearn.feature_extraction.text import TfidfVectorizer

            self.tf = TfidfVectorizer(
                analyzer="char_wb", ngram_range=(2, 3), sublinear_tf=True, min_df=2
            )
            self.words = self.tf.fit_transform(
                [
                    d["document"].replace("title: ", " ").replace(" | text: ", " ")
                    for d in docs
                ]
            )

    def scores(self, query):
        import torch

        with torch.inference_mode():
            q = self.model.encode(
                [query],
                prompt_name="SearchQuery",
                convert_to_tensor=True,
                show_progress_bar=False,
            )[0].float()
            q = torch.nn.functional.normalize(q, dim=0).cpu().numpy()
        require(np.isclose(np.linalg.norm(q), 1), "invalid query")
        return self.v @ q

    def rank(self, query, menu=None, allowed=None):
        query = query.strip()
        ix = self.pool.get(menu, [])
        if allowed is not None:
            ids = set(map(str, allowed))
            ix = [i for i in ix if self.rows[i]["content_id"] in ids]
        if not query or not ix:
            return []
        if self.method != "tfidf":
            s = self.scores(query)[ix]
        if self.method != "gemma":
            w = (self.words[ix] @ self.tf.transform([query]).T).toarray().ravel()

            def rr(x):
                return 1 / (61 + np.argsort(np.argsort(-x, kind="stable")))

            s = w if self.method == "tfidf" else rr(s) + (w > 0) * rr(w)
        return [
            (self.rows[ix[j]]["content_id"], float(s[j]))
            for j in np.argsort(-s, kind="stable")
        ]

    def search(self, query, menu=None, k=5, approved_ids=()):
        if approved_ids is None or k <= 0:
            return []
        return [
            dict(
                content_id=int(i),
                service_id=self.rows[self.lookup[i]]["service_id"],
                score=s,
            )
            for i, s in self.rank(query, menu, approved_ids)[:k]
        ]


if __name__ == "__main__":
    import sys

    e = Search("gemma", sys.argv[1] if len(sys.argv) > 1 else "cpu")
    ok = True
    for t in cfg["check_ai_only"]:
        hits = e.rank(t["query"], t["menu"])[:5]
        expected = [str(x["content_id"]) for x in t["top5"]]
        same = [i for i, s in hits] == expected
        print(
            t["query"], [(i, round(s, 6)) for i, s in hits], expected, same, flush=True
        )
        ok &= same
    sys.exit(0 if ok else 1)
