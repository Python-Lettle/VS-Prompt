from pathlib import Path
from datetime import datetime, timedelta, timezone
from .domain import Conversation, Message, Library, Item, Reference, Branch, Mark

examples = [
    (
        "Transformer 架构详解",
        "请详细讲解 Transformer 的整体架构和核心原理，包括各个模块的作用。",
        Path(__file__).with_name("transformer.md").read_text(),
    ),
    (
        "BERT 与 GPT 的区别",
        "为什么两者预训练目标不同？",
        "遮蔽语言模型可以利用左右两侧的词还原缺失位置，适合提取整句表示。自回归训练只看前缀，直接对应逐词生成。\n\n# 如何选型\n\n语义检索可以先评估双向编码器的召回率，开放问答则需要考察生成质量和事实一致性。",
    ),
    (
        "Attention 计算复杂度",
        "序列翻倍会发生什么？",
        "对于宽度固定的稠密注意力，得分矩阵从 $n^2$ 增长到 $4n^2$，逐位置前馈计算只翻倍。\n\n# 实验设计\n\n固定批次和数据类型，预热后分别测量不同长度下的峰值显存与耗时。",
    ),
    (
        "扩散模型的数学原理",
        "能直接采样任意时刻的噪声图吗？",
        r"令 $\bar\alpha_t$ 为各步信号保留系数的连乘，则 $x_t=\sqrt{\bar\alpha_t}x_0+\sqrt{1-\bar\alpha_t}\epsilon$。训练时可以随机挑选时间步，无需模拟整个加噪轨迹。",
    ),
    (
        "HE 与 Masson 双模态特征融合",
        "如何比较早期和晚期融合？",
        "先按病例划分数据，再在同一分割下比较单模态基线、配准后特征拼接与预测概率融合。单独报告低配准质量子集上的变化，区分互补信息和空间错位的影响。",
    ),
    (
        "WSI 与多实例学习",
        "只有切片标签如何训练？",
        "把每张切片看作一个包，组织区域的小块是实例。共享编码器负责提取表示，注意力池化将实例压缩成包向量。验证时要按病例隔离，避免同一病例的相邻切片跨集合。",
    ),
    (
        "正交 Procrustes 对齐",
        "如何对齐两组配对向量？",
        r"对中心化后的矩阵计算 $X^\top Y=U\Sigma V^\top$，则最小化 $\|XR-Y\|_F$ 的正交变换可取 $R=UV^\top$。若只允许旋转，还需修正行列式符号。",
    ),
    (
        "React 状态管理方案",
        "哪些状态适合放入 Zustand？",
        "跨视图共享的实体与当前选区适合集中保存。输入法组合状态和临时悬停留在组件内部，组件只订阅关心的字段，减少每次按键触发的渲染。",
    ),
    (
        "FastAPI 项目架构",
        "怎样划分路由与服务层？",
        "路由校验参数并将业务错误映射到状态码。服务层接收已校验的数据和仓库，通过事务提交关联修改。测试时注入临时数据库验证回滚。",
    ),
    (
        "Docker 部署指南",
        "如何持久化 SQLite？",
        "将数据库所在目录挂载为命名卷，确保日志文件与主文件处在同一个可写目录。升级前先制作一致性备份，并在临时实例中执行恢复演练。",
    ),
]
extra = [
    (
        "为什么 Attention 要除以根号 d？",
        "## 方差分析\n\n若分量独立、零均值且单位方差，点积相当于累加多个独立乘积，方差约为头维度。缩放后标准差约为一，可以减轻 softmax 饱和。",
    ),
    ("多头如何实现并行？", "## 合并投影\n\n把所有头的权重沿输出维拼起来，只需一次大的矩阵乘法。之后重排为批次、头数、长度、维度，使用批量乘法计算注意力。"),
    ("如何防止未来信息泄漏？", "## 因果遮罩\n\n把主对角线上方的分数设为负无穷。检查方式是改变末尾几个词，验证此前位置输出保持不变。"),
    (
        "如何验证缓存实现正确？",
        "## 对照实验\n\n固定随机种子，关闭失活，逐步比较完整前缀和增量推理的最后一行 logits。若从第二步开始偏离，优先检查位置编号与遮罩。",
    ),
]


def seed():
    lib = Library(
        spaces=[
            Item(id=str(i), name=n) for i, n in enumerate(["深度学习", "科研项目", "软件开发"])
        ],
        templates=[
            Item(id="explain", name="深入讲解", text="请从直觉、数学推导和代码实现三个层面解释："),
            Item(id="review", name="论文精读", text="请梳理这篇论文的研究问题、方法、对照实验和局限性："),
        ],
    )
    docs = []
    for i, (title, q, a) in enumerate(examples):
        c = Conversation(
            id=f"demo{i}",
            title=title,
            workspace=str(0 if i < 4 else 1 if i < 7 else 2),
            star=i in [0, 4],
        )

        def pair(b, q, a, ref=None):
            for role, raw in [("user", q), ("assistant", a)]:
                stamp = (
                    datetime.now(timezone.utc).replace(hour=2, minute=24)
                    + timedelta(minutes=len(c.messages))
                ).isoformat()
                m = Message(
                    id=f"m{len(c.messages)}",
                    parent_id=b.head,
                    role=role,
                    raw_markdown=raw,
                    created_at=stamp,
                    model="Mock GPT-4o" if role == "assistant" else "",
                    refs=[ref] if ref and role == "user" else [],
                )
                c.messages[m.id] = m
                b.head = m.id

        pair(c.branches["main"], q, a)
        if not i:
            for question, answer in extra:
                pair(c.branches["main"], question, answer)
            for idx, (name, question, answer, quote) in enumerate(
                [
                    ("工程实现", "如何节省显存？", "分块计算分数并维护在线归一化统计量，避免把整个平方矩阵写入显存。", ""),
                    (
                        "模型演化",
                        "为什么 GPT 只用解码器？",
                        "自回归建模把问题和答案拼成同一条序列，因此不需要额外的编码器输出作为交叉注意力的键值。",
                        "",
                    ),
                    (
                        "编码器语境",
                        "这里的语境能跨句吗？",
                        "只要两句放在同一个可见上下文里，注意力就可以跨句读取。句号本身不会产生遮罩。",
                        "把英文句子",
                    ),
                    (
                        "位置实验",
                        "如何检验顺序敏感性？",
                        "对同一句话交换主语和宾语，在去除和保留位置编码的情况下比较对应词的隐藏表示。",
                        "利用和角公式",
                    ),
                ]
            ):
                ref = None
                if quote:
                    start = a.index(quote)
                    text = a[start:].split("。")[0] + "。"
                    ref = Reference(
                        source="m1",
                        block=f"m1-p{start}",
                        text=text,
                        start=start,
                        end=start + len(text),
                        kind="inline",
                    )
                branch = Branch(head="m1", name=name, anchor=ref)
                pair(branch, question, answer, ref)
                c.branches[f"b{idx}"] = branch
            for name in ["## 3.2", "## 5.1"]:
                c.folds[f"m1-h{a.index(name)}"] = True
            for name in ["## 1.1", "## 2.2"]:
                start = a.index(name)
                text = a[start:].splitlines()[0]
                c.marks.append(
                    Mark(
                        source="m1",
                        block=f"m1-h{start}",
                        text=text,
                        start=start,
                        end=start + len(text),
                        kind="favorite",
                    )
                )
        docs.append(c)
    return lib, docs
