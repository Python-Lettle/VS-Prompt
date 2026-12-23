export type Ref = {
  source: string
  block: string
  text: string
  start: number
  end: number
  kind: string
}
export type Mark = Ref & { id: string; note: string }
export type Message = {
  id: string
  parent_id: string | null
  role: 'user' | 'assistant'
  raw_markdown: string
  model: string
  status: string
  created_at: string
  updated_at: string
  metadata: Record<string, unknown>
  refs: Ref[]
  star: boolean
}
export type Branch = { note?: string; name: string; head: string | null; anchor: Ref | null }
export type Doc = {
  share?: { url: string; count: number; digest: string } | null
  id: string
  title: string
  workspace: string
  folder: string
  star: boolean
  active: string
  messages: Record<string, Message>
  branches: Record<string, Branch>
  folds: Record<string, boolean>
  marks: Mark[]
  rev: number
}
export type Item = { id: string; name: string; parent: string; text: string }
export type Model = {
  id: string
  name: string
  base: string
  model: string
  temperature: number
  limit: number
  window: number
  system: string
}
export type Library = { spaces: Item[]; folders: Item[]; templates: Item[]; models: Model[] }
export type View = 'chat' | 'graph' | 'book'
export const uid = () => crypto.randomUUID()
export function path(c: Doc, head = c.branches[c.active].head) {
  const list: Message[] = []
  while (head) {
    const m: Message = c.messages[head]
    list.push(m)
    head = m.parent_id
  }
  return list.reverse()
}
export function fork(c: Doc, parent: string | null, name: string, anchor: Ref | null = null) {
  const id = uid()
  return { ...c, active: id, branches: { ...c.branches, [id]: { name, head: parent, anchor } } }
}
export function message(
  role: Message['role'],
  parent_id: string | null,
  raw_markdown: string,
  refs: Ref[] = [],
  model = '',
): Message {
  const now = new Date().toISOString()
  return {
    id: uid(),
    role,
    parent_id,
    raw_markdown,
    model,
    refs,
    status: role === 'user' ? 'done' : 'streaming',
    star: false,
    metadata: {},
    created_at: now,
    updated_at: now,
  }
}
export function refOf(m: Message, block = '', start = 0, end = m.raw_markdown.length): Ref {
  return { source: m.id, block, start, end, text: m.raw_markdown.slice(start, end), kind: 'quote' }
}
export function route(c: Doc, id: string) {
  return (
    [c.active, ...Object.keys(c.branches)].find((b) =>
      path(c, c.branches[b].head).some((m) => m.id === id),
    ) || 'main'
  )
}
export function prune(c: Doc, id: string) {
  const branches = { ...c.branches }
  delete branches[id]
  const keep = new Set(Object.values(branches).flatMap((b) => path(c, b.head).map((m) => m.id)))
  return {
    ...c,
    branches,
    active: 'main',
    messages: Object.fromEntries(Object.entries(c.messages).filter(([k]) => keep.has(k))),
    marks: c.marks.filter((m) => keep.has(m.source)),
  }
}

// Group only adjacent messages on the selected path. Never pair a reply across a fork.
export type ReadingTurn = { id: string; question?: Message; answer?: Message }
export function readingTurns(messages: Message[]) {
  const turns: ReadingTurn[] = []
  for (const m of messages) {
    const last = turns.at(-1)
    if (m.role === 'user') turns.push({ id: m.id, question: m })
    else if (last?.question && last.question.id === m.parent_id && !last.answer) last.answer = m
    else turns.push({ id: m.id, answer: m })
  }
  return turns
}

export function turnFor(turns: ReadingTurn[], anchor: string) {
  return turns.find(
    (t) =>
      t.id === anchor ||
      t.answer?.id === anchor ||
      (t.answer && anchor.startsWith(t.answer.id + '-')),
  )
}

// Compare message IDs, not turn titles: regenerated answers share the same prompt.
export function readingBranches(c: Doc) {
  const current = path(c)
  const turns = readingTurns(current)
  const page = new Map<string, number>()
  turns.forEach((t, i) => {
    if (t.question) page.set(t.question.id, i)
    if (t.answer) page.set(t.answer.id, i)
  })
  return Object.entries(c.branches).flatMap(([id, b]) => {
    if (id === c.active || !b.head) return []
    const other = path(c, b.head)
    let shared = 0
    while (shared < other.length && current[shared]?.id === other[shared].id) shared++
    const first = other[shared] ?? other[other.length - 1]
    const origin = shared ? page.get(other[shared - 1].id)! : 0
    const pages = readingTurns(other)
    const entry = pages.find((t) => t.answer?.id === first.id || t.question?.id === first.id)!
    return [
      {
        id,
        name: b.name,
        origin,
        entry: entry.id,
        preview: first.raw_markdown,
        pages,
        kind:
          shared === other.length
            ? '止于此页'
            : b.anchor
              ? '段落追问'
              : first.role === 'assistant'
                ? '另一版回答'
                : '后续提问',
      },
    ]
  })
}
