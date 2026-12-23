import { useLayoutEffect, useRef, useState } from 'react'
import { ArrowDown } from 'lucide-react'
import { path, type Doc } from './domain'
import { get, read, write } from './store'
import { Btn, Logo } from './ui'
import { BackToSource, Bubble, type Choice, useMessageJump } from './Messages'

export function Chat({ c, onActive }: { c: Doc; onActive: (s: string) => void }) {
  const scroll = useRef<HTMLDivElement>(null)
  const [away, show] = useState(false)
  const follow = useRef(false)
  const { busy } = get()
  const ms = path(c)
  const choices = new Map<string | null, Choice[]>()
  for (const [id, b] of Object.entries(c.branches)) {
    if (b.anchor) continue
    for (const m of path(c, b.head)) {
      const siblings = choices.get(m.parent_id) || []
      if (!siblings.some(([, mid]) => mid === m.id)) siblings.push([id, m.id])
      choices.set(m.parent_id, siblings)
    }
  }
  const key = 'position' + c.id + c.active
  const pos = key + 'false'
  const last = ms.at(-1)
  useLayoutEffect(() => {
    const el = scroll.current!
    const stored = read(key, { id: '', offset: 0, book: false })
    const anchor = document.getElementById(stored.id)
    // Switching from Book also restores the side panels. Measure once they have their final widths.
    const restore = () => {
      if (anchor && stored.book)
        el.scrollTop +=
          anchor.getBoundingClientRect().top - el.getBoundingClientRect().top - stored.offset
      else el.scrollTop = read(pos, 0)
    }
    restore()
    const resizeFrame = stored.book && !get().jump ? requestAnimationFrame(restore) : 0
    follow.current = el.scrollHeight - el.clientHeight - el.scrollTop < 90
    show(!follow.current)
    const top = ms[0]?.id
    onActive(stored.id || top || '')
    return () => cancelAnimationFrame(resizeFrame)
  }, [pos])
  useMessageJump(c, ms, onActive)
  useLayoutEffect(() => {
    if (follow.current && busy && last?.id === busy.mid)
      scroll.current!.scrollTop = scroll.current!.scrollHeight
  }, [last, busy])
  const frame = useRef(0)
  useLayoutEffect(() => () => cancelAnimationFrame(frame.current), [])
  function track() {
    const el = scroll.current!
    const bottom = el.scrollHeight - el.scrollTop - el.clientHeight < 85
    follow.current = bottom
    show(!bottom)
    write(pos, el.scrollTop)
    cancelAnimationFrame(frame.current)
    frame.current = requestAnimationFrame(() => {
      const top = el.getBoundingClientRect().top
      const node = Array.from(el.querySelectorAll<HTMLElement>('[data-heading],.human'))
        .filter((n) => !n.closest('.thread'))
        .filter((n) => n.getBoundingClientRect().top < top + 90)
        .at(-1)
      if (node) {
        onActive(node.id)
        write(key, { id: node.id, offset: node.getBoundingClientRect().top - top, book: false })
      }
    })
  }

  return (
    <div className="reader grow">
      <div className="scroll transcript" ref={scroll} onScroll={track}>
        <div className="pages">
          <BackToSource c={c} />
          {!ms.length && (
            <div className="empty">
              <Logo />
              输入第一条 Prompt 开始会话
            </div>
          )}
          {ms.map((m) => (
            <Bubble key={m.id} c={c} m={m} unique={choices.get(m.parent_id)} book={false} threads />
          ))}
        </div>
      </div>
      {away && (
        <Btn
          cls="bottom"
          title="返回底部"
          icon={ArrowDown}
          click={() => {
            scroll.current!.scrollTop = scroll.current!.scrollHeight
          }}
        />
      )}
    </div>
  )
}
