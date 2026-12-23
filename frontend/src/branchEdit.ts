import { message, path, uid, type Doc, type Message } from './domain'

export type Operation =
  | { type: 'rename'; name: string; note: string }
  | { type: 'create'; head: string | null; name: string }
  | { type: 'promote' | 'delete' | 'detach' }
  | { type: 'insert'; mid: string; role: Message['role']; text: string }
  | { type: 'append'; role: Message['role']; text: string }
  | { type: 'edit' | 'remove' | 'turn' | 'trim'; mid: string; text?: string }

export function editBranch(c: Doc, id: string, op: Operation) {
  const branches = { ...c.branches }
  const b = branches[id]
  if (!b) throw Error('找不到分支')
  const messages = { ...c.messages }
  const next = { ...c, branches, messages }
  const aliases = new Map<string, string>()
  const before = path(c, b.head)
  const other = new Set(
    Object.entries(branches).flatMap(([key, branch]) =>
      key === id ? [] : path(c, branch.head).map((m) => m.id),
    ),
  )
  const now = new Date().toISOString()
  if (op.type === 'rename' || op.type === 'create') {
    if (!op.name.trim()) throw Error('请填写分支名')
    if (op.type === 'create') {
      next.active = uid()
      branches[next.active] = { head: op.head, name: op.name.trim(), anchor: null }
    } else branches[id] = { ...b, name: op.name.trim(), note: op.note.trim() }
  } else if (op.type === 'promote') {
    if (b.anchor) throw Error('请先转为普通分支')
    branches[id] = branches.main
    branches.main = b
    next.active = 'main'
  } else if (op.type === 'detach') {
    branches[id] = { ...b, anchor: null }
  } else if (op.type === 'delete') {
    if (id === 'main') throw Error('请先将另一分支设为主分支')
    delete branches[id]
    if (next.active === id) next.active = 'main'
  } else if (op.type === 'append') {
    if (!op.text.trim()) throw Error('请填写消息正文')
    const item = message(op.role, b.head, op.text, [], '手动录入')
    messages[item.id] = { ...item, status: 'done' }
    branches[id] = { ...b, head: item.id }
  } else if ('mid' in op) {
    const index = before.findIndex((m) => m.id === op.mid)
    if (index < 0) throw Error('消息已变化，请重新选择')
    if (b.anchor && index <= before.findIndex((m) => m.id === b.anchor?.source))
      throw Error('该消息属于追问的来源路径，请先转为普通分支')
    if (op.type === 'edit' && !op.text?.trim()) throw Error('消息不能为空')
    const skip =
      op.type === 'turn' && before[index].role === 'user' && before[index + 1]?.role === 'assistant'
        ? 2
        : 1
    let head = before[index - 1]?.id ?? null
    if (op.type === 'insert') {
      if (!op.text.trim()) throw Error('消息不能为空')
      const item = message(op.role, op.mid, op.text, [], '手动录入')
      messages[item.id] = { ...item, status: 'done' }
      head = item.id
    }
    const rest =
      op.type === 'trim' ? [before[index]] : before.slice(index + (op.type === 'edit' ? 0 : skip))
    // Copy shared nodes only when the edit would change another branch's content or ancestry.
    for (const m of rest) {
      const edited = op.type === 'edit' && m.id === op.mid
      if (edited || m.parent_id !== head) {
        const key = other.has(m.id) ? uid() : m.id
        aliases.set(m.id, key)
        messages[key] = {
          ...m,
          id: key,
          parent_id: head,
          raw_markdown: edited ? op.text! : m.raw_markdown,
          updated_at: now,
        }
        head = key
      } else head = m.id
    }
    if (b.anchor && (!head || head === b.anchor.source))
      throw Error('请直接删除该追问分支，或先转为普通分支')
    branches[id] = { ...b, head }
  }
  const kept = new Set(branches[id] ? path(next, branches[id].head).map((m) => m.id) : [])
  if (op.type !== 'promote') {
    for (const m of before) if (!other.has(m.id) && !kept.has(m.id)) delete messages[m.id]
  }
  const changed = op.type === 'edit' ? aliases.get(op.mid) : undefined
  next.marks = c.marks.filter((m) => messages[m.source] && m.source !== changed)
  next.folds = { ...c.folds }
  for (const m of before) {
    if (messages[m.id] && m.id !== changed) continue
    for (const k of Object.keys(next.folds))
      if (k === m.id || k.startsWith(m.id + '-') || k === m.id + ':titles') delete next.folds[k]
  }
  for (const m of Object.values(messages)) {
    if (m.refs.some((r) => !messages[r.source])) {
      messages[m.id] = { ...m, refs: m.refs.filter((r) => messages[r.source]) }
    }
  }
  return next
}
