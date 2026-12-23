import CodeMirror from '@uiw/react-codemirror'
import { markdown } from '@codemirror/lang-markdown'
import { EditorView, keymap } from '@codemirror/view'
import { Prec } from '@codemirror/state'
import { indentWithTab } from '@codemirror/commands'
import { useMemo, useState } from 'react'
import {
  ArrowUp,
  ChevronDown,
  Cpu,
  Maximize2,
  Minimize2,
  Plus,
  SlidersHorizontal,
  Square,
  X,
  Quote,
  GitBranch,
} from 'lucide-react'
import type { Doc } from './domain'
import {
  get,
  input,
  menu,
  send,
  set,
  useDraft,
  changeTab,
  selectBranch,
  branch,
  deleteBranch,
  save,
  toast,
  current,
} from './store'
import { Btn } from './ui'
export function Editor({ c }: { c: Doc }) {
  const d = useDraft(c)
  const [big, expand] = useState(false)
  const { busy, lib, model, light } = get()
  const extensions = useMemo(
    () => [
      markdown(),
      EditorView.lineWrapping,
      Prec.highest(
        keymap.of([
          indentWithTab,
          {
            key: 'Enter',
            run: (v) => {
              if (v.composing) return false
              const doc = current()
              if (doc) send(doc)
              return true
            },
          },
        ]),
      ),
    ],
    [],
  )
  const b = c.branches[c.active]
  return (
    <div className={'composer ' + (big ? 'big' : '')}>
      {d.refs.map((r, i) => (
        <div className="row ref" key={i}>
          <Quote size={14} />
          <span className="grow truncate">{r.text}</span>
          <Btn
            title="移除引用"
            icon={X}
            click={() => input(c, { refs: d.refs.filter((_, j) => i !== j) })}
          />
        </div>
      ))}
      <Btn
        title={big ? '缩小编辑器' : '放大编辑器'}
        cls="expand"
        icon={big ? Minimize2 : Maximize2}
        click={() => expand(!big)}
      />
      <CodeMirror
        value={d.draft}
        extensions={extensions}
        placeholder="输入 Prompt，Shift + Enter 换行…"
        theme={light ? 'light' : 'dark'}
        onChange={(v) => input(c, { draft: v })}
        basicSetup={{
          lineNumbers: false,
          foldGutter: false,
          highlightActiveLine: false,
          highlightActiveLineGutter: false,
          autocompletion: false,
        }}
      />
      <div className="row inputbar">
        <Btn
          title="添加引用或模板"
          icon={Plus}
          size={18}
          click={(e) =>
            menu(e, [
              ['引用历史消息', () => set({ right: true, panel: 1 })],
              ['Prompt 模板', () => set({ area: 4, left: true })],
              ['预览请求', () => set({ popup: '请求预览' })],
            ])
          }
        />
        <i />
        <Btn
          title="选择模型"
          icon={Cpu}
          click={(e) =>
            menu(
              e,
              lib.models.map((m) => [m.model, () => set({ model: m.id })]),
            )
          }
        >
          {lib.models.find((m) => m.id === model)?.model}
          <ChevronDown size={13} />
        </Btn>
        <Btn title="模型参数" icon={SlidersHorizontal} click={() => set({ popup: '模型设置' })} />
        <span className="grow" />
        <Btn
          title="分支管理"
          icon={GitBranch}
          size={14}
          click={(e) =>
            menu(e, [
              ...Object.entries(c.branches).map(
                ([id, b]) => [b.name, () => selectBranch(c, id)] as [string, () => void],
              ),
              ['新建分支', () => branch(c, b.head)],
              [
                '重命名分支',
                () => {
                  const name = prompt('分支名', b.name)
                  if (name) save(c, { branches: { ...c.branches, [c.active]: { ...b, name } } })
                },
              ],
              ['删除分支', () => deleteBranch(c)],
              ['查看图谱', () => changeTab({ view: 'graph' })],
            ])
          }
        >
          <span className="truncate">{b.name}</span>
          <ChevronDown size={13} />
        </Btn>
        <Btn
          cls="send"
          size={19}
          title={busy ? '停止生成' : '发送'}
          icon={busy ? Square : ArrowUp}
          click={() => {
            if (busy) busy.ctrl.abort()
            else if (d.draft.trim()) {
              send(c)
              expand(false)
            } else toast('请先输入 Prompt')
          }}
        />
      </div>
    </div>
  )
}
