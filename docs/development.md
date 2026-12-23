# 开发与验收

先按根目录 README 安装依赖。下列命令从根目录执行，Python 环境须已激活。

```sh
(cd backend && python -m pytest -q)
cd frontend
npm run lint
npm test
npm run build
npx playwright install chromium
npm run e2e
```

Playwright 在 macOS 有 Chrome 时使用本机 Chrome，其他环境使用 Chromium。可用 PW_CHANNEL 改用其他已安装通道。默认优先选择项目 .venv312，否则使用 PATH 中的 python，也可以通过 PYTHON 指定解释器绝对路径。运行时需要空闲的 8199、5199 本地端口。临时 SQLite 文件位于操作系统临时目录。测试不会修改默认演示库。

## 现场演示顺序

1. 打开 Transformer 架构详解。先收起编码器，再收起整体架构，展开父级检查子级状态。点击右侧“输入与表征”观察自动展开。
2. 在大纲中选择“Python 实现”，复制代码并折叠。选中正文中的文字，点击追问，输入“BERT 有什么不同”。等待 Mock 预设回复，在上下文中确认主路径未改变。
3. 在回复工具栏选择创建分支，输入新名称并发送一个问题。切到图谱，拖动画布或缩放，单击预览，双击原有分支的问题回到对应位置。
4. 打开上下文，取消一条历史消息，检查预览。切换到阅读，向下滚动长回答，确认问题固定在顶部。按 → 阅读下一轮，按 ← 返回原位置，点击目录中的提问翻页，再点击小箭头展开章节并定位。通过资源管理器打开另一会话，确认仍处于阅读模式。使用字体按钮调整行距和主题。选中文字批注，回到对话的书签面板定位。
5. 用标题栏导出菜单保存 JSON。资源管理器的导入按钮会把它恢复为一份新的会话。

## 排错

- 界面提示加载失败时检查 8000 的 /api/state 和 Vite 代理目标。后端启动目录决定默认 SQLite 的位置。
- 真实模型失败时先确认地址以兼容服务的 API 根路径结尾，确认请求包含服务支持的 model、temperature、max_tokens 和 stream。连接测试会发送 Hi。
- 修改 .env 后需重启后端。已有数据库保留界面中已保存的 URL 和模型名。Docker 里的 localhost 指容器自身，访问宿主机模型时需要使用容器可访问的地址。
- Docker Hub 认证超时发生在应用构建之前。网络恢复后重新执行 docker compose up --build 即可。本地双进程运行无需镜像。
