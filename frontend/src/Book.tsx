import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from 'react'
import { Bookmark, ChevronLeft, ChevronRight } from 'lucide-react'
import { path, readingTurns, refOf, turnFor, type Doc, type Message } from './domain'
import { blocks, flat } from './ast'
import { get, mark, read, write } from './store'
import { BackToSource, Bubble, useMessageJump } from './Messages'
import { BookBranches } from './BookBranches'
import { Outline } from './Panel'
import { Btn } from './ui'

export const defaults = {
  size: 18,
  width: 760,
  line: 1.95,
  serif: true,
  questions: true,
  threads: false,
  theme: '纸张',
}

// Leave horizontal gestures inside wide code, math and tables to the content.
function canTurnFrom(target: EventTarget | null) {
  if (
    !(target instanceof Element) ||
    target.closest('.bookBranches,input,textarea,select,[contenteditable="true"]')
  )
    return false
  const scroller = target.closest('pre,.tablewrap,.katex-display')
  return !scroller || scroller.scrollWidth <= scroller.clientWidth
}

function usePageControls(
  container: RefObject<HTMLDivElement | null>,
  turn: (delta: number) => void,
) {
  const wheel = useRef({ last: 0, distance: 0, flipped: false })
  const start = useRef<React.Touch | null>(null)
  useEffect(() => {
    const el = container.current
    if (!el) return
    function keydown(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        e.isComposing ||
        e.altKey ||
        e.shiftKey ||
        e.metaKey ||
        e.ctrlKey ||
        get().popup ||
        get().menu ||
        el?.querySelector('.branchPicker') ||
        !canTurnFrom(e.target) ||
        !window.getSelection()?.isCollapsed
      )
        return
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
      e.preventDefault()
      if (!e.repeat) turn(e.key === 'ArrowRight' ? 1 : -1)
    }
    function horizontal(e: WheelEvent) {
      if (e.ctrlKey || Math.abs(e.deltaX) <= Math.abs(e.deltaY) * 1.5 || !canTurnFrom(e.target))
        return
      if (e.cancelable) e.preventDefault()
      const motion = wheel.current
      if (e.timeStamp - motion.last > 180) {
        motion.distance = 0
        motion.flipped = false
      }
      motion.last = e.timeStamp
      motion.distance += e.deltaX * (e.deltaMode === 0 ? 1 : 18)
      if (!motion.flipped && Math.abs(motion.distance) >= 65) {
        motion.flipped = true
        turn(Math.sign(motion.distance))
      }
    }
    window.addEventListener('keydown', keydown)
    el.addEventListener('wheel', horizontal, { passive: false })
    return () => {
      window.removeEventListener('keydown', keydown)
      el.removeEventListener('wheel', horizontal)
    }
  }, [container, turn])
  return {
    onTouchStart(e: React.TouchEvent) {
      start.current = e.touches.length === 1 && canTurnFrom(e.target) ? e.touches[0] : null
    },
    onTouchEnd(e: React.TouchEvent) {
      const origin = start.current
      start.current = null
      if (!origin || !window.getSelection()?.isCollapsed) return
      const end = e.changedTouches[0]
      const dx = origin.clientX - end.clientX
      if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(end.clientY - origin.clientY) * 1.5)
        turn(Math.sign(dx))
    },
  }
}

