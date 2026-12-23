import os
from datetime import datetime, timezone
from typing import Literal
from uuid import uuid4

from pydantic import BaseModel, Field, model_validator


def uid():
    return uuid4().hex


def now():
    return datetime.now(timezone.utc).isoformat()


class Reference(BaseModel):
    source: str
    block: str = ""
    text: str
    start: int = 0
    end: int = 0
    kind: str = "quote"


class Message(BaseModel):
    id: str = Field(default_factory=uid)
    parent_id: str | None = None
    role: Literal["user", "assistant"]
    raw_markdown: str
    model: str = ""
    status: str = "done"
    created_at: str = Field(default_factory=now)
    updated_at: str = Field(default_factory=now)
    metadata: dict = {}
    refs: list[Reference] = []
    star: bool = False


class ShareSource(BaseModel):
    url: str = Field(pattern=r"^https://chatgpt\.com/share/[A-Za-z0-9_-]{6,100}$")
    count: int = Field(ge=2)
    digest: str = Field(pattern=r"^[a-f0-9]{64}$")


class Branch(BaseModel):
    note: str = ""
    name: str
    head: str | None = None
    anchor: Reference | None = None


class Mark(Reference):
    id: str = Field(default_factory=uid)
    note: str = ""
    kind: Literal["bookmark", "highlight", "favorite"] = "bookmark"


class Conversation(BaseModel):
    share: ShareSource | None = None
    id: str = Field(default_factory=uid)
    title: str
    workspace: str
    folder: str = ""
    star: bool = False
    active: str = "main"
    messages: dict[str, Message] = {}
    branches: dict[str, Branch] = {"main": Branch(name="主分支")}
    folds: dict[str, bool] = {}
    marks: list[Mark] = []
    rev: int = 0

    def path(self, head):
        result = []
        while head:
            m = self.messages[head]
            result.append(m)
            head = m.parent_id
        return result[::-1]

    @model_validator(mode="after")
    def tree(self):
        if "main" not in self.branches or self.active not in self.branches:
            raise ValueError("缺少分支")
        done = set()
        for key, message in self.messages.items():
            if not key or key != message.id:
                raise ValueError("消息 ID 不匹配")
            seen = set()
            while key and key not in done:
                if key in seen or key not in self.messages:
                    raise ValueError("消息树存在环或断链")
                seen.add(key)
                key = self.messages[key].parent_id
            done.update(seen)
        for b in self.branches.values():
            if (
                b.head is not None
                and b.head not in done
                or b.anchor
                and b.anchor.source not in done
            ):
                raise ValueError("分支指向无效消息")
        return self


class Item(BaseModel):
    id: str
    name: str
    text: str = ""
    parent: str = ""


class ModelConfig(BaseModel):
    id: str = Field(default_factory=uid)
    name: str = "OpenAI"
    base: str = "https://api.openai.com/v1"
    model: str = "gpt-4o-mini"
    temperature: float = Field(default=0.7, ge=0, le=2)
    limit: int = Field(default=4096, gt=0)
    window: int = Field(default=128000, gt=0)
    system: str = "你是一位严谨的研究助手。请用中文和结构化 Markdown 回答。"


class Library(BaseModel):
    spaces: list[Item]
    folders: list[Item] = []
    templates: list[Item] = []
    models: list[ModelConfig] = [
        ModelConfig(id="mock", name="Mock", model="Mock GPT-4o", base="", window=32768),
        ModelConfig(
            id="env",
            base=os.getenv("OPENAI_BASE_URL", "https://api.openai.com/v1"),
            model=os.getenv("OPENAI_MODEL", "gpt-4o-mini"),
        ),
    ]


class RequestData(BaseModel):
    conversation: str
    parent: str | None = None
    model: str = "mock"
    prompt: str
    disabled: list[str] = []
    pinned: list[str] = []
    refs: list[Reference] = []
