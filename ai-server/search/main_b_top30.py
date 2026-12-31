"""Local TOP30 service. Eligibility is supplied by the web database owner."""
import csv
import os
from pathlib import Path
from fastapi import FastAPI
from text.rerank import Pipeline
from server_bridge import router_for, Request

device = os.getenv("NADEURI_DEVICE", "cpu")
batch = int(os.getenv("NADEURI_BATCH", "8"))
app = FastAPI(title="Nadeuri TOP30")
engine = Pipeline(device=device, batch=batch)

def allowed_ids():
    filename = os.getenv("NADEURI_APPROVED_CSV")
    if not filename:
        return frozenset()
    lookup = {str(r["content_id"]): r["service_id"] for r in engine.first.rows}
    with Path(filename).expanduser().open(encoding="utf-8-sig", newline="") as file:
        rows = csv.DictReader(file)
        if not {"content_id", "service_id"}.issubset(rows.fieldnames or []):
            raise ValueError("Expected content_id and service_id")
        return frozenset(r["content_id"] for r in rows if r["content_id"] in lookup
                         and r["service_id"] and lookup[r["content_id"]] == r["service_id"])

approved = allowed_ids()

def allowed_for_menu(menu):
    # Pipeline.search also filters by menu before reranking.
    return approved

app.include_router(router_for(engine, allowed_for_menu))

@app.get("/api/health")
def health():
    return dict(status="ok", mode="bge-top30", device=device, batch=batch,
                rows=len(engine.first.lookup), approved_rows=len(approved))

@app.post("/api/recommend")
def recommend(request: Request):
    return dict(status="ok", query=request.query,
                results=engine.search(request.query, menu=request.menu, k=request.k,
                                      approved_ids=approved))
