# 本地接口

前端通过同源的 `/api` 调用 FastAPI，开发环境由 Vite 代理，容器环境由 Nginx 代理。开发时可以在 http://127.0.0.1:8000/docs 查看完整的 OpenAPI 与请求结构。本地版没有账号与权限隔离。

| 方法 | 路径 | 行为 |
| --- | --- | --- |
| GET | /api/state | 返回 lib 和 docs。模型配置不含密钥 |
| PUT | /api/library | 保存 spaces、folders、templates、models。可附 secrets，仅更新进程内密钥 |
| PUT | /api/conversation | 写入完整会话并返回新 rev。新建传 rev=0，更新必须使用上次成功返回的版本 |
| DELETE | /api/conversation/{id} | 删除整个会话，界面先确认 |
| POST | /api/preview | 返回 items、total、window、overflow 和 payload |
| POST | /api/generate | 使用相同参数构建 payload，成功后返回 SSE |
| POST | /api/test/{id} | 使用已保存配置请求最多 5 个输出 token 的测试回复，可能产生少量费用 |

## 预览与生成

在默认演示库上分别运行以下命令。生成接口负责计算和传输，直接调用不会把消息添加到历史中，持久化由客户端调用 PUT 完成。

```sh
curl -H 'Content-Type: application/json' -d '{"conversation":"demo0","parent":"m3","model":"mock","prompt":"BERT","disabled":["m1"]}' http://127.0.0.1:8000/api/preview
curl -N -H 'Content-Type: application/json' -d '{"conversation":"demo0","parent":"m3","model":"mock","prompt":"BERT","disabled":["m1"]}' http://127.0.0.1:8000/api/generate
```

`parent` 是本次请求前的最后一条历史消息。`disabled` 可以包含 system、workspace、prompt、消息 ID 和 ref-0 等引用项。`pinned` 保存固定消息 ID。`refs` 引用对象包含 source、block、text、start、end 和 kind。输出上限与估算输入之和超过窗口时返回 HTTP 400，前端保留草稿。

SSE 使用空行分隔 JSON 数据帧。正常序列为若干 `data: {"text":"..."}` 后接 `data: {"done":true}`。错误帧使用 error 字段。客户端取消 fetch 会断开 SSE，后端退出上游流的异步上下文。中断时保留已收到的部分文本。HTTP 409 表示版本冲突，请先导出本地副本再刷新。HTTP 422 表示结构校验未通过。

### POST /api/import/share

提交 JSON 字段 url。仅抓取白名单内的公开分享页，最多 10 MB，不跟随重定向。返回可预览的对话数据，不写入数据库。由前端在确认后通过会话接口保存副本。私人链接返回 400，页面不可读时返回 422。
