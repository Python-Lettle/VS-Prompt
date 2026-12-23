# 本地数据设计

SQLite 中 library 表的单例保存工作区、文件夹、模板和不含密钥的模型配置。conversation 每行是一个有版本号的会话聚合，JSON 文档内按 ID 索引消息和分支。以一次事务提交一组互相依赖的节点、引用和分支头，避免单用户编辑半写入。消息从 head 沿 parent_id 回溯后反转得到当前路径。普通分叉共享祖先，重生成从原答案的父节点开始。内嵌分支另记 anchor，主路径不回溯子节点。消息 refs 中的 target 为所在消息，source、block、text、start、end 记录来源。原文只在生成期间追加，结束后保持不变。

MessageBlock 从原始 Markdown 按需派生，以消息 ID 和 UTF-16 起始偏移及节点类型定位。FoldState、Bookmark 和 Annotation 以该地址随会话导出。UserPreference、ContextSelection、草稿与阅读位置保存在本机浏览器。密钥只来自环境变量或进程内存。

## 分享同步和分支编辑

会话 JSON 增加可空的 `share`。其中 `url` 是去掉查询参数的公开地址，`count` 是最近一次已接收的远端文字消息数，`digest` 是对角色及规范化正文序列计算的 SHA-256 摘要。分支 JSON 增加默认空字符串的 `note`。旧记录自动使用默认值，无需修改 SQLite 表结构。

同步复用 POST /api/import/share 与 PUT /api/conversation。前端核对远端历史前缀后，同时提交新消息、主分支末端与快照记录。SQLite 版本检查失败不会在前端提交结构修改。分支管理共用这条写入路径。
