import json
from pathlib import Path
from contextlib import asynccontextmanager
from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parents[2] / ".env")

from fastapi import FastAPI, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, SecretStr
from sqlalchemy import select
from sqlalchemy.orm import Session
from . import database as db
from .domain import Conversation, Library, RequestData
from .context import ContextBuilder
from .providers import events, keys
from .share import fetch_share


@asynccontextmanager
async def lifespan(app):
    db.init()
    yield


app = FastAPI(lifespan=lifespan)


@app.get("/api/state")
def state():
    with Session(db.engine) as s:
        return {
            "lib": db.library(s),
            "docs": [db.read(row) for row in s.scalars(select(db.Document))],
        }


class Config(BaseModel):
    lib: Library
    secrets: dict[str, SecretStr] = {}


@app.put("/api/library")
def configure(data: Config):
    with Session(db.engine) as s:
        s.get(db.Catalog, 1).data = data.lib.model_dump()
        s.commit()
        for m in data.lib.models:
            if m.id in data.secrets:
                keys[m.id, m.base] = data.secrets[m.id].get_secret_value()
    return {"ok": True}


@app.put("/api/conversation")
def store(doc: Conversation):
    with Session(db.engine) as s:
        return db.save(s, doc)


@app.delete("/api/conversation/{key}")
def remove(key: str):
    with Session(db.engine) as s:
        if row := s.get(db.Document, key):
            s.delete(row)
            s.commit()
    return {"ok": True}


def builder(req):
    with Session(db.engine) as s:
        return ContextBuilder(
            db.library(s), db.read(s.get(db.Document, req.conversation)), req
        )


@app.post("/api/preview")
def preview(req: RequestData):
    return builder(req).build()


@app.post("/api/generate")
def generate(req: RequestData):
    context = builder(req)
    result = context.build()
    if result["overflow"]:
        raise HTTPException(400, "上下文与预留输出超过模型窗口，请调整上下文")

    async def stream():
        async for event in events(context.model, result["payload"]):
            yield "data: " + json.dumps(event, ensure_ascii=False) + "\n\n"

    return StreamingResponse(
        stream(),
        media_type="text/event-stream",
        headers={"X-Accel-Buffering": "no", "Cache-Control": "no-cache"},
    )


@app.post("/api/test/{key}")
async def test(key: str):
    with Session(db.engine) as s:
        model = next((m for m in db.library(s).models if m.id == key), None)
    if not model:
        raise HTTPException(404, "模型不存在")
    async for event in events(
        model,
        dict(
            model=model.model,
            messages=[{"role": "user", "content": "Hi"}],
            stream=True,
            max_tokens=5,
        ),
    ):
        if "error" in event:
            raise HTTPException(400, event["error"])
        return {"ok": True}


app.post("/api/import/share")(fetch_share)
