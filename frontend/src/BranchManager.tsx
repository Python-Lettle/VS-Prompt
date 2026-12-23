import { useState } from 'react'
import { path, route, type Doc } from './domain'
import { editBranch, type Operation } from './branchEdit'
import { commitStructure, get, openDoc, set, toast } from './store'

export function BranchManager({ c }: { c: Doc }) {
  const selected = get().jump?.mid
  const [id, select] = useState(selected ? route(c, selected) : c.active)
  const b = c.branches[id] ?? c.branches.main
  const [name, rename] = useState(b.name)
  const [note, annotate] = useState(b.note ?? '')
  const [mid, choose] = useState(selected ?? b.head ?? '')
  const m = c.messages[mid]
  const [text, edit] = useState(m?.raw_markdown ?? '')
  const [error, fail] = useState('')
  const [busy, pending] = useState(false)
  const ms = path(c, b.head)
  const [action, mode] = useState('edit')
  function pick(key: string) {
    choose(key)
    edit(c.messages[key]?.raw_markdown ?? '')
    mode('edit')
    fail('')
  }
  async function apply(op: Operation, question = '') {
    try {
      const next = editBranch(c, id, op)
      const removed = Object.keys(c.messages).filter((key) => !next.messages[key]).length
      const lost = c.marks.length - next.marks.length
      if (
        question &&
        !confirm(
          question +
            (removed > 0 ? '\n将移除 ' + removed + ' 条独有消息。' : '') +
            (lost ? '\n将移除 ' + lost + ' 条受影响的标记。' : '') +
            '\n其他分支的消息将保留。',
        )
      )
        return
      pending(true)
      await commitStructure(c, next, op.type === 'promote' ? id : undefined)
      set({ popup: '' })
      if (op.type === 'create' || op.type === 'promote')
        openDoc(next, next.active, get().tabs[get().idx]?.view)
      toast('已更新分支')
    } catch (e) {
      fail(e instanceof Error ? e.message : String(e))
    } finally {
      pending(false)
    }
  }
  return (
    <fieldset disabled={busy} className="fields branchManager">
      <label>
        选择分支
        <select
          value={id}
          onChange={(e) => {
            const key = e.target.value,
              branch = c.branches[key]
            select(key)
            rename(branch.name)
            annotate(branch.note ?? '')
            pick(branch.head ?? '')
          }}
        >
          {Object.entries(c.branches).map(([key, v]) => (
            <option key={key} value={key}>
              {key === 'main' ? '主线 · ' : v.anchor ? '追问 · ' : ''}
              {v.name}（{path(c, v.head).length} 条）
            </option>
          ))}
        </select>
      </label>
      <div className="row">
        <label>
          分支名
          <input value={name} onChange={(e) => rename(e.target.value)} />
        </label>
        <label>
          备注
          <input value={note} onChange={(e) => annotate(e.target.value)} />
        </label>
        <button className="primary" onClick={() => apply({ type: 'rename', name, note })}>
          保存信息
        </button>
      </div>
      <div className="row">
        <button onClick={() => openDoc(c, id, get().tabs[get().idx]?.view)}>打开分支</button>
        {b.anchor ? (
          <button
            onClick={() =>
              apply({ type: 'detach' }, '将追问转为普通分支？原文下方将不再内嵌显示它。')
            }
          >
            转为普通分支
          </button>
        ) : (
          id !== 'main' && (
            <button
              onClick={() =>
                apply({ type: 'promote' }, '设为主分支？原主分支会保留，后续同步将追加到新主分支。')
              }
            >
              设为主分支
            </button>
          )
        )}
        {id !== 'main' ? (
          <button
            className="danger"
            onClick={() => apply({ type: 'delete' }, '删除分支「' + b.name + '」及其草稿？')}
          >
            删除分支
          </button>
        ) : (
          <small>删除前请先将其他分支设为主分支</small>
        )}
      </div>
      <hr />
      <label>
        路径中的消息
        <select value={mid} onChange={(e) => pick(e.target.value)}>
          {!ms.length && <option value="">空分支</option>}
          {ms.map((item, i) => (
            <option value={item.id} key={item.id}>
              {i + 1} · {item.role === 'user' ? '你' : 'AI'} · {item.raw_markdown.slice(0, 48)}
            </option>
          ))}
        </select>
      </label>
      <div className="row">
        <button
          onClick={() => {
            const title = prompt('新分支名称')
            if (title) apply({ type: 'create', head: mid || null, name: title })
          }}
        >
          从此处新建分支
        </button>
        {m && (
          <>
            {mid !== b.head && (
              <button onClick={() => apply({ type: 'trim', mid }, '保留此条并截去本分支后文？')}>
                截断后文
              </button>
            )}
            <button
              className="danger"
              onClick={() => apply({ type: 'remove', mid }, '删除这条消息并接回后文？')}
            >
              删除此条
            </button>
            {m.role === 'user' && (
              <button
                className="danger"
                onClick={() => apply({ type: 'turn', mid }, '删除这轮提问与紧随的回答并接回后文？')}
              >
                删除本轮
              </button>
            )}
          </>
        )}
      </div>
      <label>
        消息操作
        <select
          value={action}
          onChange={(e) => {
            mode(e.target.value)
            edit(e.target.value === 'edit' ? (m?.raw_markdown ?? '') : '')
          }}
        >
          <option value="edit">编辑选中消息</option>
          {m && (
            <>
              <option value="insert-user">在选中消息后插入提问</option>
              <option value="insert-assistant">在选中消息后插入回答</option>
            </>
          )}
          <option value="user">在末尾追加提问</option>
          <option value="assistant">在末尾追加回答</option>
        </select>
      </label>
      <textarea
        aria-label="消息正文"
        rows={6}
        value={text}
        onChange={(e) => edit(e.target.value)}
      />
      <small>仅修改所选分支。共享消息会自动复制，历史回答不会重新生成。</small>
      {error && (
        <p role="alert" className="warn">
          {error}
        </p>
      )}
      <button
        className="primary"
        disabled={!text.trim() || (action === 'edit' && (!m || text === m.raw_markdown))}
        onClick={() =>
          action === 'edit'
            ? apply({ type: 'edit', mid, text }, '保存对这条消息的修改？')
            : action.startsWith('insert-')
              ? apply({
                  type: 'insert',
                  mid,
                  role: action === 'insert-user' ? 'user' : 'assistant',
                  text,
                })
              : apply({ type: 'append', role: action === 'user' ? 'user' : 'assistant', text })
        }
      >
        {action === 'edit' ? '保存消息' : action.startsWith('insert-') ? '插入消息' : '追加消息'}
      </button>
    </fieldset>
  )
}
