import { path, type Doc } from './domain'

type Point = {
  x: number
  y: number
  branch: string
  fork?: string
  page: number
  text: string
  active: boolean
}
export const width = 196,
  height = 76
// Build a prefix tree by message ID. A terminal is separate from the message
// so named branches may share a head or stop before another branch ends.
export function readingMap(c: Doc) {
  type Prefix = {
    children: Map<string, Prefix>
    ends: string[]
    branch: string
    page: number
    mid: string
  }
  const root: Prefix = { children: new Map(), ends: [], branch: c.active, page: 0, mid: '' }
  for (const [id, b] of Object.entries(c.branches)) {
    if (!b.head) continue
    let node = root,
      page = 0,
      prev = ''
    for (const m of path(c, b.head)) {
      if (m.role === 'user' || prev !== 'user') page++
      prev = m.role
      let next = node.children.get(m.id)
      if (!next) {
        next = { children: new Map(), ends: [], branch: id, page, mid: m.id }
        node.children.set(m.id, next)
      }
      if (id === c.active) next.branch = id
      node = next
    }
    node.ends.push(id)
  }
  const points: Point[] = []
  const links: { from: Point; to: Point }[] = []
  let row = 0
  function place(node: Prefix, x: number): Point {
    const first = node.mid
    while (!node.ends.length && node.children.size === 1)
      node = node.children.values().next().value!
    function leaf(branch: string): Point {
      const point = {
        branch,
        x,
        y: row++ * (height + 14),
        page: node.page,
        active: branch === c.active,
        text: c.messages[first || node.mid]?.raw_markdown ?? '',
      }
      points.push(point)
      return point
    }
    if (!node.children.size && node.ends.length === 1) return leaf(node.ends[0])
    const message = c.messages[node.mid]
    const question =
      message?.role === 'assistant' && message.parent_id ? c.messages[message.parent_id] : message
    const fork: Point = {
      branch: node.branch,
      x,
      y: 0,
      page: node.page,
      active: node.branch === c.active,
      fork: node.mid,
      text: question?.raw_markdown ?? '会话起点',
    }
    points.push(fork)
    x += width + 48
    const children = [
      ...node.ends.map(leaf),
      ...Array.from(node.children.values(), (n) => place(n, x)),
    ]
    fork.y = (children[0].y + children[children.length - 1].y) / 2
    for (const child of children) links.push({ from: fork, to: child })
    return fork
  }
  if (root.children.size) place(root, 0)
  return {
    points,
    links,
    w: points.reduce((n, p) => Math.max(n, p.x + width), 0),
    h: Math.max(height, row * (height + 14) - 14),
  }
}
