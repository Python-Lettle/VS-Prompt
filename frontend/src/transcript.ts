import { message, uid, type Doc, type Message } from './domain'

type Entry = {
  role?: string
  author?: { role: string }
  text?: string
  content?: string | { parts?: unknown[] }
  metadata?: { is_visually_hidden_from_conversation?: boolean; model_slug?: string }
  recipient?: string
}
type Export = {
  title?: string
  current_node?: string
  mapping?: Record<string, { parent?: string; message?: Entry }>
  messages?: Entry[]
}

function transcript(text: string) {
  const entries: Entry[] = []
  let fence = ''
  for (const line of text.split(/\r?\n/)) {
    const code = line.match(/^\s*(`{3,}|~{3,})/)
    if (code) fence = fence === code[1] ? '' : fence || code[1]
    const match =
      !fence &&
      line.match(
        /^(?:#{1,6}\s+)?(?:\*\*)?(你|我|用户|user|you|chatgpt|assistant|助手|ai|gpt)\s*(?:说|said)?\s*[：:](?:\*\*)?\s*(.*)$/i,
      )
    if (match)
      entries.push({
        role: /^(你|我|用户|user|you)$/i.test(match[1]) ? 'user' : 'assistant',
        text: match[2],
      })
    else if (entries.length) entries.at(-1)!.text += '\n' + line
  }
  return { messages: entries }
}
export function parseSource(text: string): Export[] {
  const raw = text.trim()
  if (!/^[{[]/.test(raw)) return [transcript(raw)]
  const data = JSON.parse(raw)
  return Array.isArray(data) ? (data[0]?.role ? [{ messages: data }] : data) : [data]
}
export function convert(source: Export, workspace: string): Doc {
  let entries = source.messages
  if (source.mapping) {
    entries = []
    let id = source.current_node
    const seen = new Set<string>()
    while (id) {
      const node = source.mapping[id]
      if (!node || seen.has(id)) throw Error('对话路径不完整')
      seen.add(id)
      if (node.message) entries.push(node.message)
      id = node.parent
    }
    entries.reverse()
  }
  if (!Array.isArray(entries))
    throw Error('请选择 ChatGPT 导出的 conversations.json，或粘贴带角色标签的对话。')
  const messages: Record<string, Message> = {}
  let head: string | null = null
  let first = ''
  for (const e of entries) {
    const role = e.author?.role ?? e.role
    if (
      (role !== 'user' && role !== 'assistant') ||
      e.metadata?.is_visually_hidden_from_conversation ||
      (e.recipient && e.recipient !== 'all')
    )
      continue
    const text = (
      typeof e.content === 'string'
        ? e.content
        : (e.content?.parts?.filter((x) => typeof x === 'string').join('\n') ?? e.text)
    )?.trim()
    if (!text) continue
    if (role === 'user' && !first) first = text
    const m: Message = message(
      role,
      head,
      text,
      [],
      role === 'assistant' ? e.metadata?.model_slug || 'ChatGPT' : '',
    )
    m.status = 'done'
    messages[m.id] = m
    head = m.id
  }
  if (!first || !Object.values(messages).some((m) => m.role === 'assistant'))
    throw Error('未识别到完整问答，请检查“用户：”和“ChatGPT：”标签。')
  return {
    id: uid(),
    workspace,
    title: source.title || first.slice(0, 48),
    messages,
    branches: { main: { name: '主分支', head, anchor: null } },
    active: 'main',
    marks: [],
    folds: {},
    rev: 0,
    star: false,
    folder: '',
  }
}

// Only treat standalone links as URLs. A transcript may itself quote a share link.
export function importUrl(input: string) {
  const clean = input.replace(/[\u200b-\u200f\u2060\ufeff]/gu, '').trim()
  const link = clean.match(/^\[[^\]\n]*\]\((https?:\/\/[^\s)]+)\)$/i)?.[1] ?? clean
  const url = link.replace(/^[<“（(「`"']/, '').replace(/[>”）)」`"'。，、！？；,.!;]+$/, '')
  if (!/^https?:\/\/\S+$/i.test(url)) return undefined
  const share = url.match(
    /^https:\/\/(?:www\.chatgpt\.com|chatgpt\.com|chat\.openai\.com)\/share\/([a-z0-9_-]{6,100})\/?(?:[?#].*)?$/i,
  )
  return share ? 'https://chatgpt.com/share/' + share[1] : url
}
