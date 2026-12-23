import { useLayoutEffect } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Copy,
  Ellipsis,
  GitBranch,
  Pencil,
  Quote,
  RefreshCw,
  Star,
  UserRound,
} from 'lucide-react'
import { path, refOf, type Doc, type Message } from './domain'
import { ancestors, blocks, flat, levels } from './ast'
import {
  get,
  save,
  copy,
  menu,
  branch,
  send,
  selectBranch,
  set,
  locate,
  mark,
  quote,
  readBranch,
  openDoc,
} from './store'
import { Arrow, Btn, Logo } from './ui'
import { Markdown, PromptText } from './Markdown'

export type Choice = [string, string]
export function Bubble({
  c,
  m,
  book,
  threads,
  unique = [],
}: {
  c: Doc
  m: Message
  book: boolean
  threads: boolean
  unique?: Choice[]
}) {
  const user = m.role === 'user',
    closed = c.folds[m.id]
  function star() {
    save(c, { messages: { ...c.messages, [m.id]: { ...m, star: !m.star } } })
  }
  const index = unique.findIndex(([, mid]) => mid === m.id)
  function move(delta: number) {
    const [id, mid] = unique[(index + delta + unique.length) % unique.length]
    selectBranch(c, id, mid)
  }
  return (
    <article className={user ? 'human' : 'assistant'} id={m.id} data-message={m.id}>
      {!book && (
        <div className="row author">
          {!user ? (
            <Logo />
          ) : (
            <span className="avatar">
              <UserRound size={16} />
            </span>
          )}
          <b>{user ? '你' : 'VS Prompt'}</b>
          {!user && <span className="badge">{m.model}</span>}
          <time>
            {new Date(m.created_at).toLocaleTimeString('zh-CN', {
              hour: '2-digit',
              minute: '2-digit',
              hour12: false,
            })}
          </time>
          {index >= 0 && unique.length > 1 && (
            <div className="row switch">
              <Btn title="上个分支" icon={ChevronLeft} size={13} click={() => move(-1)} />
              {index + 1} / {unique.length}
              <Btn title="下个分支" icon={ChevronRight} size={13} click={() => move(1)} />
            </div>
          )}
          <span className="grow" />
          <div className="row actions">
            <Btn title="复制 Markdown" icon={Copy} click={() => copy(m.raw_markdown)} />
            {user ? (
              <Btn
                title="编辑并分支"
                icon={Pencil}
                click={() => branch(c, m.parent_id, undefined, m.raw_markdown)}
              />
            ) : (
              <>
                <Btn
                  title="全部折叠"
                  icon={ChevronsDownUp}
                  click={() => save(c, { folds: levels(c, [m], 1) })}
                />
                <Btn
                  title="全部展开"
                  icon={ChevronsUpDown}
                  click={() => save(c, { folds: levels(c, [m], 0) })}
                />
                <Btn title="重新生成" icon={RefreshCw} click={() => send(c, { retry: m })} />
              </>
            )}
            <Btn title="创建分支" icon={GitBranch} click={() => branch(c, m.id)} />
            <Btn title="收藏消息" icon={Star} active={m.star} click={star} />
            <Btn
              title="更多操作"
              icon={Ellipsis}
              click={(e) =>
                menu(e, [
                  [
                    '复制纯文本',
                    () =>
                      copy(
                        flat(blocks(m))
                          .filter((b) => !b.kids.length || b.depth)
                          .map((b) => b.label)
                          .join('\n'),
                      ),
                  ],
                  ['引用消息', () => quote(c, refOf(m))],
                  ['添加书签', () => mark(c, refOf(m), 'bookmark')],
                  ...[1, 2, 3].map(
                    (n) =>
                      [
                        '仅显示至 ' + n + ' 级标题',
                        () => save(c, { folds: levels(c, [m], n, true) }),
                      ] as [string, () => void],
                  ),
                  ['图谱定位', () => openDoc(c, c.active, 'graph', m.id)],
                ])
              }
            />
          </div>
          {!user && (
            <button
              className="collapseMsg"
              title="折叠整条回复"
              onClick={() => save(c, { folds: { ...c.folds, [m.id]: !closed } })}
            >
              <Arrow closed={closed} />
            </button>
          )}
        </div>
      )}
      {user ? (
        <div className="prompt">
          {m.refs.map((r, i) => (
            <button key={i} className="row ref" onClick={() => locate(c, r.source, r.block)}>
              <Quote size={13} />
              <span className="truncate">{r.text}</span>
            </button>
          ))}
          <PromptText raw={m.raw_markdown} />
        </div>
      ) : closed ? (
        <button
          className="summary"
          onClick={() => save(c, { folds: { ...c.folds, [m.id]: false } })}
        >
          展开回复 · {m.raw_markdown.length} 字
        </button>
      ) : (
        <>
          <Markdown c={c} m={m} book={book} hideThreads={!threads} />
          {m.status !== 'done' && (
            <span className="summary">
              {m.status === 'streaming'
                ? get().busy?.mid === m.id
                  ? '生成中…'
                  : '生成中断'
                : m.status === 'stopped'
                  ? '已停止生成'
                  : String(m.metadata.error)}
            </span>
          )}
        </>
      )}
    </article>
  )
}

export function BackToSource({ c, book }: { c: Doc; book?: boolean }) {
  if (!c.branches[c.active].anchor) return null
  return (
    <button
      className="summary"
      onClick={() => {
        const r = c.branches[c.active].anchor!
        const source =
          Object.keys(c.branches).find(
            (k) => k !== c.active && path(c, c.branches[k].head).some((x) => x.id === r.source),
          ) || 'main'
        if (book) readBranch(c, source, r.source, r.block)
        else openDoc(c, source, 'chat', r.source, r.block)
      }}
    >
      返回原始段落
    </button>
  )
}

// Expand all ancestors before jumping, whether the message is in chat or on a reading page.
export function useMessageJump(
  c: Doc,
  ms: Message[],
  onActive: (id: string) => void,
  answerScroll?: React.RefObject<HTMLDivElement | null>,
) {
  const { jump } = get()
  useLayoutEffect(() => {
    if (!jump || !ms.some((m) => m.id === jump.mid)) return
    const m = c.messages[jump.mid]
    if (!m) return
    const ids = [m.id, m.id + ':titles', ...ancestors(blocks(m), jump.block || '')]
    if (ids.some((id) => c.folds[id])) {
      save(c, { folds: { ...c.folds, ...Object.fromEntries(ids.map((id) => [id, false])) } })
      return
    }
    if (m.role === 'user' && answerScroll) answerScroll.current?.scrollTo({ top: 0 })
    const target =
      document.getElementById(jump.block || m.id) ||
      document.getElementById(m.id) ||
      document.getElementById(ms.find((x) => x.parent_id === m.id)?.id || '')
    if (target) {
      if (!answerScroll || answerScroll.current?.contains(target))
        target.scrollIntoView({ block: 'start' })
      target.animate(
        [{ backgroundColor: 'var(--selection)' }, { backgroundColor: 'transparent' }],
        { duration: 850 },
      )
      onActive(target.id)
    }
    set({ jump: undefined })
  }, [jump, c.folds])
}
