import { path, uid, type Doc } from './domain'

// Inline threads must stay attached to their quoted paragraph. Moving their
// source together with the whole subtree still preserves that invariant.
export function moveOptions(c: Doc, id: string) {
  const node = c.messages[id]
  if (!node?.parent_id) throw Error('根节点没有上级，请选择后续消息')
  const children = new Map<string, string[]>()
  for (const m of Object.values(c.messages)) {
    if (!m.parent_id) continue
    if (!children.has(m.parent_id)) children.set(m.parent_id, [])
    children.get(m.parent_id)!.push(m.id)
  }
  const subtree = new Set([id])
  for (const key of subtree) for (const child of children.get(key) ?? []) subtree.add(child)
  const inline = new Set<string>()
  for (const branch of Object.values(c.branches)) {
    if (!branch.anchor) continue
    for (const m of path(c, branch.head).reverse()) {
      if (m.id === branch.anchor.source) break
      inline.add(m.id)
    }
  }
  if (inline.has(id)) throw Error('内嵌追问需跟随引用来源移动，请选择来源消息')
  const parents = Object.values(c.messages).filter(
    (m) =>
      m.role !== node.role && m.id !== node.parent_id && !subtree.has(m.id) && !inline.has(m.id),
  )
  return { parents, subtree }
}

export function reparent(c: Doc, id: string, parent: string): Doc {
  if (!moveOptions(c, id).parents.some((m) => m.id === parent))
    throw Error('请选择子树外的其他上级，提问接在回答后，回答接在提问后')
  const node = c.messages[id]
  const old = node.parent_id!
  const messages = {
    ...c.messages,
    [id]: { ...node, parent_id: parent, updated_at: new Date().toISOString() },
  }
  const branches = { ...c.branches }
  const next = { ...c, messages, branches }
  // Branch heads travel with their messages. Preserve the previous path if
  // no ordinary branch reaches the former parent after the move.
  if (
    !Object.values(branches).some((b) => !b.anchor && path(next, b.head).some((m) => m.id === old))
  ) {
    const previous = c.messages[old]
    const topic =
      previous.role === 'user' ? previous : (c.messages[previous.parent_id ?? ''] ?? previous)
    branches[uid()] = {
      head: old,
      anchor: null,
      name: '分支 · ' + topic.raw_markdown.trim().slice(0, 18),
    }
  }
  return next
}
