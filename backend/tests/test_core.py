import json
import re

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine

from app import database, providers
from app.main import app
from app.domain import Conversation, RequestData
from app.context import ContextBuilder
from app.seed import seed


@pytest.fixture()
def client(tmp_path, monkeypatch):
    engine = create_engine(f"sqlite:///{tmp_path}/test.sqlite")
    monkeypatch.setattr(database, "engine", engine)
    with TestClient(app) as test_client:
        yield test_client
    engine.dispose()


def test_demo_and_paths(client):
    state = client.get("/api/state").json()
    assert len(state["lib"]["spaces"]) == 3 and len(state["docs"]) == 10
    doc = Conversation(**state["docs"][0])
    assert len(doc.path(doc.branches["main"].head)) == 10
    assert len(re.findall(r"[一-龥]", doc.messages["m1"].raw_markdown)) > 3000
    assert len(doc.branches) >= 4 and doc.folds and doc.marks
    anchors = [b.anchor for b in doc.branches.values() if b.anchor]
    assert len(anchors) == 2
    for r in anchors:
        assert doc.messages[r.source].raw_markdown[r.start : r.end] == r.text
        assert any(r in m.refs for m in doc.messages.values())


def test_persistence_version_and_cycles(client):
    doc = client.get("/api/state").json()["docs"][0]
    doc["folds"]["m1"] = True
    assert client.put("/api/conversation", json=doc).json() == {"rev": 2}
    assert client.put("/api/conversation", json=doc).status_code == 409
    assert client.get("/api/state").json()["docs"][0]["folds"]["m1"]
    doc["messages"]["m0"]["parent_id"] = "m1"
    assert client.put("/api/conversation", json=doc).status_code == 422
    assert client.delete("/api/conversation/demo0").is_success
    assert len(client.get("/api/state").json()["docs"]) == 9


def test_context():
    lib, docs = seed()
    doc = docs[0]
    lib.spaces[0].text = "固定内容"
    req = RequestData(
        conversation=doc.id,
        parent="m9",
        prompt="问题",
        disabled=["m1"],
        refs=[doc.branches["b2"].anchor],
    )
    result = ContextBuilder(lib, doc, req).build()
    assert result["items"][1]["content"] == "固定内容"
    assert not any(x["id"] in ["m10", "m14"] for x in result["items"])
    assert doc.messages["m1"].raw_markdown not in [
        x["content"] for x in result["payload"]["messages"]
    ]
    assert result["payload"]["messages"][-2]["content"].startswith("引用原文")
    req.pinned = ["m14"]
    assert "m14" in [x["id"] for x in ContextBuilder(lib, doc, req).items]


def test_model_request_and_secret(client, monkeypatch):
    lib = client.get("/api/state").json()["lib"]
    lib["models"][1]["base"] = "http://localhost:9001/v1"
    assert client.put(
        "/api/library", json={"lib": lib, "secrets": {"env": "private-test"}}
    ).is_success
    assert "private-test" not in client.get("/api/state").text
    sent = []

    class Stream:
        status_code = 200

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            pass

        async def aiter_lines(self):
            yield 'data: {"choices":[{"delta":{"content":"answer"}}]}'
            yield "data: [DONE]"

    def stream(self, method, url, headers, json):
        assert headers["Authorization"] == "Bearer private-test"
        assert url.endswith("/v1/chat/completions")
        sent.append(json)
        return Stream()

    monkeypatch.setattr(providers.httpx.AsyncClient, "stream", stream)
    req = {
        "conversation": "demo0",
        "parent": "m3",
        "prompt": "P",
        "disabled": ["m1"],
        "model": "env",
    }
    preview = client.post("/api/preview", json=req).json()
    response = client.post("/api/generate", json=req)
    assert "answer" in response.text and "done" in response.text
    assert sent == [preview["payload"]]
    assert "Attention Is All You Need" not in json.dumps(sent)
    req["prompt"] = "中" * 140000
    assert client.post("/api/generate", json=req).status_code == 400
    assert len(sent) == 1


def test_mock_stream(client):
    response = client.post(
        "/api/generate", json={"conversation": "demo0", "prompt": "BERT"}
    )
    assert response.headers["content-type"].startswith("text/event-stream")
    assert response.text.count("data: ") >= 4 and "Mock" in response.text
    assert "done" in response.text


