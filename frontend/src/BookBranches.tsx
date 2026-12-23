import { useEffect, useMemo, useRef, useState } from 'react'
import { GitBranch, ChevronUp, Undo2, X } from 'lucide-react'
import { readingBranches, type Doc } from './domain'
import { read, readBranch } from './store'
import { BranchMap } from './BranchMap'
import { Btn } from './ui'

export function BookBranches({ c, index }: { c: Doc; index: number }) {
  const [open, toggle] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const branches = useMemo(() => readingBranches(c), [c.messages, c.branches, c.active])
  const nearby = branches.filter((b) => b.origin === index)
  const previousId = read('previousBook:' + c.id, '')
  const previous = branches.find((b) => b.id === previousId)
  useEffect(() => {
    if (!open) return
    function outside(e: PointerEvent) {
      if (!box.current?.contains(e.target as Node)) toggle(false)
    }
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.stopPropagation()
        toggle(false)
        trigger.current?.focus()
      }
    }
    document.addEventListener('pointerdown', outside)
    window.addEventListener('keydown', escape, true)
    return () => {
      document.removeEventListener('pointerdown', outside)
      window.removeEventListener('keydown', escape, true)
    }
  }, [open])
  if (!branches.length) return null
  return (
    <div className="bookBranches" ref={box}>
      <button
        className="row branchTrigger"
        ref={trigger}
        title={'切换阅读分支 · ' + c.branches[c.active].name}
        aria-label="切换阅读分支"
        aria-expanded={open}
        onClick={() => toggle(!open)}
      >
        <GitBranch size={16} />
        <span className="truncate">{c.branches[c.active].name}</span>
        {nearby.length > 0 && <b title="本页可切换的分支">{nearby.length}</b>}
        <ChevronUp size={13} />
      </button>
      {previous && (
        <Btn
          cls="quickReturn"
          icon={Undo2}
          title={'返回分支 · ' + previous.name}
          click={() => readBranch(c, previous.id)}
        />
      )}
      {open && (
        <div className="branchPicker" role="dialog" aria-label="阅读分支">
          <div className="row">
            <GitBranch size={15} />
            <strong className="grow truncate">分支图 · 第 {index + 1} 页</strong>
            <Btn title="关闭分支图" icon={X} click={() => toggle(false)} />
          </div>
          {previous && (
            <button className="row resumeBranch" onClick={() => readBranch(c, previous.id)}>
              <Undo2 size={14} />
              <span className="truncate">返回 {previous.name} 的阅读位置</span>
            </button>
          )}
          <BranchMap c={c} branches={branches} index={index} close={() => toggle(false)} />
        </div>
      )}
    </div>
  )
}