export function Book({
  c,
  active,
  onActive,
}: {
  c: Doc
  active: string
  onActive: (s: string) => void
}) {
  const prefs = read('reader', defaults)
  const { jump, full, fullToc } = get()
  const turns = readingTurns(path(c))
  const key = 'position' + c.id + c.active
  const [selected, select] = useState(() => read(key, { id: '' }).id)
  const current = turnFor(turns, jump?.mid || selected) ?? turns[0]
  const index = turns.indexOf(current)
  const pageKey = key + ':turn:' + current?.id
  const scroll = useRef<HTMLDivElement>(null)
  const container = useRef<HTMLDivElement>(null)
  const direction = useRef(0)
  const { question, answer } = current ?? {}
  const messages = [question, answer].filter((m): m is Message => !!m)

  function turn(delta: number) {
    const target = turns[index + delta]
    if (!target) return
    direction.current = delta
    select(target.id)
  }
  const gestures = usePageControls(container, turn)

  // Keep short questions pinned. Long questions share the answer's scroll area.
  const pinned = useRef(0)
  function positionTools() {
    const el = scroll.current
    const bar = el?.querySelector<HTMLElement>(
      '.blockwrap:hover:not(:has(.blockwrap:hover)) > .tools:not(.floating)',
    )
    if (!el || !bar || !bar.offsetParent) return
    const block = bar.offsetParent.getBoundingClientRect()
    const viewport = el.getBoundingClientRect()
    const y = Math.min(
      viewport.bottom - bar.offsetHeight,
      Math.max(viewport.top + pinned.current, block.top - bar.offsetHeight),
    )
    bar.style.top = y - block.top + 'px'
  }
  useLayoutEffect(() => {
    const el = scroll.current
    const topic = el?.querySelector<HTMLElement>('.bookTopic')
    pinned.current = 0
    if (!el || !topic) return
    function measure() {
      const height = topic!.offsetHeight
      pinned.current = height <= el!.clientHeight * 0.35 ? height : 0
      topic!.style.position = pinned.current ? 'sticky' : 'static'
      el!.style.scrollPaddingTop = pinned.current + 32 + 'px'
      positionTools()
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    observer.observe(topic)
    return () => {
      observer.disconnect()
      el.style.removeProperty('scroll-padding-top')
    }
  }, [pageKey, prefs.questions, question?.id])

  function track() {
    positionTools()
    const el = scroll.current
    if (!el || !current) return
    const top = el.getBoundingClientRect().top
    const heading =
      el.scrollTop < 1
        ? undefined
        : Array.from(el.querySelectorAll<HTMLElement>('[data-heading]'))
            .filter(
              (h) =>
                !h.closest('.thread') && h.getBoundingClientRect().top < top + pinned.current + 65,
            )
            .at(-1)
    const id = heading?.id ?? current.id
    onActive(id)
    write(pageKey, el.scrollTop)
    write(key, { id, offset: heading ? heading.getBoundingClientRect().top - top : 0, book: true })
  }

  useLayoutEffect(() => {
    if (!scroll.current || !current) return
    const el = scroll.current
    const stored = read(key, { id: '', offset: 0, book: true })
    const heading = document.getElementById(stored.id)
    if (!stored.book && heading && el.contains(heading)) {
      el.scrollTop =
        heading.getBoundingClientRect().top - el.getBoundingClientRect().top - stored.offset
    } else el.scrollTop = read(pageKey, 0)
    select(current.id)
    track()
    if (direction.current && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      el.parentElement?.animate(
        [
          { transform: 'translateX(' + direction.current * 8 + '%)', opacity: 0.4 },
          { transform: 'translateX(0)', opacity: 1 },
        ],
        { duration: 190, easing: 'ease-out' },
      )
    }
    direction.current = 0
  }, [pageKey])
  useMessageJump(c, messages, onActive, scroll)

  function bookmark() {
    if (!current) return
    const heading = answer && flat(blocks(answer)).find((b) => b.id === active)
    if (heading && answer)
      mark(c, refOf(answer, heading.id, heading.start, heading.end), 'bookmark')
    else mark(c, refOf(question ?? answer!), 'bookmark')
  }
  return (
    <div
      className={'reader grow book ' + prefs.theme + (full ? ' immersive' : '')}
      style={
        {
          '--size': prefs.size + 'px',
          '--width': prefs.width + 'px',
          '--leading': prefs.line,
          '--font': prefs.serif ? 'Songti SC,SimSun,serif' : 'inherit',
        } as CSSProperties
      }
    >
      <div className="toc" hidden={full && !fullToc}>
        <Outline c={c} active={active} pageQuestion={question?.id} />
      </div>
      <div className="bookBody grow" ref={container} {...gestures}>
        <BookBranches c={c} index={index} />
        {!current ? (
          <div className="empty">暂无问答，请先在对话视图中提问</div>
        ) : (
          <>
            <div className="bookTurn grow" key={current.id}>
              <div
                className="scroll transcript grow"
                ref={scroll}
                onScroll={track}
                onMouseOver={positionTools}
                role="region"
                aria-label="本页问答"
                tabIndex={0}
              >
                {question && prefs.questions && (
                  <div className="bookTopic pages">
                    <Bubble c={c} m={question} book threads={false} />
                  </div>
                )}
                <div className="pages">
                  <BackToSource c={c} book />
                  {answer ? (
                    <Bubble c={c} m={answer} book threads={prefs.threads} />
                  ) : (
                    <p className="unanswered">这一页还没有回答</p>
                  )}
                </div>
              </div>
            </div>
            <div className="row pageControls" role="group" aria-label="问答翻页">
              <button
                className="row"
                disabled={index === 0}
                onClick={() => turn(-1)}
                aria-keyshortcuts="ArrowLeft"
              >
                <ChevronLeft size={16} />
                上一页
              </button>
              <span aria-live="polite" aria-atomic="true">
                <b>{index + 1}</b> / {turns.length}
              </span>
              <button
                className="row"
                disabled={index === turns.length - 1}
                onClick={() => turn(1)}
                aria-keyshortcuts="ArrowRight"
              >
                下一页
                <ChevronRight size={16} />
              </button>
              <Btn cls="pageBookmark" title="在当前位置加书签" icon={Bookmark} click={bookmark} />
            </div>
          </>
        )}
      </div>
    </div>
  )
}
