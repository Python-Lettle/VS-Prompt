import { useEffect, useState } from 'react'
import {
  Bookmark,
  ChevronsDownUp,
  ListFilter,
  MessageSquare,
  Pin,
  Search,
  Trash2,
  X,
  Quote,
} from 'lucide-react'
import { path, refOf, type Doc } from './domain'
import {
  api,
  get,
  input,
  locate,
  menu,
  quote,
  request,
  save,
  set,
  useDraft,
  type Preview,
} from './store'
import { blocks, flat } from './ast'
import { Arrow, Btn } from './ui'

export function PreviewSync({ c }: { c: Doc }) {
  const d = useDraft(c)
  const req = JSON.stringify(request(c, d))
  const lib = get().lib
  const immediate = get().popup === '请求预览'
  useEffect(() => {
    let active = true
    const t = setTimeout(
      async () => {
        try {
          const preview = await (await api('preview', JSON.parse(req))).json()
          if (active) set({ preview })
        } catch {
          if (active) set({ preview: undefined })
        }
      },
      immediate ? 0 : 180,
    )
    return () => {
      active = false
      clearTimeout(t)
    }
  }, [req, lib, get().busy, immediate])
  return null
}

function Context({ c, preview: p }: { c: Doc; preview: Preview }) {
  const d = useDraft(c)
  function toggle(field: 'disabled' | 'pinned', id: string) {
    const arr = d[field]
    input(c, { [field]: arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id] })
  }
  return (
    <div className="scroll context">
      <div className={p.overflow ? 'warn' : ''}>
        约 {p.total} / {p.window} Tokens · {((p.total * 100) / p.window).toFixed(1)}%
      </div>
      <progress value={p.total} max={p.window} />
      {p.overflow && <p className="warn">含预留输出已超过上下文窗口</p>}
      <div className="row">
        <button onClick={() => set({ popup: '请求预览' })}>预览请求</button>
        <button onClick={() => input(c, { disabled: [], refs: [], pinned: [] })}>恢复默认</button>
      </div>
      {p.items.map((x) => (
        <div key={x.id} className="check">
          <div className="row">
            <input
              type="checkbox"
              checked={!d.disabled.includes(x.id)}
              onChange={() => toggle('disabled', x.id)}
            />
            {x.label}
            <small className="grow">≈ {x.tokens}</small>
            {c.messages[x.id] && (
              <>
                <Btn
                  title="固定消息"
                  icon={Pin}
                  size={13}
                  active={d.pinned.includes(x.id)}
                  click={() => toggle('pinned', x.id)}
                />
                <Btn
                  title="引用消息"
                  icon={Quote}
                  size={13}
                  click={() => quote(c, refOf(c.messages[x.id]))}
                />
              </>
            )}
          </div>
          <div className="truncate" title={x.content}>
            {x.content || '空'}
          </div>
        </div>
      ))}
      <details>
        <summary>引用其他分支</summary>
        {Object.values(c.messages)
          .filter((m) => !p.items.some((x) => x.id === m.id))
          .map((m) => (
            <button className="truncate" key={m.id} onClick={() => quote(c, refOf(m))}>
              {m.raw_markdown}
            </button>
          ))}
      </details>
    </div>
  )
}
export function Outline({
  c,
  active,
  pageQuestion,
}: {
  c: Doc
  active: string
  pageQuestion?: string
}) {
  const [overrides, toggle] = useState<Record<string, boolean>>({})
  function collapsed(r: { depth: number; id: string }) {
    return overrides[r.id] ?? (pageQuestion !== undefined && r.depth === 0)
  }
  const [level, filter] = useState(6)
  const [search, show] = useState(false)
  const [q, query] = useState('')
  const stack: { depth: number; id: string }[] = []
  const rows = path(c).flatMap((m) =>
    m.role === 'user'
      ? [{ id: m.id, mid: m.id, label: m.raw_markdown, depth: 0 }]
      : flat(blocks(m))
          .filter((b) => b.depth && b.depth <= level)
          .map((b) => ({ id: b.id, mid: m.id, label: b.label, depth: b.depth })),
  )
  useEffect(() => {
    const el = document.querySelector('.outline .selected')
    if (el) {
      const box = el.parentElement!
      if (
        el.getBoundingClientRect().bottom > box.getBoundingClientRect().bottom ||
        el.getBoundingClientRect().top < box.getBoundingClientRect().top
      )
        box.scrollTop = (el as HTMLElement).offsetTop - box.clientHeight / 3
    }
  }, [active, pageQuestion])
  return (
    <>
      <div className="minihead row">
        <span className="grow">
          {level === 0 ? '仅问题' : level === 6 ? '会话大纲' : '标题 ≤ ' + level}
        </span>
        <Btn
          icon={Search}
          title="搜索大纲"
          size={15}
          click={() => {
            show(!search)
            query('')
          }}
        />
        <Btn
          icon={ListFilter}
          title="筛选层级"
          active={level < 6}
          click={(e) =>
            menu(
              e,
              [0, 1, 2, 3, 4, 5, 6].map((n) => [n ? '显示至 H' + n : '仅问题', () => filter(n)]),
            )
          }
        />
        <Btn
          icon={ChevronsDownUp}
          title="展开或折叠目录"
          size={15}
          click={() => {
            const close = !rows.some(collapsed)
            toggle(Object.fromEntries(rows.map((r) => [r.id, close])))
          }}
        />
      </div>
      {search && (
        <input
          className="search"
          autoFocus
          placeholder="筛选标题"
          value={q}
          onChange={(e) => query(e.target.value)}
        />
      )}
      <div className="scroll outline">
        {rows.map((r, i) => {
          while (stack.length && stack.at(-1)!.depth >= r.depth) stack.pop()
          const hidden = q
            ? !r.label.toLowerCase().includes(q.toLowerCase())
            : stack.some(collapsed)
          const indent = stack.length
          stack.push(r)
          if (hidden) return null
          const child = rows[i + 1]?.depth > r.depth
          const currentPage = pageQuestion === r.id
          const selected = active === r.id || (currentPage && (!child || collapsed(r)))
          return (
            <div
              key={r.id}
              style={{ paddingLeft: 10 + indent * 13 }}
              className={
                'row outlineRow ' + (!r.depth ? 'question ' : '') + (selected ? 'selected' : '')
              }
              aria-current={currentPage ? 'page' : undefined}
              title={r.label}
              onClick={() => {
                // Outline entries already belong to the active path. Stay in full screen.
                if (get().full) {
                  set({
                    jump: { mid: r.mid, block: r.id },
                    ...(innerWidth <= 740 ? { fullToc: false } : {}),
                  })
                } else locate(c, r.mid, r.id)
              }}
            >
              {child ? (
                <button
                  title="切换子目录"
                  aria-expanded={!collapsed(r)}
                  aria-label={(collapsed(r) ? '展开' : '收起') + r.label}
                  onClick={(e) => {
                    e.stopPropagation()
                    toggle({ ...overrides, [r.id]: !collapsed(r) })
                  }}
                >
                  <Arrow closed={collapsed(r)} />
                </button>
              ) : (
                <span className="indent" />
              )}
              {!r.depth && <MessageSquare size={14} />}
              <span className="truncate">{r.label}</span>
            </div>
          )
        })}
      </div>
    </>
  )
}
export function PanelRight({ c, active }: { c: Doc; active: string }) {
  const { panel, preview } = get()
  return (
    <div className="side">
      <div className="row paneltabs">
        {['大纲', '上下文', '书签'].map((n, i) => (
          <button key={n} className={panel === i ? 'chosen' : ''} onClick={() => set({ panel: i })}>
            {n}
          </button>
        ))}
        <span className="grow" />
        <Btn icon={X} title="关闭辅助面板" size={15} click={() => set({ right: false })} />
      </div>
      {panel === 0 ? (
        <Outline c={c} active={active} />
      ) : panel === 1 ? (
        preview && <Context c={c} preview={preview} />
      ) : (
        <div className="scroll context">
          {!c.marks.length && '选中正文即可添加书签或批注'}
          {c.marks.map((x) => (
            <div key={x.id} className="check">
              <div className="row">
                <Bookmark size={14} />
                <span className="grow">
                  {{ bookmark: '书签', highlight: '高亮与批注', favorite: '收藏' }[x.kind]}
                </span>
                <Btn
                  title="删除标记"
                  icon={Trash2}
                  click={() => {
                    if (confirm('移除标记？')) save(c, { marks: c.marks.filter((y) => y !== x) })
                  }}
                />
              </div>
              <button onClick={() => locate(c, x.source, x.block)}>{x.text.slice(0, 90)}</button>
              <p>{x.note}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
