import { ShareSync } from './ShareSync'
import { BranchManager } from './BranchManager'
import { ImportChat } from './ImportChat'
import * as Dialog from '@radix-ui/react-dialog'
import { useState } from 'react'
import { Plus, X } from 'lucide-react'
import { uid, type Doc } from './domain'
import {
  api,
  get,
  set,
  catalog,
  toast,
  openDoc,
  read,
  write,
  createDoc,
  changeTab,
  download,
} from './store'
import { defaults } from './Book'
import { Btn } from './ui'
function Models() {
  const { lib, model } = get()
  const [models, update] = useState(lib.models)
  const [id, select] = useState(model)
  const [secrets, keys] = useState<Record<string, string>>({})
  const m = models.find((x) => x.id === id)!
  function edit(k: string, v: string | number) {
    update(models.map((x) => (x === m ? { ...x, [k]: v } : x)))
  }
  async function persist(test = false) {
    if (
      models.some(
        (x) =>
          !x.model ||
          !Number.isInteger(x.limit) ||
          !Number.isInteger(x.window) ||
          x.limit < 1 ||
          x.window < 1 ||
          x.temperature < 0 ||
          x.temperature > 2 ||
          (x.id !== 'mock' && !/^https?:\/\//.test(x.base)),
      )
    )
      return toast('检查模型名称、地址及参数范围')
    await catalog({ ...lib, models }, secrets)
    if (get().error) return
    set({ model: id })
    if (test) {
      toast('正在测试连接…')
      try {
        await api('test/' + id, {})
        toast('连接成功')
      } catch (e) {
        toast(String(e))
      }
    } else {
      set({ popup: '' })
      toast('设置已保存')
    }
  }
  return (
    <div className="fields">
      <div className="row">
        <select className="grow" value={id} onChange={(e) => select(e.target.value)}>
          {models.map((x) => (
            <option value={x.id} key={x.id}>
              {x.name} · {x.model}
            </option>
          ))}
        </select>
        <Btn
          icon={Plus}
          title="添加模型"
          click={() => {
            const next = { ...models[1], id: uid(), name: '新服务商' }
            update([...models, next])
            select(next.id)
          }}
        >
          添加模型
        </Btn>
      </div>
      {id === 'mock' ? (
        <p>Mock 模式使用本地预设 Markdown，无需密钥。</p>
      ) : (
        <>
          <label>
            服务商名称
            <input value={m.name} onChange={(e) => edit('name', e.target.value)} />
          </label>
          <label>
            Base URL
            <input value={m.base} onChange={(e) => edit('base', e.target.value)} />
          </label>
          <label>
            API Key · 仅在后端进程中保存
            <input
              type="password"
              autoComplete="off"
              placeholder="留空保留现有密钥，本地服务可不填"
              value={secrets[id] || ''}
              onChange={(e) => keys({ ...secrets, [id]: e.target.value })}
            />
          </label>
          <label>
            Model Name
            <input value={m.model} onChange={(e) => edit('model', e.target.value)} />
          </label>
        </>
      )}
      <div className="row">
        {(['temperature', 'limit', 'window'] as const).map((k, i) => (
          <label key={k}>
            {['Temperature', 'Max Output Tokens', 'Context Window'][i]}
            <input
              type="number"
              step={i ? 1 : 0.1}
              value={m[k]}
              onChange={(e) => edit(k, Number(e.target.value))}
            />
          </label>
        ))}
      </div>
      <label>
        系统提示词
        <textarea value={m.system} onChange={(e) => edit('system', e.target.value)} />
      </label>
      <div className="row">
        <button onClick={() => persist(true)}>保存并测试连接</button>
        <span className="grow" />
        <button className="primary" onClick={() => persist()}>
          保存并使用
        </button>
      </div>
    </div>
  )
}
function Reader() {
  const [p, update] = useState(read('reader', defaults))
  function edit(k: string, v: string | boolean | number) {
    const next = { ...p, [k]: v }
    update(next)
    write('reader', next)
    set({})
  }
  return (
    <div className="fields">
      {(['size', 'line', 'width'] as const).map((k, i) => (
        <label key={k}>
          {['字号', '行距', '宽度'][i]} · {p[k]}
          <input
            type="range"
            value={p[k]}
            min={[14, 1.4, 420][i]}
            max={[28, 2.6, 1000][i]}
            step={[1, 0.05, 10][i]}
            onChange={(e) => edit(k, Number(e.target.value))}
          />
        </label>
      ))}
      {(['serif', 'questions', 'threads'] as const).map((k, i) => (
        <label className="row" key={k}>
          <input type="checkbox" checked={p[k]} onChange={() => edit(k, !p[k])} />
          {['衬线字体', '显示用户问题', '显示内嵌追问'][i]}
        </label>
      ))}
      <select value={p.theme} onChange={(e) => edit('theme', e.target.value)}>
        {['深色', '浅色', '纸张'].map((t) => (
          <option key={t}>{t}</option>
        ))}
      </select>
    </div>
  )
}
function Palette({ c }: { c?: Doc }) {
  const [q, filter] = useState('')
  const commands: [string, () => void][] = [
    ['新建会话', () => createDoc(c?.workspace)],
    ['模型设置', () => set({ popup: '模型设置' })],
    ['切换主题', () => set({ light: !get().light })],
    ['全局搜索', () => set({ area: 1, left: true, query: q })],
  ]
  if (c)
    commands.push(
      ['会话图谱', () => changeTab({ view: 'graph' })],
      ['阅读视图', () => changeTab({ view: 'book' })],
      ['导出 Markdown', () => download(c)],
      ['导出 JSON', () => download(c, true)],
    )
  get().docs.forEach((d) => commands.push([d.title, () => openDoc(d)]))
  const results = commands.filter(([n]) => n.toLowerCase().includes(q.toLowerCase()))
  function run(fn: () => void) {
    set({ popup: '' })
    fn()
  }
  return (
    <div className="palette">
      <input
        autoFocus
        value={q}
        onChange={(e) => filter(e.target.value)}
        placeholder="搜索会话或执行命令…"
        onKeyDown={(e) => {
          if (e.key === 'Enter' && results.length) run(results[0][1])
        }}
      />
      {results.map(([n, fn], i) => (
        <button key={i} onClick={() => run(fn)}>
          {n}
        </button>
      ))}
      {q && <button onClick={() => run(commands[3][1])}>在历史消息中搜索「{q}」</button>}
    </div>
  )
}
export default function Dialogs({ c }: { c?: Doc }) {
  const { popup, preview } = get()
  return (
    <Dialog.Root
      open={!!popup}
      onOpenChange={(v) => {
        if (!v) set({ popup: '' })
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content className="modal" aria-describedby={undefined}>
          <div className="row">
            <Dialog.Title className="grow">{popup}</Dialog.Title>
            <Btn icon={X} title="关闭弹窗" click={() => set({ popup: '' })} />
          </div>
          {popup === '同步共享对话' && c ? (
            <ShareSync c={c} />
          ) : popup === '管理所有分支' && c ? (
            <BranchManager c={c} />
          ) : popup === '导入对话' ? (
            <ImportChat workspace={c?.workspace} />
          ) : popup === '模型设置' ? (
            <Models />
          ) : popup === '阅读设置' ? (
            <Reader />
          ) : popup === '请求预览' ? (
            <pre>{JSON.stringify(preview?.payload, null, 2)}</pre>
          ) : (
            <Palette c={c} />
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
