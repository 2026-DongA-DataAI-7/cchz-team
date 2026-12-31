"""Mount once at startup. The server supplies a trusted eligibility function."""

from fastapi import APIRouter
from pydantic import BaseModel, Field, ConfigDict
from typing import Literal


class Request(BaseModel):
    model_config = ConfigDict(extra="forbid")
    query: str = Field(min_length=1, max_length=512)
    menu: Literal["숙소", "관광지", "공방/주조", "스토어", "음식"] | None = None
    k: int = Field(default=5, ge=1, le=50)


def router_for(engine, allowed_for_menu):
    router = APIRouter()

    @router.get("/api/bge/health")
    def health():
        return {
            "ready": True,
            "rows": len(engine.first.lookup),
            "batch": engine.bge.batch,
            "device": engine.bge.device,
        }

    @router.post("/api/bge/search")
    def search(payload: Request):
        # None means all menus within the server-authorized scope only.
        ids = allowed_for_menu(payload.menu)
        return {"results": engine.search(payload.query, payload.menu, payload.k, ids)}

    return router