@pytest.mark.parametrize(
    "mode,expected",
    [
        ("ok", "本地回复"),
        ("unauthorized", "API Key 无效"),
        ("missing", "模型或接口不存在"),
        ("interrupted", "流式连接中断"),
    ],
)
def test_compatible_http(client, mode, expected, monkeypatch):
    from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
    from threading import Thread

    captured = []

    class Handler(BaseHTTPRequestHandler):
        def do_POST(self):
            captured.append(
                (
                    self.path,
                    json.loads(self.rfile.read(int(self.headers["Content-Length"]))),
                )
            )
            self.send_response({"unauthorized": 401, "missing": 404}.get(mode, 200))
            self.send_header("Content-Type", "text/event-stream")
            self.end_headers()
            if mode in ("ok", "interrupted"):
                self.wfile.write(
                    'data: {"choices":[{"delta":{"content":"本地回复"}}]}\n\n'.encode()
                )
                if mode == "ok":
                    self.wfile.write(b"data: [DONE]\n\n")

    monkeypatch.setenv("NO_PROXY", "127.0.0.1")
    with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            lib = client.get("/api/state").json()["lib"]
            lib["models"][1]["base"] = f"http://127.0.0.1:{server.server_port}/v1"
            client.put("/api/library", json={"lib": lib})
            req = {
                "conversation": "demo0",
                "parent": "m3",
                "prompt": "你好",
                "disabled": ["m1"],
                "model": "env",
            }
            preview = client.post("/api/preview", json=req).json()
            response = client.post("/api/generate", json=req)
            assert expected in response.text
            assert captured == [("/v1/chat/completions", preview["payload"])]
        finally:
            server.shutdown()
            thread.join()


def test_share(client, monkeypatch):
    from app import share
    import httpx

    for url in [
        "https://chatgpt.com/c/private",
        "https://chatgpt.com.example/share/123456",
    ]:
        assert client.post("/api/import/share", json={"url": url}).status_code == 400

    def respond(req):
        assert str(req.url) == "https://chatgpt.com/share/123456"
        return httpx.Response(
            200,
            text='<title>测试</title><div data-message-author-role="user">问题</div><div data-message-author-role="assistant"><h2>答案</h2><p>内容</p><button>复制</button></div>',
        )

    factory = httpx.AsyncClient
    monkeypatch.setattr(
        share.httpx,
        "AsyncClient",
        lambda **kwargs: factory(transport=httpx.MockTransport(respond), **kwargs),
    )
    result = client.post(
        "/api/import/share", json={"url": "https://chatgpt.com/share/123456?x=1"}
    ).json()
    assert result["messages"][1]["text"].strip() == "## 答案\n\n内容"


def test_embedded_share():
    from app.share import Snapshot

    expected = [{"role": "user", "text": "问题"}, {"role": "assistant", "text": "## 回答"}]
    parser = Snapshot()
    parser.feed(
        '<title>标题</title><script id="octane-conversation-transcript" type="application/json">'
        + json.dumps({"rows": [{"frame": m} for m in expected]})
        + "</script>"
    )
    assert parser.result() == {"title": "标题", "messages": expected}
    parser.feed(
        '<script id="__WEB_MOBILE_DATA__" type="application/json">'
        + json.dumps(
            {
                "sessionId": "private",
                "conversation": {
                    "title": "原文",
                    "messages": [
                        {
                            "role": m["role"],
                            "content": m["text"],
                            "renderedHtml": "ignored",
                        }
                        for m in expected
                    ],
                },
            }
        )
        + "</script>"
    )
    assert parser.result() == {"title": "原文", "messages": expected}

@pytest.mark.parametrize("template", ["{}", "{}\u200b", "{}。", "[链接]({})\xa0", "<{}>", "{}?x=1"])
def test_pasted_link(client, monkeypatch, template):
    from app import share
    import httpx

    url = "https://chatgpt.com/share/12345678-abcd-1234-5678-abcdef123456"
    def respond(req):
        assert str(req.url) == url
        return httpx.Response(200, text='<div data-message-author-role="user">问题</div><div data-message-author-role="assistant">答案</div>')

    factory = httpx.AsyncClient
    monkeypatch.setattr(share.httpx, "AsyncClient", lambda **kwargs: factory(transport=httpx.MockTransport(respond), **kwargs))
    assert client.post("/api/import/share", json={"url": template.format(url)}).status_code == 200


def test_sync_metadata(client):
    doc = client.get("/api/state").json()["docs"][0]
    doc["share"] = {"url": "https://chatgpt.com/share/abc123", "count": 4, "digest": "a"*64}
    doc["branches"]["main"]["note"] = "一个备注"
    assert client.put("/api/conversation", json=doc).status_code == 200
    saved = client.get("/api/state").json()["docs"][0]
    assert saved["share"] == doc["share"]
    assert saved["branches"]["main"]["note"] == "一个备注"
    saved["share"]["url"] = "https://example.org/share/abc123"
    assert client.put("/api/conversation", json=saved).status_code == 422
