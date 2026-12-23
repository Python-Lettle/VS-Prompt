import { useEffect, useRef, useState } from 'react'
import { type Doc } from './domain'
import { convert } from './transcript'
import { publicLink, syncPlan } from './snapshot'
import { api, commitStructure, doc, get, set, toast } from './store'

export function ShareSync({ c }: { c: Doc }) {
  const [text, edit] = useState(c.share?.url ?? '')
  const [busy, pending] = useState(false)
  const [status, report] = useState('')
  const [error, fail] = useState('')
  const controller = useRef<AbortController | null>(null)
  async function sync() {
    pending(true)
    fail('')
    report('')
    try {
      if (get().busy?.id === c.id) throw Error('请先停止生成')
      const url = publicLink(text)
      const request = new AbortController()
      controller.current = request
      const remote = convert(
        await (await api('import/share', { url }, 'POST', request.signal)).json(),
        c.workspace,
      )
      const { next, added } = await syncPlan(c, remote, url)
      if (request.signal.aborted || get().popup !== '同步共享对话') return
      if (doc(c.id)?.messages !== c.messages) throw Error('本地消息已改变，请重新同步')
      const changed = c.share?.url !== url
      if (!added.length && !changed) {
        report('分享页暂无新增消息。请在 ChatGPT 更新分享，或粘贴新的完整分享链接。')
        return
      }
      if (
        changed &&
        !confirm(
          '已匹配「' + remote.title + '」。绑定此链接并向主分支追加 ' + added.length + ' 条消息？',
        )
      )
        return
      await commitStructure(c, next)
      set({ popup: '' })
      toast(
        added.length
          ? '已向主分支追加 ' + added.length + ' 条消息'
          : '已绑定分享链接，暂无新增消息',
      )
    } catch (e) {
      fail(e instanceof Error ? e.message : String(e))
    } finally {
      pending(false)
    }
  }
  useEffect(() => {
    if (c.share) void sync()
    return () => controller.current?.abort()
  }, [])
  return (
    <div className="fields">
      <p>仅将新增消息追加到主分支，保留本地内容和其他分支。个人账号需要先在 ChatGPT 更新分享。</p>
      <label>
        公开分享链接
        <input
          value={text}
          disabled={busy}
          placeholder="https://chatgpt.com/share/…"
          onChange={(e) => {
            edit(e.target.value)
            fail('')
            report('')
          }}
        />
      </label>
      {error && (
        <p role="alert" className="warn">
          {error}
        </p>
      )}
      {status && <p role="status">{status}</p>}
      <button className="primary" disabled={busy || !text.trim()} onClick={sync}>
        {busy ? '正在核对分享历史…' : c.share?.url === text ? '再次同步' : '核对并绑定链接'}
      </button>
    </div>
  )
}
