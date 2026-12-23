import { ArrowRight, Check, X } from 'lucide-react'
import type { Doc, Message } from './domain'
import { Btn } from './ui'

export function RelationEditor({
  c,
  child,
  parent,
  parents,
  count,
  choose,
  apply,
  close,
}: {
  c: Doc
  child: string
  parent: string
  parents: Message[]
  count: number
  choose: (id: string) => void
  apply: () => void
  close: () => void
}) {
  const node = c.messages[child]
  const label = (m: Message) =>
    (m.role === 'user' ? '你' : 'AI') + ' · ' + m.raw_markdown.trim().slice(0, 60)
  return (
    <section className="relationEditor">
      <div className="row">
        <b className="grow">编辑关系</b>
        <Btn icon={X} title="退出编辑" click={close} />
      </div>
      {!node ? (
        <p>点击要移动的节点，再选择新上级。也可从新上级底部拖线到要移动的节点顶部。</p>
      ) : (
        <>
          <label>移动节点（含子树共 {count} 条消息）</label>
          <div className="truncate" title={node.raw_markdown}>
            {label(node)}
          </div>
          <label>原上级</label>
          <div className="truncate">{label(c.messages[node.parent_id!])}</div>
          <label htmlFor="newParent">新上级</label>
          <select id="newParent" value={parent} onChange={(e) => choose(e.target.value)}>
            <option value="">点击高亮节点或在此选择</option>
            {parents.map((m) => (
              <option value={m.id} key={m.id}>
                {label(m)}
              </option>
            ))}
          </select>
          <p>移动会改变后续对话上下文，保留所有消息和已有回复。</p>
          <div className="row">
            <Btn icon={ArrowRight} title="重新选点" click={() => choose(child)}>
              重选
            </Btn>
            <span className="grow" />
            <button className="primary row" disabled={!parent} onClick={apply}>
              <Check size={14} />
              确认移动
            </button>
          </div>
        </>
      )}
    </section>
  )
}
