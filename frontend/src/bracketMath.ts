import type { Root, RootContent } from 'mdast'

type Formula = { start: number; end: number; value: string; display: boolean }

function walk(node: Root | RootContent, visit: (n: RootContent) => void) {
  if ('children' in node && node.type !== 'link' && node.type !== 'linkReference')
    for (const child of node.children) {
      visit(child)
      walk(child, visit)
    }
}

// Only consider delimiters in Markdown prose, never code, links or existing math.
function formulas(raw: string, root: Root) {
  const found: Formula[] = []
  walk(root, (node) => {
    if (node.type !== 'text' || !node.position) return
    const start = node.position.start.offset!
    const text = raw.slice(start, node.position.end.offset)
    const delimiters = /\\[()[\]]|\[|\]/g
    let open: { index: number; width: number; close: string } | undefined
    let depth = 0
    for (const match of text.matchAll(delimiters)) {
      const token = match[0]
      const i = match.index!
      if (!open) {
        if (token.endsWith(']') || token === '\\)') continue
        open = {
          index: i,
          width: token.length,
          close: token === '\\(' ? '\\)' : token === '[' ? ']' : '\\]',
        }
        continue
      }
      if (token === '[') {
        depth++
        continue
      }
      if (token === ']' && depth) {
        depth--
        continue
      }
      if (token !== open.close) continue
      const body = text.slice(open.index + open.width, i)
      const value = body.trim()
      // Distinguish formulas from labels, array indices and numeric citations.
      const notation = /\\[a-zA-Z]+|[a-zA-Z0-9})]\s*(?:[=^]|_\{)/.test(value)
      const arithmetic = /^\s[\s\S]*\s$/.test(body) && /[\w)]\s*[+*/-]\s*[\w(]/.test(value)
      if (value && (open.width === 2 || notation || arithmetic)) {
        found.push({
          start: start + open.index,
          end: start + i + token.length,
          value,
          display: token !== '\\)',
        })
      }
      open = undefined
    }
  })
  return found
}

export function mathNode(f: Formula): Extract<RootContent, { type: 'inlineMath' }> {
  return {
    type: 'inlineMath',
    value: f.value,
    data: {
      hName: 'code',
      hProperties: { className: [f.display ? 'math-display' : 'math-inline'] },
      hChildren: [{ type: 'text', value: f.value }],
    },
  }
}

export function parseBrackets(raw: string, parse: (s: string) => Root) {
  const original = parse(raw)
  if (!raw.includes('[') && !raw.includes('\\(')) return { root: original, ranges: [] }
  const ranges = formulas(raw, original)
  if (!ranges.length) return { root: original, ranges }
  // Equal-length placeholders preserve source offsets, including subsequent annotations.
  let last = 0
  const parts: string[] = []
  const positions = new Map<number, Formula>()
  for (const f of ranges) {
    // Separate touching delimiters so remark does not consume them as a double dollar.
    const gap = f.start > 0 && (last === f.start || raw[f.start - 1] === '$') ? 1 : 0
    positions.set(f.start + gap, f)
    parts.push(
      raw.slice(last, f.start),
      ' '.repeat(gap) +
        '$' +
        raw.slice(f.start + gap + 1, f.end - 1).replace(/[^\r\n]/g, 'x') +
        '$',
    )
    last = f.end
  }
  const root = parse(parts.join('') + raw.slice(last))
  walk(root, (n) => {
    if (n.type !== 'inlineMath') return
    const f = positions.get(n.position!.start.offset!)
    if (f && n.position!.end.offset === f.end) {
      Object.assign(n, mathNode(f))
      positions.delete(n.position!.start.offset!)
    }
  })
  return { root: positions.size ? original : root, ranges }
}
