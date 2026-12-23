from math import ceil
from fastapi import HTTPException
from .domain import Conversation, Library, RequestData


def tokens(text):
    return ceil(sum(1 if ord(ch) > 127 else 0.3 for ch in text)) + 4


class ContextBuilder:
    def __init__(self, lib: Library, doc: Conversation, req: RequestData):
        self.model = next((m for m in lib.models if m.id == req.model), None)
        if not self.model or req.parent and req.parent not in doc.messages:
            raise HTTPException(400, "模型或父节点不存在")
        self.items = []

        def add(key, label, role, content):
            self.items.append(
                dict(
                    id=key,
                    label=label,
                    role=role,
                    content=content,
                    enabled=key not in req.disabled,
                    tokens=tokens(content),
                )
            )

        add("system", "系统提示词", "system", self.model.system)
        space = next((s for s in lib.spaces if s.id == doc.workspace), None)
        if space and space.text:
            add("workspace", "工作区", "system", space.text)
        path = doc.path(req.parent)
        ids = {m.id for m in path}
        for key in dict.fromkeys(req.pinned):
            if key not in ids and key in doc.messages:
                add(key, "固定引用", "user", doc.messages[key].raw_markdown)
        for m in path:
            add(m.id, "我" if m.role == "user" else "AI", m.role, m.raw_markdown)
        for i, ref in enumerate(req.refs):
            add(f"ref-{i}", "引用", "user", "引用原文：\n" + ref.text)
        add("prompt", "当前 Prompt", "user", req.prompt)

    def build(self):
        enabled = [v for v in self.items if v["enabled"] and v["content"]]
        count = sum(v["tokens"] for v in enabled)
        payload = dict(
            model=self.model.model,
            temperature=self.model.temperature,
            max_tokens=self.model.limit,
            stream=True,
            messages=[dict(role=v["role"], content=v["content"]) for v in enabled],
        )
        return dict(
            items=self.items,
            total=count,
            window=self.model.window,
            overflow=count + self.model.limit > self.model.window,
            payload=payload,
        )
