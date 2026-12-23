import { useState } from 'react'
import { ReactFlow, Background, Controls, MiniMap, type Node, type Edge } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import dagre from '@dagrejs/dagre'
import { GitBranch, Network, Star, UserRound, Bot, X, Waypoints, Undo2 } from 'lucide-react'
import { type Doc, path, route } from './domain'
import { set, get, branch, menu, openDoc, save, toast } from './store'
import { RelationEditor } from './RelationEditor'
import { moveOptions, reparent } from './relations'
import { Btn } from './ui'

export default function Graph({ c }: { c: Doc }) {
  const [hidden, hide] = useState<string[]>([])
  const [id, pick] = useState(get().jump?.mid || '')
  const [layout, reset] = useState(0)
  const [viewport, keepViewport] = useState<{ x: number; y: number; zoom: number }>()
  const [editing, edit] = useState(false)
  const [child, select] = useState('')
  const [parent, target] = useState('')
  const [history, remember] = useState<{ id: string; previous: string; added?: string }[]>([])
  const options = child ? moveOptions(c, child) : undefined
  const candidates = new Set(options?.parents.map((m) => m.id))
  function start(key = '', up = '') {
    if (get().busy?.id === c.id) return toast('请先停止生成')
    if (key) {
      try {
        const { parents } = moveOptions(c, key)
        if (!parents.length) return toast('没有可用上级，请选择更靠后的节点')
        if (up && !parents.some((m) => m.id === up))
          return toast('请选择子树外的其他上级，提问和回答需交替连接')
      } catch (e) {
        return toast((e as Error).message)
      }
    }
    pick('')
    set({ jump: undefined })
    edit(true)
    select(key)
    if (up) hide([])
    target(up)
  }
  function close() {
    edit(false)
    select('')
    target('')
  }
  function choose(key: string) {
    if (!child) return start(key)
    if (child === key) return start()
    if (key && !candidates.has(key))
      return toast('请点击高亮的可用上级，不能连接自身、后代或同类节点')
    if (key) hide([])
    target(key)
  }
  function apply() {
    if (get().busy?.id === c.id) return toast('请先停止生成')
    const next = reparent(c, child, parent)
    const added = Object.keys(next.branches).find((key) => !c.branches[key])
    remember([...history.slice(-19), { id: child, previous: c.messages[child].parent_id!, added }])
    save(c, { messages: next.messages, branches: next.branches })
    hide([])
    close()
    keepViewport(undefined)
    reset(layout + 1)
    set({ jump: { mid: child } })
  }
  function undo() {
    const previous = history.at(-1)
    if (!previous || get().busy?.id === c.id) return
    const branches = { ...c.branches }
    if (previous.added) delete branches[previous.added]
    const moved = c.messages[previous.id]
    save(c, {
      messages: {
        ...c.messages,
        [moved.id]: {
          ...moved,
          parent_id: previous.previous,
          updated_at: new Date().toISOString(),
        },
      },
      branches,
    })
    remember(history.slice(0, -1))
    close()
    pick('')
    set({ jump: undefined })
    hide([])
    keepViewport(undefined)
    reset(layout + 1)
  }
  const active = new Set(path(c).map((m) => m.id))
  const main = new Set(path(c, c.branches.main.head).map((m) => m.id))
  const g = new dagre.graphlib.Graph()
    .setGraph({ rankdir: 'TB', nodesep: 32, ranksep: 46 })
    .setDefaultEdgeLabel(() => ({}))
  const edges: Edge[] = []
  const all = Object.values(c.messages)
  const labels = new Map<string, string>()
  const counts = new Map<string, number>()
  for (const b of Object.values(c.branches))
    for (const msg of path(c, b.head)) if (!labels.has(msg.id)) labels.set(msg.id, b.name)
  for (const m of all) if (m.parent_id) counts.set(m.parent_id, (counts.get(m.parent_id) || 0) + 1)
  const nodes: Node[] = []
  const toggle = (key: string) =>
    hide(hidden.includes(key) ? hidden.filter((h) => h !== key) : [...hidden, key])
  for (const m of all) {
    if (hidden.length && path(c, m.parent_id).some((p) => hidden.includes(p.id))) continue
    const count = counts.get(m.id) || 0
    const user = m.role === 'user',
      Icon = user ? UserRound : Bot
    g.setNode(m.id, { width: 222, height: 104 })
    const chosen = m.id === child || m.id === parent
    nodes.push({
      id: m.id,
      position: { x: 0, y: 0 },
      data: {
        label: (
          <div className={'graphnode ' + (user ? 'u' : '')}>
            <div className="row">
              <Icon size={16} />
              {user ? '你' : 'VS Prompt'}
              {m.star && <Star className="gold" size={13} />}
              <span className="grow" />
              {m.status !== 'done'
                ? m.status
                : active.has(m.id)
                  ? '活动路径'
                  : labels.get(m.id)?.slice(0, 6)}
              <button
                className="nodrag row"
                title="折叠子树"
                onClick={(e) => {
                  e.stopPropagation()
                  toggle(m.id)
                }}
              >
                {hidden.includes(m.id) ? '+' : <GitBranch size={12} />} {count}
              </button>
            </div>
            <p>{m.raw_markdown.slice(0, 80).replace(/[*#>]/g, '')}</p>
          </div>
        ),
      },
      style: {
        width: 222,
        height: 104,
        padding: 0,
        borderColor: active.has(m.id)
          ? 'var(--accent)'
          : main.has(m.id)
            ? 'var(--blue)'
            : 'var(--line)',
        outline: chosen
          ? '3px solid var(--accent)'
          : candidates.has(m.id)
            ? '2px dashed var(--accent)'
            : undefined,
        opacity: child ? (chosen || candidates.has(m.id) ? 1 : 0.45) : active.has(m.id) ? 1 : 0.76,
      },
    })
    if (m.parent_id) {
      const proposed = m.id === child && !!parent
      const source = proposed ? parent : m.parent_id
      g.setEdge(source, m.id)
      edges.push({
        id: m.id,
        source,
        animated: proposed,
        target: m.id,
        type: 'smoothstep',
        style: {
          stroke:
            proposed || active.has(m.id)
              ? 'var(--accent)'
              : main.has(m.id)
                ? 'var(--blue)'
                : 'var(--sub)',
          strokeWidth: proposed ? 3 : active.has(m.id) ? 2 : 1,
        },
      })
    }
  }
  dagre.layout(g)
  for (const n of nodes) {
    const { x, y } = g.node(n.id)
    n.position = { x: x - 111, y: y - 52 }
  }
  const m = c.messages[id]
  const go = (i: string) => openDoc(c, route(c, i), 'chat', i)
  return (
    <div className="graph grow">
      <ReactFlow
        key={
          [editing, child, parent, layout].join('/') +
          ':' +
          hidden.join() +
          ':' +
          nodes.length +
          ':' +
          all
            .filter((x) => x.star)
            .map((x) => x.id)
            .join() +
          ':' +
          all.at(-1)?.status
        }
        defaultNodes={nodes}
        edges={edges}
        fitView={!viewport || !!parent}
        defaultViewport={viewport}
        onMoveEnd={(event, v) => {
          if (event && !parent) keepViewport(v)
        }}
        minZoom={0.15}
        className={get().light ? 'light' : 'dark'}
        nodesConnectable={editing}
        onConnect={({ source, target }) => start(target, source)}
        deleteKeyCode={null}
        onNodeClick={(_, n) => {
          if (editing) return choose(n.id)
          pick(n.id)
          set({ jump: { mid: n.id } })
        }}
        onPaneClick={() => {
          if (editing) return
          pick('')
          set({ jump: undefined })
        }}
        onNodeDoubleClick={(_, n) => !editing && go(n.id)}
        onNodeContextMenu={(e, n) =>
          menu(e, [
            ['编辑消息与分支', () => set({ popup: '管理所有分支', jump: { mid: n.id } })],
            ['修改上级', () => start(n.id)],
            ['进入对话', () => go(n.id)],
            ['创建分支', () => branch(c, n.id)],
            ['展开或折叠子树', () => toggle(n.id)],
            [
              '切换收藏',
              () =>
                save(c, {
                  messages: {
                    ...c.messages,
                    [n.id]: { ...c.messages[n.id], star: !c.messages[n.id].star },
                  },
                }),
            ],
          ])
        }
      >
        <Background />
        <MiniMap pannable zoomable />
        <Controls showInteractive={false} />
      </ReactFlow>
      <div className="layout row">
        <Btn
          title="自动布局"
          icon={Network}
          click={() => {
            keepViewport(undefined)
            reset(layout + 1)
          }}
        >
          自动布局
        </Btn>
        <Btn
          icon={Waypoints}
          title="编辑关系"
          active={editing}
          click={() => (editing ? close() : start())}
        >
          编辑关系
        </Btn>
        {!!history.length && <Btn icon={Undo2} title="撤销移动" click={undo} />}
      </div>
      {editing && (
        <RelationEditor
          c={c}
          child={child}
          parent={parent}
          parents={options?.parents ?? []}
          count={options?.subtree.size ?? 0}
          choose={choose}
          apply={apply}
          close={close}
        />
      )}
      {m && (
        <div className="preview">
          <div className="row">
            <b className="grow">{c.branches[route(c, id)].name}</b>
            <Btn icon={GitBranch} title="创建分支" click={() => branch(c, id)} />
            <Btn
              title="关闭预览"
              icon={X}
              click={() => {
                pick('')
                set({ jump: undefined })
              }}
            />
          </div>
          <p>{m.raw_markdown}</p>
          <div className="row">
            <button onClick={() => go(id)}>定位到对话</button>
            {m.parent_id && <button onClick={() => start(id)}>修改上级</button>}
          </div>
        </div>
      )}
    </div>
  )
}
