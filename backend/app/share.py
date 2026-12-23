"""Read public ChatGPT snapshots without cookies or script execution."""
import json
import re
from html.parser import HTMLParser

import httpx
from fastapi import HTTPException
from pydantic import BaseModel


class ShareRequest(BaseModel):
    url: str


class Snapshot(HTMLParser):
    def __init__(self):
        super().__init__()
        self.stack = []
        self.messages = []
        self.title = ""
        self.next_data = ""
        self.embedded = {}

    def handle_starttag(self, tag, attrs):
        attr = dict(attrs)
        if tag == "br":
            self.add("\n")
        if (
            tag
            in "br hr img input meta link source wbr area base col embed param track".split()
        ):
            return
        mode = self.stack[-1][1] if self.stack else ""
        role = attr.get("data-message-author-role")
        if tag == "script" and attr.get("id") == "__NEXT_DATA__":
            mode = "json"
        elif tag == "script" and attr.get("id") in (
            "__WEB_MOBILE_DATA__",
            "octane-conversation-transcript",
        ):
            mode = attr["id"]
            self.embedded[mode] = ""
        elif (
            tag in ("button", "svg", "style", "script", "noscript")
            or attr.get("aria-hidden") == "true"
        ):
            mode = "skip"
        elif tag == "title":
            mode = "title"
        elif role in ("user", "assistant"):
            self.messages.append({"role": role, "text": ""})
            mode = "message"
        self.stack.append((tag, mode))
        if tag in ("h1", "h2", "h3", "h4", "h5", "h6"):
            self.add("\n" + "#" * int(tag[1]) + " ")
        elif tag == "li":
            self.add("\n- ")
        elif tag == "pre":
            self.add("\n```\n")

    def add(self, text):
        if self.stack and self.stack[-1][1] == "message":
            self.messages[-1]["text"] += text

    def handle_endtag(self, tag):
        if tag == "pre":
            self.add("\n```\n")
        elif tag in ("p", "h1", "h2", "h3", "h4", "h5", "h6"):
            self.add("\n\n")
        elif tag == "div":
            self.add("\n")
        if self.stack and self.stack[-1][0] == tag:
            self.stack.pop()

    def handle_data(self, text):
        mode = self.stack[-1][1] if self.stack else ""
        if mode == "title":
            self.title += text
        elif mode == "json":
            self.next_data += text
        elif mode in self.embedded:
            self.embedded[mode] += text
        else:
            self.add(text)

    def result(self):
        # Prefer original Markdown over rendered HTML. Never forward session data.
        for key in ("__WEB_MOBILE_DATA__", "octane-conversation-transcript"):
            if key not in self.embedded:
                continue
            try:
                payload = json.loads(self.embedded[key])
                title = self.title.strip()
                if key == "__WEB_MOBILE_DATA__":
                    conversation = (
                        payload.get("conversation") or payload["conversationState"]
                    )
                    title = conversation.get("title") or title
                    entries = conversation["messages"]
                else:
                    entries = [
                        row["frame"] for row in payload["rows"] if row.get("frame")
                    ]
                messages = []
                for entry in entries:
                    role = entry.get("role")
                    text = entry.get("content") or entry.get("text")
                    if (
                        role in ("user", "assistant")
                        and isinstance(text, str)
                        and text.strip()
                    ):
                        messages.append({"role": role, "text": text})
                if {m["role"] for m in messages} == {"user", "assistant"}:
                    return {"title": title, "messages": messages}
            except (KeyError, ValueError, TypeError, AttributeError):
                continue
        if self.next_data:
            try:
                data = json.loads(self.next_data)["props"]["pageProps"][
                    "serverResponse"
                ]["data"]
                if data.get("mapping"):
                    return data
                if data.get("linear_conversation"):
                    return {
                        "title": data.get("title"),
                        "messages": [
                            n["message"]
                            for n in data["linear_conversation"]
                            if n.get("message")
                        ],
                    }
            except (KeyError, ValueError, TypeError, AttributeError):
                pass
        return {"title": self.title.strip(), "messages": self.messages}


async def fetch_share(req: ShareRequest):
    url = re.sub(r"[\u200b-\u200f\u2060\ufeff]", "", req.url).strip()
    markdown = re.fullmatch(r"\[[^\]\n]*\]\((https://[^\s)]+)\)", url, re.I)
    if markdown:
        url = markdown[1]
    url = url.lstrip("<“（(「`\"'").rstrip(">”）)」`\"'。，、！？；,.!;")
    match = re.fullmatch(
        r"https://(?:(?:www\.)?chatgpt\.com|chat\.openai\.com)/share/([a-zA-Z0-9_-]{6,100})/?(?:[?#].*)?",
        url,
        re.I | re.ASCII,
    )
    if not match:
        if re.match(r"https://(?:www\.)?chatgpt\.com/c/", url, re.I):
            raise HTTPException(400, "这是私人对话地址。请在 ChatGPT 点击「分享」并复制公开链接，或粘贴对话正文。")
        raise HTTPException(400, "未识别分享地址。请单独粘贴完整的 https://chatgpt.com/share/… 链接。")
    try:
        async with httpx.AsyncClient(timeout=15, follow_redirects=False) as client:
            async with client.stream(
                "GET",
                "https://chatgpt.com/share/" + match[1],
                headers={
                    "Accept": "text/html,application/xhtml+xml",
                    "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36",
                },
            ) as r:
                r.raise_for_status()
                body = bytearray()
                async for chunk in r.aiter_bytes():
                    body.extend(chunk)
                    if len(body) > 10_000_000:
                        raise HTTPException(413, "分享页过大，请改用文件导入")
        parser = Snapshot()
        parser.feed(body.decode("utf-8", "replace"))
        data = parser.result()
        if data.get("mapping") or data.get("messages"):
            return data
    except httpx.HTTPStatusError as exc:
        raise HTTPException(
            502, f"分享页返回 HTTP {exc.response.status_code}，请检查链接是否仍可公开访问。"
        ) from exc
    except httpx.HTTPError as exc:
        raise HTTPException(502, "后端无法连接 ChatGPT，请检查网络或 HTTPS_PROXY 设置。") from exc
    raise HTTPException(422, "无法读取公开分享页。链接可能失效或需要浏览器加载，请改用粘贴正文或导出文件。")
