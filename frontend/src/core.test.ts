import { expect, it } from 'vitest'
import { tree, flat, ancestors, levels } from './ast'
import { type Doc, message, path, fork, prune, refOf, readingTurns, turnFor } from './domain'
const raw = '# A\n\n## B\n\n### C\n\n- first\n  - sub\n\n```python\n# not heading\n```\n# D'
const m = message('assistant', null, raw)
const c = {
  messages: { [m.id]: m },
  branches: { main: { name: '主分支', head: m.id, anchor: null } },
  active: 'main',
  folds: {},
  marks: [],
} as unknown as Doc
it('keeps heading hierarchy, code, nested list and stable offsets', () => {
  const root = tree(raw, 'x')
  expect(root.map((x) => x.label)).toEqual(['A', 'D'])
  expect(flat(root).filter((x) => x.node.type === 'listItem')).toHaveLength(2)
  expect(flat(root).filter((x) => x.depth)).toHaveLength(4)
  expect(
    flat(tree(raw + '\nhello', 'x'))
      .map((x) => x.id)
      .slice(0, -1),
  ).toEqual(flat(root).map((x) => x.id))
  expect(new Set(flat(root).map((x) => x.id)).size).toBe(flat(root).length)
})
it('reopens ancestors without changing siblings', () => {
  const root = tree(raw, m.id),
    b = root[0].kids[0]
  const folds = levels(c, [m], 2)
  expect(folds[b.id]).toBe(true)
  const expanded = { ...folds, [root[0].id]: false }
  expect(expanded[b.id]).toBe(true)
  expect(ancestors(root, b.id)).toEqual([root[0].id, b.id])
  expect(raw.slice(b.start, b.end)).toContain('python')
})
it('branches without replacing parent and drops only unshared nodes', () => {
  const next = fork(c, m.id, 'test')
  const q = message('user', m.id, 'q', [refOf(m, 'test', 2, 3)])
  next.messages = { ...next.messages, [q.id]: q }
  next.branches[next.active].head = q.id
  expect(path(next)).toEqual([m, q])
  expect(path(c)).toEqual([m])
  expect(q.refs[0].text).toBe('A')
  expect(Object.keys(prune(next, next.active).messages)).toEqual([m.id])
})
it('title-only mode hides non-heading siblings and resets on expand', () => {
  const folds = levels(c, [m], 2, true)
  expect(folds[m.id + ':titles']).toBe(true)
  expect(levels({ ...c, folds }, [m], 0)[m.id + ':titles']).toBe(false)
})
it('pairs one prompt with its own answer on each reading page, excluding siblings', () => {
  const q = message('user', null, 'topic')
  const a = message('assistant', q.id, '# answer')
  const version = message('assistant', q.id, 'alternative')
  const next = message('user', a.id, 'pending')
  const doc = {
    ...c,
    messages: { [q.id]: q, [a.id]: a, [version.id]: version, [next.id]: next },
    branches: { main: { name: 'main', head: next.id, anchor: null } },
  }
  const pages = readingTurns(path(doc))
  expect(pages).toEqual([
    { id: q.id, question: q, answer: a },
    { id: next.id, question: next },
  ])
  expect(turnFor(pages, a.id + '-h0')).toBe(pages[0])
  expect(turnFor(pages, version.id)).toBeUndefined()
  expect(readingTurns(path(doc, version.id))[0].answer).toBe(version)
  expect(readingTurns([])).toEqual([])
})

import { convert, parseSource } from './transcript'
it('imports the active ChatGPT export path', () => {
  const mapping = {
    a: { message: { author: { role: 'user' }, content: { parts: ['question'] } } },
    b: { parent: 'a', message: { author: { role: 'assistant' }, content: { parts: ['answer'] } } },
    c: { parent: 'a', message: { author: { role: 'assistant' }, content: { parts: ['old'] } } },
  }
  const list = parseSource(JSON.stringify([{ mapping, current_node: 'b' }]))
  expect(path(convert(list[0], '0')).map((m) => m.raw_markdown)).toEqual(['question', 'answer'])
})

import { importUrl } from './transcript'
it('normalizes standalone shared links without fetching links inside messages', () => {
  const url = 'https://chatgpt.com/share/12345678-abcd-1234-5678-abcdef123456'
  for (const input of [
    url,
    url + '\u200b',
    url + '。',
    '[' + url + '](' + url + ')\u00a0',
    '<' + url + '>',
    url + '?x=1',
  ]) {
    expect(importUrl(input)).toBe(url)
  }
  expect(importUrl('用户：' + url + '\nChatGPT：回答')).toBeUndefined()
})

