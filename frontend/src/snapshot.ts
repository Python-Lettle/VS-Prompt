import { path, type Doc, type Message } from './domain'
import { importUrl } from './transcript'

export function publicLink(text: string) {
  const url = importUrl(text)
  if (!url || !/^https:\/\/chatgpt\.com\/share\/[a-zA-Z0-9_-]{6,100}$/.test(url))
    throw Error('请粘贴 ChatGPT 公开分享链接 https://chatgpt.com/share/…')
  return url
}
const normalized = (m: Message) => m.raw_markdown.replace(/\r\n?/g, '\n').trim()
async function digest(ms: Message[]) {
  const data = JSON.stringify(ms.map((m) => [m.role, normalized(m)]))
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(data))
  return Array.from(new Uint8Array(bytes), (x) => x.toString(16).padStart(2, '0')).join('')
}
export async function source(url: string, ms: Message[]) {
  return { url: publicLink(url), count: ms.length, digest: await digest(ms) }
}
function common(a: Message[], b: Message[]) {
  let i = 0
  while (a[i] && b[i] && a[i].role === b[i].role && normalized(a[i]) === normalized(b[i])) i++
  return i
}
export async function syncPlan(c: Doc, remote: Doc, url: string) {
  const ms = path(remote)
  const main = path(c, c.branches.main.head)
  let count = main.length
  if (c.share) {
    count = c.share.count
    if (ms.length < count) throw Error('分享内容比上次短，未修改本地对话。请更新完整分享。')
    if ((await digest(ms.slice(0, count))) !== c.share.digest)
      throw Error('分享历史与上次同步不一致。请核对链接，或将不同版本单独导入。')
  } else {
    // Older imports stored their messages in insertion order, even after reparenting.
    const original = Object.values(c.messages)
    if (main.length >= 2 && common(main, ms) === main.length) {
      count = Math.max(main.length, common(original, ms))
    } else if (original.length >= 2 && common(original, ms) === original.length)
      count = original.length
    else throw Error('无法匹配原对话。请使用包含完整历史的分享链接，或单独导入。')
  }
  const share = await source(url, ms)
  const added = ms.slice(Math.max(count, common(main, ms)))
  const messages = { ...c.messages }
  let head = c.branches.main.head
  for (const m of added) {
    messages[m.id] = { ...m, parent_id: head }
    head = m.id
  }
  const branches = { ...c.branches, main: { ...c.branches.main, head } }
  return { next: { ...c, share, messages, branches }, added }
}
