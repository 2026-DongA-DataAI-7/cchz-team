"""Internal draft data benchmark. Never expose unfiltered stages as an endpoint."""

import argparse, csv, hashlib, json, platform, time, statistics, sys
from pathlib import Path
import numpy as np
import torch
from text.rerank import Pipeline, R, cfg
from text.search_test import read, P


def sync(device):
    if device == "mps":
        torch.mps.synchronize()
    if device == "cuda":
        torch.cuda.synchronize()


def run():
    p = argparse.ArgumentParser()
    p.add_argument("--device", choices=["cpu", "mps", "cuda"], default="cpu")
    p.add_argument("--base-device", choices=["cpu", "mps", "cuda"])
    p.add_argument("--repeats", type=int, default=5)
    p.add_argument("--batch", type=int, default=8)
    p.add_argument("--out", default="benchmark_results")
    p.add_argument("--warmup", type=int, default=1)
    p.add_argument("--all60", action="store_true")
    opt = p.parse_args()
    if opt.repeats < 1 or opt.warmup < 0:
        p.error("repeats>=1 warmup>=0")
    dest = Path(opt.out)
    dest.mkdir(parents=True, exist_ok=False)
    start = time.perf_counter()
    engine = Pipeline(opt.device, opt.base_device, opt.batch)
    ids = set(engine.first.lookup)
    desc = {r["content_id"]: r["description"] for r in read("db_descriptions.csv")}
    assert ids == set(desc) and all(desc.values())
    tests = cfg["check_rerank"]
    if opt.all60:
        tests = tests + json.loads(
            (P.parent / "extra_queries.json").read_text("utf8")
        )
    devices = set([opt.device, opt.base_device or opt.device])
    for dev in devices:
        sync(dev)
    info = dict(
        options=vars(opt),
        torch=str(torch.__version__),
        platform=platform.platform(),
        model=R["model"],
        revision=R["revision"],
        load_seconds=time.perf_counter() - start,
    )

    def save():
        (dest / "summary.json").write_text(
            json.dumps(info, ensure_ascii=False, indent=2), encoding="utf8"
        )

    save()
    records = []
    with (dest / "timings.csv").open("w", encoding="utf-8-sig", newline="") as f, (
        dest / "rankings.csv"
    ).open("w", encoding="utf-8-sig", newline="") as g:
        w = csv.writer(f)
        z = csv.writer(g)
        w.writerow(
            "query menu repeat candidates RRF_ms BGE_ms total_ms description_only_BGE_ms mps_tensor_MB driver_MB".split()
        )
        z.writerow(
            "query menu rank RRF_ID BGE_ID BGE_logit description_ID expected_ID match abs_error".split()
        )
        for n, t in enumerate(tests):
            q, m = t["query"], t["menu"]
            for _ in range(opt.warmup if n == 0 else 0):
                engine.stages(q, m, ids)
            for repeat in range(opt.repeats):
                first, hits, times = engine.stages(q, m, ids)
                assert len(first) == len(hits) == min(
                    30, len(engine.first.pool[m])
                ) and {i for i, s in hits} == {i for i, s in first}
                mem = (
                    [
                        torch.mps.current_allocated_memory() / 1e6,
                        torch.mps.driver_allocated_memory() / 1e6,
                    ]
                    if "mps" in devices
                    else ["", ""]
                )
                before = time.perf_counter()
                plain = engine.bge.run(q, first, desc)
                duration = time.perf_counter() - before
                vals = [v * 1000 for v in (*times, duration)]
                w.writerow([q, m, repeat + 1, len(hits), *vals, *mem])
                f.flush()
                records.append(vals)
                if repeat == 0:
                    matches = 0
                    for j, (i, s) in enumerate(hits):
                        ref = t.get("top5", [])
                        exp = str(ref[j]["content_id"]) if j < len(ref) else ""
                        if exp == i:
                            matches += 1
                        z.writerow(
                            [
                                q,
                                m,
                                j + 1,
                                first[j][0],
                                i,
                                s,
                                plain[j][0],
                                exp,
                                i == exp if exp else "",
                                abs(s - ref[j]["score"]) if i == exp else "",
                            ]
                        )
                    g.flush()
                    print(
                        n + 1,
                        m,
                        len(hits),
                        [i for i, s in hits[:5]],
                        "matches",
                        matches if ref else "-",
                        np.round(vals, 1),
                        flush=True,
                    )
    for j, k in enumerate(
        ["rrf_ms", "rerank_ms", "combined_ms", "description_only_ms"]
    ):
        v = np.array(records)[:, j]
        info[k] = dict(
            mean=float(v.mean()),
            p50=float(np.median(v)),
            p95=float(np.percentile(v, 95)),
        )
    info["measurements"] = len(records)
    from smoke_api import smoke
    smoke(engine)
    info["fastapi_testclient"]="PASS"
    save()


if __name__ == "__main__":
    run()
