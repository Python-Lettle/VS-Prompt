import { useState, useRef } from 'react'
import {
  ChevronRight,
  Clock3,
  FilePlus2,
  Folder,
  FolderOpen,
  FolderPlus,
  Layers,
  MessageSquare,
  Plus,
  Search,
  Star,
  Upload,
  MoreHorizontal,
  Trash2,
  Pencil,
  ChevronsDownUp,
} from 'lucide-react'
import { type Doc, type Item, uid } from './domain'
import {
  get,
  openDoc,
  createDoc,
  save,
  removeDoc,
  catalog,
  menu,
  locate,
  download,
  input,
  data,
  set,
  toast,
  read,
  write,
} from './store'
import { Btn, Arrow } from './ui'

export function Explorer({ c }: { c?: Doc }) {
  const { lib, docs, area, query, recent } = get()
  const [closed, update] = useState<Record<string, boolean>>(() => read('closed', {}))
  function collapse(next: typeof closed) {
    update(next)
    write('closed', next)
  }
  const file = useRef<HTMLInputElement>(null)
  const space = c?.workspace || lib.spaces[0]?.id
  function item(list: 'spaces' | 'templates' | 'folders', parent = '', old?: Item) {
    const name = prompt('名称', old?.name)?.trim()
    if (!name) return
    const text = list === 'templates' ? prompt('模板内容', old?.text) : old?.text || ''
    if (text === null) return
    const next = { id: old?.id || uid(), name, text, parent }
    catalog({
      ...lib,
      [list]: old ? lib[list].map((x) => (x === old ? next : x)) : [...lib[list], next],
    })
    collapse({ ...closed, [parent]: false })
  }
  function row(d: Doc) {
    function open() {
      const { tabs, idx } = get()
      openDoc(d, d.active, tabs[idx]?.view)
    }
    const actions = (e: React.MouseEvent) =>
      menu(e, [
        ['打开', open],
        [
          '重命名',
          () => {
            const title = prompt('会话名称', d.title)?.trim()
            if (title) save(d, { title })
          },
        ],
        [d.star ? '取消收藏' : '收藏', () => save(d, { star: !d.star })],
        ['导出 Markdown', () => download(d)],
        ['导出完整 JSON', () => download(d, true)],
        ['删除会话', () => removeDoc(d)],
      ])
    return (
      <div
        className={'entry row ' + (d.id === c?.id ? 'current' : '')}
        key={d.id}
        draggable
        onDragStart={(e) => e.dataTransfer.setData('conversation', d.id)}
        onClick={open}
        onContextMenu={actions}
        title={d.title}
      >
        <MessageSquare size={15} />
        <span className="truncate grow">{d.title}</span>
        {d.star && <Star size={13} fill="currentColor" className="gold" />}
        <button
          className="dots"
          aria-label="会话操作"
          onClick={(e) => {
            e.stopPropagation()
            actions(e)
          }}
        >
          <MoreHorizontal size={15} />
        </button>
      </div>
    )
  }
  function group(x: Item, i: number, root = x.id, level = 0) {
    const folder = level ? x.id : ''
    const children = docs.filter((d) => d.workspace === root && d.folder === folder)
    const sub = lib.folders.filter((f) => f.parent === x.id)
    const list = level ? 'folders' : 'spaces'
    function actions(e: React.MouseEvent) {
      menu(e, [
        ['新建会话', () => createDoc(root, folder)],
        ['新建文件夹', () => item('folders', x.id)],
        ['重命名', () => item(list, x.parent, x)],
        ...(!level
          ? [
              [
                '固定工作区上下文',
                () => {
                  const text = prompt('固定工作区上下文', x.text)
                  if (text != null)
                    catalog({
                      ...lib,
                      spaces: lib.spaces.map((y) => (x === y ? { ...x, text } : y)),
                    })
                },
              ] as [string, () => void],
            ]
          : []),
        [
          '删除',
          () => {
            if (children.length || sub.length) return toast('请先移出其中的会话和文件夹')
            if (confirm('确定删除 ' + x.name + '？'))
              catalog({ ...lib, [list]: lib[list].filter((y) => y !== x) })
          },
        ],
      ])
    }
    const Icon = closed[x.id] ? Folder : FolderOpen
    return (
      <div
        key={x.id}
        className={level ? 'subfolder' : 'space'}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          e.stopPropagation()
          const d = docs.find((y) => y.id === e.dataTransfer.getData('conversation'))
          if (d) {
            save(d, { workspace: root, folder })
            collapse({ ...closed, [x.id]: false })
          }
        }}
      >
        <div
          className="row folder"
          onContextMenu={actions}
          onClick={() => collapse({ ...closed, [x.id]: !closed[x.id] })}
        >
          <Arrow closed={closed[x.id]} />
          <Icon size={17} color={['var(--blue)', 'var(--purple)', 'var(--gold)'][i % 3]} />
          <span className="truncate grow">{x.name}</span>
          <button
            className="dots"
            title="文件夹操作"
            onClick={(e) => {
              e.stopPropagation()
              actions(e)
            }}
          >
            <MoreHorizontal size={16} />
          </button>
          <button
            className="dots"
            title="在此新建会话"
            onClick={(e) => {
              e.stopPropagation()
              createDoc(root, folder)
            }}
          >
            <Plus size={16} />
          </button>
        </div>
        {!closed[x.id] && (
          <>
            {sub.map((y) => group(y, i, root, level + 1))}
            {children.map(row)}
          </>
        )}
      </div>
    )
  }
  const q = query.trim().toLowerCase()
  const matches = (t: string) => t.toLowerCase().includes(q)
  return (
    <div className="side explorer">
      <div className="row sideHead">
        <b className="grow">{['资源管理器', '全局搜索', '', '收藏夹', 'Prompt 模板'][area]}</b>
        {area === 0 ? (
          <>
            <Btn title="新建会话" icon={FilePlus2} click={() => createDoc(space)} />
            <Btn
              title="新建文件夹"
              icon={FolderPlus}
              click={() => (space ? item('folders', space) : toast('请先新建工作区'))}
            />
            <Btn
              title="更多资源操作"
              icon={MoreHorizontal}
              click={(e) =>
                menu(e, [
                  ['新建工作区', () => item('spaces')],
                  ['从 JSON 恢复', () => file.current?.click()],
                  [
                    '折叠全部',
                    () => collapse(Object.fromEntries(lib.spaces.map((s) => [s.id, true]))),
                  ],
                ])
              }
            />
          </>
        ) : (
          area === 4 && <Btn title="新建模板" icon={Plus} click={() => item('templates')} />
        )}
      </div>
      <input
        type="file"
        hidden
        accept=".json"
        ref={file}
        onChange={async (e) => {
          try {
            const f = e.target.files?.[0]
            if (f) await createDoc(space, '', JSON.parse(await f.text()))
          } catch {
            toast('无效的会话 JSON')
          }
          e.target.value = ''
        }}
      />
      {area === 0 ? (
        <>
          <div className="row minihead">
            <Layers size={14} />
            工作区
            <span className="grow" />
            <Btn
              title="导入对话"
              size={14}
              icon={Upload}
              click={() => set({ popup: '导入对话' })}
            />
            <Btn
              title="折叠工作区"
              size={14}
              icon={ChevronsDownUp}
              click={() =>
                collapse(
                  lib.spaces.every((s) => closed[s.id])
                    ? {}
                    : Object.fromEntries(lib.spaces.map((s) => [s.id, true])),
                )
              }
            />
            <Btn icon={Plus} title="新建工作区" click={() => item('spaces')} />
          </div>
          <div className="grow scroll">{lib.spaces.map((s, i) => group(s, i))}</div>
          <details className="recent">
            <summary className="row">
              <ChevronRight size={15} />
              <Clock3 size={14} />
              最近访问
            </summary>
            {recent
              .map((id) => docs.find((d) => d.id === id))
              .filter(Boolean)
              .map((d) => row(d!))}
          </details>
        </>
      ) : area === 4 ? (
        <div className="scroll">
          {lib.templates.map((x) => (
            <div className="template" key={x.id}>
              <div className="row">
                <b className="grow">{x.name}</b>
                <Btn title="编辑" icon={Pencil} click={() => item('templates', '', x)} />
                <Btn
                  title="删除"
                  icon={Trash2}
                  click={() => {
                    if (confirm('删除模板？'))
                      catalog({ ...lib, templates: lib.templates.filter((t) => t !== x) })
                  }}
                />
              </div>
              <button
                onClick={() => {
                  if (c) {
                    input(c, { draft: data(c).draft + x.text })
                    openDoc(c, c.active, 'chat')
                  }
                }}
              >
                {x.text}
              </button>
            </div>
          ))}
        </div>
      ) : (
        <div className="scroll results">
          {area === 1 && (
            <label className="row search">
              <Search size={15} />
              <input
                autoFocus
                placeholder="搜索会话和历史消息"
                value={query}
                onChange={(e) => set({ query: e.target.value })}
              />
            </label>
          )}
          {docs.map((d) => {
            const messages = Object.values(d.messages).filter((m) =>
              area === 3 ? m.star : q && matches(m.raw_markdown),
            )
            const favs = area === 3 ? d.marks.filter((x) => x.kind === 'favorite') : []
            if (!messages.length && !favs.length && !(area === 3 ? d.star : matches(d.title)))
              return null
            return (
              <div key={d.id}>
                {row(d)}
                {messages.map((m) => (
                  <button key={m.id} onClick={() => locate(d, m.id)}>
                    {m.raw_markdown.slice(
                      Math.max(0, m.raw_markdown.toLowerCase().indexOf(q) - 10),
                    )}
                  </button>
                ))}
                {favs.map((x) => (
                  <button key={x.id} onClick={() => locate(d, x.source, x.block)}>
                    {x.text}
                  </button>
                ))}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
