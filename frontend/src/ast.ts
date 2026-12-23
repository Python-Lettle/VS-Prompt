import { parseBrackets } from './bracketMath'
import { unified } from 'unified'
import parse from 'remark-parse'
import gfm from 'remark-gfm'
import math from 'remark-math'
import { toString } from 'mdast-util-to-string'
import type { RootContent } from 'mdast'
import type { Message, Doc } from './domain'

const parser = unified().use(parse).use(gfm).use(math)
export const parseMarkdown = (raw: string) => parseBrackets(raw, (s) => parser.parse(s))
export type Block = {
  id: string
  node: RootContent
  start: number
  end: number
  label: string
  depth: number
  kids: Block[]
}
export function tree(raw: string, id: string) {
  function group(nodes: RootContent[]) {
    const root: Block[] = []
    const stack: Block[] = []
    for (const n of nodes) {
      const start = n.position!.start.offset!,
        end = n.position!.end.offset!
      const depth = n.type === 'heading' ? n.depth : 0
      if (depth) while (stack.length && stack.at(-1)!.depth >= depth) stack.pop()
      const kids =
        n.type === 'list' || n.type === 'listItem' || n.type === 'blockquote'
          ? group(n.children)
          : []
      const b: Block = {
        id: id + '-' + (n.type === 'heading' ? 'h' : n.type === 'paragraph' ? 'p' : n.type) + start,
        node: n,
        start,
        end,
        label: toString(n),
        depth,
        kids,
      }
      const parent = stack.at(-1)
      if (parent) parent.kids.push(b)
      else root.push(b)
      for (const ancestor of stack) ancestor.end = end
      if (depth) stack.push(b)
    }
    return root
  }
  return group(parseMarkdown(raw).root.children)
}
const cache = new WeakMap<Message, Block[]>()
export function blocks(m: Message) {
  if (!cache.has(m)) cache.set(m, tree(m.raw_markdown, m.id))
  return cache.get(m)!
}
export function flat(bs: Block[]): Block[] {
  return bs.flatMap((b) => [b, ...flat(b.kids)])
}
export function levels(c: Doc, ms: Message[], level: number, only = false) {
  const folds = { ...c.folds }
  for (const m of ms) {
    folds[m.id] = false
    const tree = flat(blocks(m))
    for (const b of tree) folds[b.id] = level === 0 ? false : !!b.depth && b.depth >= level
    folds[m.id + ':titles'] = only && level > 0 && tree.some((b) => b.depth > 0)
    for (const b of tree)
      if (
        b.depth &&
        only &&
        level > 0 &&
        !b.kids.some((child) => child.depth > 0 && child.depth <= level)
      )
        folds[b.id] = true
  }
  return folds
}
export function ancestors(bs: Block[], id: string): string[] {
  for (const b of bs) {
    if (b.id === id) return [id]
    const sub = ancestors(b.kids, id)
    if (sub.length) return [b.id, ...sub]
  }
  return []
}
