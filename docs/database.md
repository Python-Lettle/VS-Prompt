# 本地数据设计

SQLite 中 library 表的单例保存工作区、文件夹、模板和不含密钥的模型配置。conversation 每行是一个有版本号的会话聚合，JSON 文档内按 ID 索引消息和分支。以一次事务提交一组互相依赖的节点、引用和分支头，避免单用户编辑半写入。消息从 head 沿 parent_id 回溯后反转得到当前路径。普通分叉共享祖先，重生成从原答案的父节点开始。内嵌分支另记 anchor，主路径不回溯子节点。消息 refs 中的 target 为所在消息，source、block、text、start、end 记录来源。原文只在生成期间追加，结束后保持不变。

MessageBlock 从原始 Markdown 按需派生，以消息 ID 和 UTF-16 起始偏移及节点类型定位。FoldState、Bookmark 和 Annotation 以该地址随会话导出。UserPreference、ContextSelection、草稿与阅读位置保存在本机浏览器。密钥只来自环境变量或进程内存。
