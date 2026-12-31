from text.rerank import Pipeline
from threading import Lock
from types import SimpleNamespace

p = Pipeline.__new__(Pipeline)
p.lock = Lock()
ids = [str(i) for i in range(1, 101)]
p.first = SimpleNamespace(
    lookup={v: j for j, v in enumerate(ids)},
    rows=[dict(service_id="s" + i) for i in ids],
    rank=lambda q, m, allowed: [(i, 1) for i in ids if i in allowed],
)
p.bge = SimpleNamespace(run=lambda q, h: list(reversed(h)))
assert (
    p.search("test")
    == p.search("  ", approved_ids=ids)
    == p.search("a", approved_ids=None)
    == []
)
assert p.search("q", approved_ids=["1", "55"])[0] == dict(
    content_id=55, service_id="s55", score=1
)
assert p.search("q", approved_ids=ids)[0]["content_id"] == 30
assert len(p.search("q", k=100, approved_ids=ids)) == 30
print("PASS filters and candidate cap, test fixtures")
from text.rerank import ALIASES, unique_places

assert ALIASES == {"1720": "1719", "3567": "3539", "4517": "4523"}
for a, b in ALIASES.items():
    assert list(unique_places([(a, 5), (b, 2)], {a, b})) == [(b, 5)]
    assert list(unique_places([(b, 3), (a, 2)], {b, a})) == [(b, 3)]
    assert list(unique_places([(a, 5)], {a})) == [(a, 5)]
    assert not list(unique_places([(a, 5)], {b}))
print("PASS 3 pairs, 12 checks")
