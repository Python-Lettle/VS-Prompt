import asyncio
import json
import os
import httpx

keys = {}


class MockProvider:
    async def stream(self, model, payload):
        from .seed import examples

        messages = payload["messages"]
        prompt = messages[-1]["content"][:100] if messages else ""
        index = next(
            (
                i
                for i, (title, *_) in enumerate(examples)
                if title.split()[0].lower() in prompt.lower()
            ),
            0,
        )
        content = examples[index][2]
        if not index:
            content = content.split("# 3. 多头")[0]
        answer = f"> Mock 演示 · 收到 {len(messages)} 条上下文消息，以下为预设示例。\n\n" + content
        for i in range(0, len(answer), 18):
            await asyncio.sleep(0.045)
            yield answer[i : i + 18]


class OpenAIProvider:
    async def stream(self, model, payload):
        key = keys.get((model.id, model.base))
        if model.id == "env" and model.base == os.getenv(
            "OPENAI_BASE_URL", "https://api.openai.com/v1"
        ):
            key = key or os.getenv("OPENAI_API_KEY")
        headers = {"Authorization": "Bearer " + key} if key else {}
        async with httpx.AsyncClient(timeout=60) as client:
            async with client.stream(
                "POST",
                model.base.rstrip("/") + "/chat/completions",
                headers=headers,
                json=payload,
            ) as r:
                if r.status_code >= 400:
                    raise RuntimeError(
                        {
                            401: "API Key 无效",
                            403: "访问被拒绝",
                            404: "模型或接口不存在",
                            400: "参数、模型或上下文长度不符合服务要求",
                            429: "请求过于频繁或额度不足",
                        }.get(r.status_code, f"服务错误 {r.status_code}")
                    )
                async for line in r.aiter_lines():
                    if not line.startswith("data:"):
                        continue
                    data = line[5:].strip()
                    if data == "[DONE]":
                        return
                    event = json.loads(data)
                    if "error" in event:
                        raise RuntimeError("服务商返回生成错误")
                    for choice in event.get("choices", [])[:1]:
                        if text := choice.get("delta", {}).get("content"):
                            yield text
                raise RuntimeError("流式连接中断，未收到结束标记")


async def events(model, payload):
    provider = MockProvider() if model.id == "mock" else OpenAIProvider()
    try:
        async for text in provider.stream(model, payload):
            yield {"text": text}
        yield {"done": True}
        return
    except httpx.TimeoutException:
        error = "请求超时"
    except httpx.HTTPError:
        error = "网络异常，请检查 Base URL 和服务状态"
    except RuntimeError as exc:
        error = str(exc)
    except Exception:
        error = "无法解析模型响应或地址无效"
    yield {"error": error}
