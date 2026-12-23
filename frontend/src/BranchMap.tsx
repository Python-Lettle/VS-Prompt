import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  Clock3,
  GitFork,
  LocateFixed,
  Minus,
  Plus,
  MapPin,
  MessageCircle,
  GitBranch,
} from 'lucide-react'
import { type Doc, readingBranches, turnFor } from './domain'
import { height, width, readingMap } from './readingMap'
import { read, readBranch, set } from './store'
import { Btn } from './ui'

export function BranchMap({
  c,
  index,
  branches,
  close,
}: {
  c: Doc
  index: number
  branches: ReturnType<typeof readingBranches>
  close: () => void
}) {
  const map = useMemo(() => readingMap(c), [c.messages, c.branches, c.active])
  const viewport = useRef<HTMLDivElement>(null)
  const pan = useRef<{ x: number; y: number } | null>(null)
  const [zoom, scale] = useState(1)
  const current =
    map.points.find((p) => p.active && p.fork && p.page === index + 1) ??
    map.points.find((p) => p.active && p.fork === undefined)
  function center(z: number) {
    const el = viewport.current
    if (!el || !current) return
    el.scrollLeft = (current.x + width / 2 + 16) * z - el.clientWidth / 2
    el.scrollTop = (current.y + height / 2 + 16) * z - el.clientHeight / 2
  }
  useLayoutEffect(() => {
    const el = viewport.current!
    const observer = new ResizeObserver(() => {
      scale(
        Math.max(0.72, Math.min(1, el.clientWidth / (map.w + 32), el.clientHeight / (map.h + 32))),
      )
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [map])
  useLayoutEffect(() => center(zoom), [zoom, map])
  return (
    <>
      <div
        className="mapViewport scroll"
        ref={viewport}
        tabIndex={0}
        aria-label="分支关系图"
        onPointerDown={(e) => {
          if (
            e.pointerType !== 'mouse' ||
            e.button !== 0 ||
            (e.target as Element).closest('button')
          )
            return
          const el = e.currentTarget
          el.setPointerCapture(e.pointerId)
          pan.current = { x: e.clientX + el.scrollLeft, y: e.clientY + el.scrollTop }
        }}
        onPointerMove={(e) => {
          if (pan.current)
            e.currentTarget.scrollTo(pan.current.x - e.clientX, pan.current.y - e.clientY)
        }}
        onLostPointerCapture={() => {
          pan.current = null
        }}
      >
        <div className="mapCanvas" style={{ width: map.w + 32, height: map.h + 32, zoom }}>
          <svg width={map.w} height={map.h} aria-hidden="true">
            {map.links.map(({ from, to }, i) => {
              const x = from.x + width,
                y = from.y + height / 2,
                end = to.y + height / 2
              return (
                <path
                  key={i}
                  d={`M ${x} ${y} C ${x + 28} ${y}, ${to.x - 28} ${end}, ${to.x} ${end}`}
                  fill="none"
                  stroke={to.active ? 'var(--accent)' : 'var(--sub)'}
                  strokeWidth={to.active ? 2.8 : 1.4}
                  opacity={to.active ? 1 : 0.68}
                />
              )
            })}
          </svg>
          {map.points.map((p) => {
            const fork = p.fork !== undefined
            const b = branches.find((item) => item.id === p.branch)
            const saved =
              !fork && b && turnFor(b.pages, read('position' + c.id + b.id, { id: '' }).id)
            const Icon = fork
              ? GitFork
              : p.active
                ? MapPin
                : c.branches[p.branch].anchor
                  ? MessageCircle
                  : GitBranch
            const text = p.text.replace(/^[#>*\s]+/, '').slice(0, 160)
            return (
              <div
                className={'mapNode' + (p.active ? ' onPath' : '') + (fork ? ' junction' : '')}
                key={fork ? 'fork:' + p.fork : 'branch:' + p.branch}
                style={{ left: p.x + 16, top: p.y + 16, width, height }}
              >
                <button
                  title={text}
                  aria-current={p === current ? 'page' : undefined}
                  disabled={p.fork === ''}
                  onClick={() => {
                    close()
                    if (p.active) {
                      if (p.fork) set({ jump: { mid: p.fork } })
                    } else readBranch(c, p.branch, p.fork ?? b?.entry)
                  }}
                >
                  <div className="row">
                    <Icon size={14} />
                    <strong className="truncate">
                      {fork
                        ? p.page
                          ? '第 ' + p.page + ' 页分岔'
                          : '会话起点'
                        : c.branches[p.branch].name}
                    </strong>
                  </div>
                  <div className="truncate">{text}</div>
                  <small>
                    {fork
                      ? p === current
                        ? '正在阅读'
                        : p.fork
                          ? '查看这一页'
                          : '不同起点'
                      : p.active
                        ? '当前分支 · ' + p.page + ' 页'
                        : b?.kind + ' · ' + p.page + ' 页'}
                  </small>
                </button>
                {saved && b && (
                  <button
                    className="mapResume row"
                    title={'续读第 ' + (b.pages.indexOf(saved) + 1) + ' 页'}
                    onClick={() => readBranch(c, p.branch)}
                  >
                    <Clock3 size={12} />
                    续读
                  </button>
                )}
              </div>
            )
          })}
        </div>
      </div>
      <div className="row mapActions">
        <span className="grow truncate">点击节点阅读 · 亮线为当前路径</span>
        <Btn icon={Minus} title="缩小分支图" click={() => scale(Math.max(0.35, zoom - 0.15))} />
        <Btn icon={LocateFixed} title="定位当前阅读页" click={() => center(zoom)} />
        <Btn icon={Plus} title="放大分支图" click={() => scale(Math.min(1.6, zoom + 0.15))} />
      </div>
    </>
  )
}
