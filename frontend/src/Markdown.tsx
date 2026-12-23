import { memo, useEffect, useState, type MouseEvent } from 'react'
import { createPortal } from 'react-dom'
import { jsx, jsxs, Fragment } from 'react/jsx-runtime'
import { unified } from 'unified'
import rehype from 'remark-rehype'
import katex from 'rehype-katex'
import { toJsxRuntime } from 'hast-util-to-jsx-runtime'
import type { RootContent } from 'mdast'
import type { ElementContent, Root, RootContent as HNode } from 'hast'
import {
  Bookmark,
  Copy,
  GitBranch,
  Highlighter,
  MessageCirclePlus,
  Network,
  PanelTopOpen,
  Quote,
  Send,
  Star,
  StickyNote,
  X,
} from 'lucide-react'
import { type Doc, type Message, type Ref, refOf, path } from './domain'
import { mathNode } from './bracketMath'
import { type Block, blocks, flat, parseMarkdown } from './ast'
import { branch, copy, doc, get, locate, mark, openDoc, quote, save, send } from './store'
import { Btn, Arrow } from './ui'
import { Code } from './Code'

const render = unified()
  .use(rehype)
  .use(katex, { trust: false, strict: false, maxExpand: 500, maxSize: 50 })
function sanitize(node: Root | HNode, marks: Doc['marks']) {
  if (node.type === 'element') {
    if (node.tagName === 'a') {
      if (!/^(https?:|mailto:|#)/i.test(String(node.properties.href))) delete node.properties.href
      node.properties.target = '_blank'
      node.properties.rel = ['noopener', 'noreferrer']
    }
    if (node.tagName === 'img') {
      node.tagName = 'span'
      node.children = [{ type: 'text', value: String(node.properties.alt || '图片') }]
      node.properties = {}
    }
  }
  if ('children' in node) {
    const children: HNode[] = []
    for (const child of node.children) {
      if (child.type === 'text' && child.position && child.value.trim()) {
        const spans: ElementContent[] = []
        const start = child.position.start.offset!
        let pos = 0
        for (const m of marks) {
          const i = Math.max(m.start - start, pos),
            j = Math.min(child.value.length, m.end - start)
          if (j <= i) continue
          spans.push(
            { type: 'text', value: child.value.slice(pos, i) },
            {
              type: 'element',
              tagName: 'mark',
              properties: { title: m.note },
              children: [{ type: 'text', value: child.value.slice(i, j) }],
            },
          )
          pos = j
        }
        spans.push({ ...child, value: child.value.slice(pos) })
        children.push({
          type: 'element',
          tagName: 'span',
          properties: { 'data-offset': start },
          children: spans,
        })
      } else {
        sanitize(child, marks)
        children.push(child)
      }
    }
    node.children = children as typeof node.children
  }
}
const noMarks: Doc['marks'] = []
const Rich = memo(function Rich({ node, marks }: { node: RootContent; marks: Doc['marks'] }) {
  const root = render.runSync({ type: 'root', children: [node] }) as Root
  sanitize(root, marks)
  return toJsxRuntime(root, { jsx, jsxs, Fragment })
})
// Keep prompts as plain text outside formulas, including literal Markdown syntax.
export const PromptText = memo(function PromptText({ raw }: { raw: string }) {
  if (!raw.includes('[') && !raw.includes('\\(')) return raw
  const { ranges } = parseMarkdown(raw)
  let last = 0
  const parts = ranges.map((f) => {
    const before = raw.slice(last, f.start)
    last = f.end
    return (
      <Fragment key={f.start}>
        {before}
        <Rich node={mathNode(f)} marks={noMarks} />
      </Fragment>
    )
  })
  return (
    <>
      {parts}
      {raw.slice(last)}
    </>
  )
})
type Props = { c: Doc; m: Message; book?: boolean; hideThreads?: boolean; inner?: boolean }
export const Markdown = memo(
  function Markdown(p: Props) {
    const [ask, setAsk] = useState('')
    const [selected, select] = useState<{ r: Ref; x: number; y: number }>()
    const { c, m } = p
    // A follow-up requested on this page should remain visible even in focused reading mode.
    const [existingThreads] = useState(() =>
      p.book ? new Set(Object.keys(c.branches)) : undefined,
    )
    const highlights = c.marks
      .filter((x) => x.source === m.id && x.kind === 'highlight')
      .sort((a, b) => a.start - b.start)
    const ms = highlights.length ? highlights : noMarks
    useEffect(() => {
      if (!selected) return
      function dismiss(e: Event) {
        if (!(e.target instanceof Element && e.target.closest('.floating'))) select(undefined)
      }
      document.addEventListener('pointerdown', dismiss)
      return () => document.removeEventListener('pointerdown', dismiss)
    }, [selected])
    function offset(node: Node, at: number) {
      const span = node.parentElement?.closest<HTMLElement>('[data-offset]')
      if (!span || node.nodeType !== Node.TEXT_NODE) return
      const before = document.createRange()
      before.selectNodeContents(span)
      before.setEnd(node, at)
      return Number(span.dataset.offset) + before.toString().length
    }
    function selectedText(e: MouseEvent, b: Block) {
      e.stopPropagation()
      const s = window.getSelection()
      if (!s || s.isCollapsed || !s.toString().trim()) {
        select(undefined)
        return
      }
      const range = s.getRangeAt(0)
      if (!e.currentTarget.contains(range.commonAncestorContainer)) {
        const container = e.currentTarget.closest('.markdown')
        if (!container?.contains(range.commonAncestorContainer)) return
        const first = range.startContainer.parentElement?.closest('.blockwrap')
        const start = flat(blocks(m)).find((x) => x.id === first?.id)
        if (!start) return
        b = { ...start, end: m.raw_markdown.length }
      }
      const rect = range.getBoundingClientRect(),
        text = s.toString()
      const prefix = range.cloneRange()
      prefix.selectNodeContents(e.currentTarget)
      prefix.setEnd(range.startContainer, range.startOffset)
      const count = prefix.toString().split(text).length - 1
      let idx = b.start - 1
      for (let i = 0; i <= count; i++) idx = m.raw_markdown.indexOf(text, idx + 1)
      let end = idx + text.length
      if (idx < b.start || end > b.end) {
        const pieces = text.trim().split(/\s+|(?=[*_`])/)
        idx = m.raw_markdown.indexOf(pieces[0], b.start)
        if (idx < 0 || idx >= b.end) idx = b.start
        end = idx
        for (const part of pieces) {
          const j = m.raw_markdown.indexOf(part, end)
          if (j >= 0 && j < b.end) end = j + part.length
        }
        if (end <= idx) end = b.end
      }
      const from = offset(range.startContainer, range.startOffset)
      const to = offset(range.endContainer, range.endOffset)
      if (from !== undefined && to !== undefined && from < to && to <= m.raw_markdown.length) {
        idx = from
        end = to
      }
      select({
        r: { ...refOf(m, b.id, idx, end), text },
        x: Math.max(6, Math.min(innerWidth - 290, rect.left)),
        y: Math.max(40, rect.top - 43),
      })
    }
    function tools(r: Ref, floating = false) {
      const fav = c.marks.some(
        (x) => x.kind === 'favorite' && x.source === m.id && x.start === r.start,
      )
      return (
        <div
          className={'row tools ' + (floating ? 'floating' : '')}
          onMouseDown={(e) => e.stopPropagation()}
          onMouseUp={(e) => e.stopPropagation()}
          onClick={() => {
            select(undefined)
            window.getSelection()?.removeAllRanges()
          }}
          style={floating ? { left: selected?.x, top: selected?.y } : {}}
        >
          <Btn
            title="追问"
            icon={MessageCirclePlus}
            click={() => {
              setAsk(r.block)
              setRef(r)
            }}
          >
            追问
          </Btn>
          <Btn title="引用" icon={Quote} click={() => quote(c, r)} />
          <Btn title="收藏段落" icon={Star} active={fav} click={() => mark(c, r)} />
          <Btn title="复制" icon={Copy} click={() => copy(r.text)} />
          <Btn title="创建分支" icon={GitBranch} click={() => branch(c, m.id, r)} />
          <Btn title="添加书签" icon={Bookmark} click={() => mark(c, r, 'bookmark')} />
          {floating && (
            <>
              <Btn title="高亮" icon={Highlighter} click={() => mark(c, r, 'highlight')} />
              <Btn
                title="批注"
                icon={StickyNote}
                click={() => {
                  const note = prompt('批注')
                  if (note) mark(c, r, 'highlight', note)
                }}
              />
              <Btn title="关闭" icon={X} />
            </>
          )}
        </div>
      )
    }
    const [ref, setRef] = useState<Ref>()
    const only = c.folds[m.id + ':titles']
    function renderBlock(b: Block) {
      if (only && !b.depth) return null
      const n = b.node,
        id = b.id,
        closed = !!c.folds[id],
        r = refOf(m, id, b.start, b.end)
      const toggle = () =>
        save(c, { folds: { ...c.folds, [m.id + ':titles']: false, [id]: !closed } })
      if (n.type === 'list') {
        const Tag = n.ordered ? 'ol' : 'ul'
        return (
          <Tag key={id} start={n.start ?? undefined}>
            {b.kids.map(renderBlock)}
          </Tag>
        )
      }
      const li = n.type === 'listItem'
      const foldable = li || b.depth || n.type === 'blockquote'
      const Tag = li ? 'li' : 'div'
      const Body = n.type === 'blockquote' ? 'blockquote' : 'div'
      const threads = only
        ? []
        : Object.entries(c.branches).filter(
            ([k, v]) =>
              v.anchor?.source === m.id &&
              v.anchor.block === id &&
              k !== c.active &&
              !(p.hideThreads && existingThreads?.has(k)),
          )
      const title = b.depth ? <Rich node={n} marks={ms} /> : null
      return (
        <Tag
          className={
            'blockwrap ' +
            (b.depth ? 'section ' : '') +
            (closed ? 'closed ' : '') +
            (li ? 'item' : '')
          }
          key={id}
          id={id}
          data-heading={b.depth || undefined}
          onMouseUp={(e) => selectedText(e, b)}
        >
          {!!foldable && (
            <button
              className="fold"
              aria-expanded={!closed}
              title={(closed ? '展开 ' : '折叠 ') + b.label.slice(0, 30)}
              onClick={toggle}
            >
              <Arrow closed={closed} />
            </button>
          )}
          {tools(r)}
          {title}
          {closed && n.type !== 'code' ? (
            <>
              {!b.depth && <span>{b.label.split('\n')[0].slice(0, 75)}</span>}
              <button onClick={toggle} className="summary">
                已折叠 · {b.end - b.start} 字
              </button>
            </>
          ) : n.type === 'code' ? (
            <Code value={n.value} lang={n.lang || 'text'} closed={closed} toggle={toggle} />
          ) : b.depth || li || n.type === 'blockquote' ? (
            <Body>
              {li && n.checked != null && <input type="checkbox" disabled checked={n.checked} />}{' '}
              {b.kids.map(renderBlock)}
            </Body>
          ) : (
            <div className={n.type === 'table' ? 'tablewrap' : ''}>
              <Rich node={n} marks={ms} />
            </div>
          )}
          {threads.map(([key]) => (
            <Thread key={key} c={c} bid={key} />
          ))}
          {ask === id && ref && <Ask r={ref} c={c} close={() => setAsk('')} />}
        </Tag>
      )
    }
    return (
      <div className="markdown" onMouseDown={() => select(undefined)}>
        {blocks(m).map(renderBlock)}
        {selected && createPortal(tools(selected.r, true), document.body)}
      </div>
    )
  },
  (a, b) =>
    a.m === b.m &&
    a.c.active === b.c.active &&
    a.c.folds === b.c.folds &&
    a.c.marks === b.c.marks &&
    a.c.branches === b.c.branches &&
    a.c.messages === b.c.messages &&
    a.hideThreads === b.hideThreads &&
    a.book === b.book,
)
function Ask({ r, c, bid, close }: { r: Ref; c: Doc; bid?: string; close: () => void }) {
  const [text, setText] = useState('')
  function submit() {
    if (!text.trim() || get().busy) return
    send(c, { prompt: text, anchor: bid ? undefined : r, thread: bid })
    close()
  }
  return (
    <div className="ask">
      <div className="truncate">“{r.text.slice(0, 100)}”</div>
      <div className="row">
        <textarea
          autoFocus
          placeholder="针对这段内容追问…"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              submit()
            }
          }}
        />
        <Btn title="发送追问" icon={Send} click={submit} />
        <Btn title="取消" icon={X} click={close} />
      </div>
    </div>
  )
}
function Thread({ c, bid }: { c: Doc; bid: string }) {
  const [asking, set] = useState(false)
  const b = c.branches[bid],
    r = b.anchor!,
    closed = c.folds[bid]
  const items = path(c, b.head)
  return (
    <aside className="thread">
      <div className="row">
        <button
          className="row grow"
          onClick={() => save(c, { folds: { ...c.folds, [bid]: !closed } })}
        >
          <Arrow closed={closed} />
          内嵌追问 · {b.name}
        </button>
        <Btn
          icon={PanelTopOpen}
          title="独立标签打开"
          click={() => openDoc(c, bid, 'chat', b.head!)}
        />
        <Btn icon={Network} title="在图谱中显示" click={() => openDoc(c, bid, 'graph', b.head!)} />
        <Btn
          icon={Quote}
          title="加入当前上下文"
          click={() => quote(c, refOf(doc(c.id).messages[b.head!]))}
        />
      </div>
      {!closed && (
        <>
          {items
            .slice(items.findIndex((m) => m.id === r.source) + 1)
            .map((m) =>
              m.role === 'user' ? (
                <strong key={m.id}>{m.raw_markdown}</strong>
              ) : (
                <Markdown key={m.id} m={m} c={c} inner />
              ),
            )}
          {asking ? (
            <Ask c={c} r={r} bid={bid} close={() => set(false)} />
          ) : (
            <div className="row">
              <button onClick={() => set(true)}>继续追问</button>
              <button onClick={() => locate(c, r.source, r.block)}>返回原文</button>
            </div>
          )}
        </>
      )}
    </aside>
  )
}
