import { useState } from 'react'
import { api, createDoc, get } from './store'
import { convert, importUrl, parseSource } from './transcript'
import { source, publicLink } from './snapshot'
import { path, type Doc } from './domain'

export function ImportChat({ workspace }: { workspace?: string }) {
  const [space, choose] = useState(workspace || get().lib.spaces[0]?.id)
  const [text, edit] = useState('')
  const [sources, list] = useState<ReturnType<typeof parseSource>>([])
  const [preview, show] = useState<Doc>()
  const [error, fail] = useState('')
  const [busy, setBusy] = useState(false)
  function reset() {
    fail('')
    list([])
    show(undefined)
  }
  function pick(items: typeof sources, index: number) {
    fail('')
    show(undefined)
    try {
      show(convert(items[index], space))
    } catch (e) {
      fail(e instanceof Error ? e.message : String(e))
    }
  }
  async function load(file?: File) {
    reset()
    setBusy(true)
    try {
      const url = file ? undefined : importUrl(text)
      const items = file
        ? parseSource(await file.text())
        : url
          ? [await (await api('import/share', { url })).json()]
          : parseSource(text)
      if (!items.length) throw Error('没有找到会话')
      if (url) {
        const imported = convert(items[0], space)
        imported.share = await source(publicLink(url), path(imported))
        show(imported)
      } else pick(items, 0)
      list(items)
    } catch (e) {
      fail(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="fields">
      <label>
        目标工作区
        <select className="block w-full" value={space} onChange={(e) => choose(e.target.value)}>
          {get().lib.spaces.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        ChatGPT 公开分享链接或对话正文
        <textarea
          rows={5}
          placeholder={'https://chatgpt.com/share/…\n\n用户：什么是注意力机制？\nChatGPT：…'}
          value={text}
          disabled={busy}
          onChange={(e) => {
            reset()
            edit(e.target.value)
          }}
        />
      </label>
      <div className="row">
        <button disabled={busy || !text.trim()} onClick={() => load()}>
          {busy ? '处理中…' : '解析并预览'}
        </button>
        <span className="grow" />
        <label className="cursor-pointer accent">
          选择 JSON / TXT / MD
          <input
            hidden
            style={{ display: 'none' }}
            type="file"
            accept=".json,.txt,.md"
            disabled={busy}
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) {
                edit('')
                load(f)
              }
              e.target.value = ''
            }}
          />
        </label>
      </div>
      <p>
        私人对话可粘贴带角色标签的正文，或选择解压后的
        conversations.json。仅导入所选对话当前路径的文字，不含附件。请核对预览。
      </p>
      {sources.length > 1 && (
        <select aria-label="选择对话" onChange={(e) => pick(sources, Number(e.target.value))}>
          {sources.map((s, i) => (
            <option key={i} value={i}>
              {s?.title || '会话 ' + (i + 1)}
            </option>
          ))}
        </select>
      )}
      {error && (
        <p role="alert" className="warn">
          {error}
        </p>
      )}
      {preview && (
        <>
          <label>
            会话标题
            <input
              value={preview.title}
              onChange={(e) => show({ ...preview, title: e.target.value })}
            />
          </label>
          <div className="scroll" style={{ maxHeight: 200 }}>
            {Object.values(preview.messages).map((m) => (
              <div className="check whitespace-pre-wrap break-words" key={m.id}>
                <b className="accent">{m.role === 'user' ? '你' : 'AI'}</b>　{m.raw_markdown}
              </div>
            ))}
          </div>
          <button
            className="primary"
            disabled={!space || !preview.title.trim() || busy}
            onClick={async () => {
              setBusy(true)
              try {
                await createDoc(space, '', preview)
              } finally {
                setBusy(false)
              }
            }}
          >
            导入为新会话（{Object.keys(preview.messages).length} 条消息）
          </button>
        </>
      )}
    </div>
  )
}