it('recognizes ChatGPT math while preserving markdown offsets and source', () => {
  const expr = String.raw`x(t)=\sin(2\pi ft)`
  const raw =
    '[ ' + expr + ' ]\n\n\\[\n\\frac{1}{2} + \\sqrt[3]{x}\n\\]\n\n行内 \\(y=x\\)\n\n## 后文'
  const nodes = tree(raw, 'a')
  expect(nodes.map((n) => n.label)).toEqual([
    expr,
    String.raw`\frac{1}{2} + \sqrt[3]{x}`,
    '行内 y=x',
    '后文',
  ])
  expect(nodes.at(-1)?.start).toBe(raw.indexOf('##'))
  expect(raw.slice(nodes[0].start, nodes[0].end)).toBe('[ ' + expr + ' ]')
})
it('keeps links, plain brackets, code and dollar formulas untouched', () => {
  const raw = '[提示] [1] [x=y](https://example.org) `[ x=y ]` $x=y$\n\n```tex\n[ x=y ]\n```'
  const nodes = tree(raw, 'a')
  expect(nodes.map((n) => n.label)).toEqual(['[提示] [1] x=y [ x=y ] x=y', '[ x=y ]'])
})
it('handles adjacent expressions without converting array indexes', () => {
  const [p] = tree('a[i+1] [ a+b ][ c=d ]', 'f')
  expect(p.label).toBe('a[i+1] a+b c=d')
})

import { moveOptions, reparent } from './relations'
it('reparents an imported subtree and keeps both reading paths reachable', () => {
  const original = convert(
    parseSource('用户：A\nAI：a\n用户：B\nAI：b\n用户：C\nAI：c\n用户：D\nAI：d')[0],
    '0',
  )
  const [root, a, b, old, child, reply, , tail] = path(original)
  const moved = reparent(original, child.id, a.id)
  expect(
    path(moved)
      .map((m) => m.raw_markdown)
      .join(''),
  ).toBe('AaCcDd')
  expect(
    path(original)
      .map((m) => m.raw_markdown)
      .join(''),
  ).toBe('AaBbCcDd')
  const branch = Object.values(moved.branches).find((b) => b.head === old.id)!
  expect(
    path(moved, branch.head)
      .map((m) => m.raw_markdown)
      .join(''),
  ).toBe('AaBb')
  expect(moved.messages[tail.id]).toBe(tail)
  expect(moveOptions(original, child.id).parents).toEqual([a])
  for (const target of [child, b, reply, tail, old])
    expect(() => reparent(original, child.id, target.id)).toThrow()
  expect(() => reparent(original, root.id, tail.id)).toThrow()
  const inline = fork(original, tail.id, '追问', refOf(old))
  expect(() => reparent(inline, child.id, a.id)).toThrow()
})

import { readingBranches } from './domain'
it('finds the first different turn for both alternative replies and followups', () => {
  const main = convert(parseSource('用户：A\nAI：a\n用户：B\nAI：b')[0], '0')
  const [q, a, b] = path(main)
  const alt = message('assistant', b.id, 'alternative')
  const next = message('user', a.id, 'C')
  main.messages[alt.id] = alt
  main.messages[next.id] = next
  main.branches.alt = { name: '另一回答', head: alt.id, anchor: null }
  main.branches.next = { name: '下一问', head: next.id, anchor: null }
  expect(readingBranches(main).map((x) => [x.origin, x.entry, x.preview])).toEqual([
    [1, b.id, 'alternative'],
    [0, next.id, 'C'],
  ])
  expect(q.raw_markdown).toBe('A')
})

import { readingMap } from './readingMap'
it('compresses shared turns and connects nested forks to their actual parents', () => {
  const doc = convert(parseSource('用户：甲\nAI：A\n用户：乙\nAI：B\n用户：丙\nAI：C')[0], '0')
  const [, a, , b] = path(doc)
  for (const parent of [a, b]) {
    const child = message('user', parent.id, '追问')
    doc.messages[child.id] = child
    doc.branches[parent.id] = { name: '追问', head: child.id, anchor: null }
  }
  const map = readingMap(doc)
  expect(map.points.filter((p) => p.fork).map((p) => p.page)).toEqual([1, 2])
  expect(map.points.filter((p) => !p.fork)).toHaveLength(3)
  expect(map.links.filter((l) => l.to.active).map((l) => l.from.fork)).toEqual([b.id, a.id])
  expect(map.links.find((l) => l.to.branch === a.id)?.from.fork).toBe(a.id)
})
