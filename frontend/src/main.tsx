import { createRoot } from 'react-dom/client'
import { HashRouter, useNavigate, useLocation } from 'react-router-dom'
import { useEffect, useState, lazy, Suspense, useRef } from 'react'
import { Panel, PanelGroup, PanelResizeHandle } from 'react-resizable-panels'
import {
  RefreshCw,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  ChevronRight,
  ChevronsDownUp,
  CircleDot,
  Command,
  Cpu,
  Download,
  Files,
  FolderOpen,
  GitBranch,
  LayoutGrid,
  Maximize,
  MessageSquare,
  MessagesSquare,
  Minimize,
  Moon,
  Network,
  PanelLeft,
  PanelRight as RightIcon,
  Pin,
  Search,
  Settings,
  SquareTerminal,
  Star,
  Sun,
  TextCursorInput,
  Type,
  X,
} from 'lucide-react'
import {
  get,
  set,
  useApp,
  current,
  changeTab,
  openDoc,
  closeTab,
  load,
  createDoc,
  download,
  save,
  menu,
  send,
  doc,
} from './store'
import { path, route, type Doc } from './domain'
import { levels } from './ast'
import { Btn, Logo } from './ui'
import { Explorer } from './Explorer'
import { PanelRight, PreviewSync } from './Panel'
import { Editor } from './Editor'
import { Chat } from './Chat'
import { Book } from './Book'
import Dialogs from './Dialogs'
import 'katex/dist/katex.min.css'
import './style.css'
const Graph = lazy(() => import('./Graph'))

function Title() {
  const { light, left, right } = get()
  const nav = useNavigate()
  return (
    <header className="row">
      <Logo />
      <strong>VS Prompt</strong>
      <div className="row center">
        <Btn title="后退" icon={ArrowLeft} click={() => nav(-1)} />
        <Btn title="前进" icon={ArrowRight} click={() => nav(1)} />
        <button className="row command" onClick={() => set({ popup: '命令面板' })}>
          <Search size={15} />
          搜索或输入命令…
          <span className="grow" />
          <kbd>
            <Command size={12} /> K
          </kbd>
        </button>
      </div>
      <span className="grow" />
      <Btn title="切换资源管理器" icon={PanelLeft} click={() => set({ left: !left })} size={18} />
      <Btn title="切换辅助面板" icon={RightIcon} click={() => set({ right: !right })} size={18} />
      <i />
      <Btn
        title="切换主题"
        icon={light ? Moon : Sun}
        size={18}
        click={() => set({ light: !light })}
      />
    </header>
  )
}
function Activity({ c }: { c?: Doc }) {
  const { area, left, tabs, idx } = get()
  const graph = tabs[idx]?.view === 'graph'
  return (
    <nav>
      {[Files, Search, Network, Star, SquareTerminal].map((icon, i) => (
        <Btn
          key={i}
          icon={icon}
          title={['资源管理器', '全局搜索', '会话图谱', '收藏夹', 'Prompt 模板'][i]}
          size={21}
          active={graph ? i === 2 : left && i === area}
          click={() => {
            if (i === 2) {
              if (c) {
                const mid = get().jump?.mid
                if (graph && mid) openDoc(c, route(c, mid), 'chat', mid)
                else changeTab({ view: graph ? 'chat' : 'graph' })
              }
            } else
              set({
                area: i,
                left: i === area ? !left : true,
                ...(innerWidth < 760 ? { right: false } : {}),
              })
          }}
        />
      ))}
      <span className="grow" />
      <Btn icon={Settings} size={21} title="设置" click={() => set({ popup: '模型设置' })} />
    </nav>
  )
}
const views = ['chat', 'graph', 'book'] as const
const names = ['对话', '图谱', '阅读']
function Tabs() {
  const { tabs, idx } = get()
  return (
    <div className="row tabs">
      {tabs.map((t, i) => {
        const c = doc(t.id)
        const key = t.id + t.branch
        return (
          <div
            key={key}
            ref={(el) => {
              if (el && i === idx) el.scrollIntoView({ inline: 'nearest' })
            }}
            className={'row tab ' + (i === idx ? 'chosen' : '')}
            onClick={() => openDoc(c, t.branch)}
            onContextMenu={(e) =>
              menu(e, [
                [
                  t.pin ? '取消固定' : '固定标签',
                  () => set({ tabs: tabs.map((x) => (x === t ? { ...x, pin: !x.pin } : x)) }),
                ],
                ['关闭其他标签', () => set({ tabs: [t], idx: 0 })],
                ['关闭标签', () => closeTab(i)],
              ])
            }
          >
            <MessageSquare size={15} />
            <span className="truncate">
              {c.title}
              {t.branch !== 'main' ? ' · ' + c.branches[t.branch].name : ''}
            </span>
            <button
              aria-label="关闭标签"
              onClick={(e) => {
                e.stopPropagation()
                if (t.pin) set({ tabs: tabs.map((x) => (x === t ? { ...x, pin: false } : x)) })
                else closeTab(i)
              }}
            >
              {t.pin ? <Pin size={13} /> : <X size={14} />}
            </button>
          </div>
        )
      })}
      <Btn title="打开会话" icon={LayoutGrid} click={() => set({ popup: '命令面板' })} />
    </div>
  )
}
function Workspace({
  c,
  active,
  onActive,
}: {
  c?: Doc
  active: string
  onActive: (v: string) => void
}) {
  const { tabs, idx, lib, full, fullToc, jump } = get()
  const view = tabs[idx]?.view
  const book = view === 'book'
  return (
    <main>
      {!full && <Tabs />}
      {c ? (
        <>
          <PreviewSync c={c} />
          <div className="row toolbar">
            {full && book && (
              <Btn
                icon={PanelLeft}
                title={fullToc ? '收起会话大纲' : '展开会话大纲'}
                active={fullToc}
                click={() => set({ fullToc: !fullToc })}
              />
            )}
            <div className="row crumbs grow">
              <FolderOpen size={15} />
              {lib.spaces.find((x) => x.id === c.workspace)?.name}
              <ChevronRight size={13} />
              <span className="truncate">{c.title}</span>
            </div>
            <div className="row segment">
              {[MessageSquare, Network, BookOpen].map((icon, i) => (
                <Btn
                  title={names[i]}
                  key={i}
                  icon={icon}
                  size={14}
                  active={view === views[i]}
                  click={() => {
                    if (view === 'graph' && jump && i !== 1) {
                      openDoc(c, route(c, jump.mid), views[i], jump.mid)
                      return
                    }
                    changeTab({ view: views[i] })
                  }}
                >
                  {names[i]}
                </Btn>
              ))}
            </div>
            <i />
            {book ? (
              <>
                <Btn title="阅读设置" icon={Type} click={() => set({ popup: '阅读设置' })} />
                <Btn
                  title="全屏阅读"
                  icon={full ? Minimize : Maximize}
                  click={() => set({ full: !full })}
                />
              </>
            ) : (
              <Btn
                icon={ChevronsDownUp}
                title="章节折叠"
                click={(e) =>
                  menu(
                    e,
                    [1, 2, 3, 0].map((n) => [
                      n ? '仅显示至 ' + n + ' 级标题' : '全部展开',
                      () => save(c, { folds: levels(c, path(c), n, true) }),
                    ]),
                  )
                }
              />
            )}
            {!full && (
              <>
                <Btn
                  icon={RefreshCw}
                  title="同步共享对话"
                  click={() => set({ popup: '同步共享对话' })}
                />
                <Btn
                  icon={GitBranch}
                  title="管理所有分支"
                  click={() => set({ popup: '管理所有分支' })}
                />
              </>
            )}
            <Btn
              title="导出会话"
              icon={Download}
              click={(e) =>
                menu(e, [
                  ['Markdown', () => download(c)],
                  ['完整 JSON', () => download(c, true)],
                ])
              }
            />
          </div>
          {view === 'graph' ? (
            <Suspense fallback="正在生成图谱…">
              <Graph key={c.id + ':' + get().graphVersion} c={c} />
            </Suspense>
          ) : book ? (
            <Book key={c.id + c.active + view} c={c} active={active} onActive={onActive} />
          ) : (
            <Chat key={c.id + c.active + view} c={c} onActive={onActive} />
          )}
          {view === 'chat' && <Editor key={c.id + c.active} c={c} />}
        </>
      ) : (
        <div className="empty">
          <Logo />
          <button className="primary" onClick={() => createDoc()}>
            新建会话
          </button>
          <button onClick={() => set({ popup: '命令面板' })}>打开命令面板</button>
        </div>
      )}
    </main>
  )
}
function Status({ c }: { c?: Doc }) {
  const { lib, model, tabs, idx, preview: p, busy } = get()
  const ms = c ? path(c) : []
  return (
    <footer className="row">
      <div className="row statuslogo">
        <TextCursorInput size={14} />
      </div>
      {c && (
        <>
          <FolderOpen size={13} />
          {lib.spaces.find((x) => x.id === c.workspace)?.name}
          <i />
          <GitBranch size={13} />
          {c.branches[c.active].name}
          <i />
          <MessagesSquare size={13} />
          {ms.length} 条消息
        </>
      )}
      <span className="grow" />
      <Cpu size={14} />
      {lib.models.find((x) => x.id === model)?.model}
      {c && p && (
        <>
          <i />
          <button
            className={'row ' + (p.overflow ? 'warn' : '')}
            onClick={() => set({ panel: 1, right: true })}
          >
            ≈ {p.total.toLocaleString()} Tokens{' '}
            <span className="bar">
              <span style={{ width: Math.min((p.total / p.window) * 100, 100) + '%' }} />
            </span>
            上下文 {Math.round((p.total / p.window) * 100)}%
          </button>
        </>
      )}
      <i />
      {c && names[views.indexOf(tabs[idx].view)]}
      <i />
      <CircleDot size={12} className="accent" />
      {busy ? '生成中' : model === 'mock' ? 'Mock 模式' : p ? '后端已连接' : '连接待检查'}
    </footer>
  )
}
function App() {
  const s = useApp()
  const [active, onActive] = useState('')
  const c = current()
  const nav = useNavigate(),
    loc = useLocation(),
    last = useRef('')
  const view = s.tabs[s.idx]?.view
  const url = c ? '/' + c.id + '/' + c.active + '/' + view : '/'
  useEffect(() => {
    if (!s.ready) return
    if (loc.pathname !== last.current) {
      const [, id, b, v] = loc.pathname.split('/')
      const d = doc(id)
      if (d?.branches[b] && views.some((x) => x === v) && url !== loc.pathname) {
        last.current = loc.pathname
        openDoc(d, b, v as (typeof views)[number])
        return
      }
    }
    last.current = url
    if (loc.pathname !== url) nav(url, { replace: loc.pathname === '/' })
  }, [url, loc.pathname, s.ready])
  useEffect(() => {
    document.documentElement.classList.toggle('light', s.light)
  }, [s.light])
  useEffect(() => {
    function handler(e: KeyboardEvent) {
      const { menu, popup, busy, full, left } = get()
      if (e.key === 'Escape') {
        if (document.querySelector('.branchPicker')) return
        if (menu) set({ menu: undefined })
        else if (popup) set({ popup: '' })
        else if (full) set({ full: false })
        else busy?.ctrl.abort()
      }
      if (e.isComposing || !(e.metaKey || e.ctrlKey)) return
      const k = e.key.toLowerCase()
      if (k === 'k') set({ popup: '命令面板' })
      else if (k === 'b') set({ left: !left })
      else if (k === 'f' && e.shiftKey) set({ left: true, area: 1 })
      else if (k === 'enter' && current() && !popup && !(e.target instanceof HTMLTextAreaElement))
        send(current()!)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', handler, true)
    return () => window.removeEventListener('keydown', handler, true)
  }, [])
  if (!s.ready) return <div className="empty">{s.error || '正在打开工作区…'}</div>
  const l = s.left && !s.full,
    r = s.right && !s.full && !!c && view !== 'book'
  return (
    <div
      className="app"
      onPointerDown={(e) => {
        if (s.menu && !(e.target as Element).closest('.menu')) set({ menu: undefined })
      }}
    >
      {!s.full && <Title />}
      <div className="row shell grow">
        {!s.full && <Activity c={c} />}
        <PanelGroup direction="horizontal" autoSaveId={'layout' + l + r}>
          {l && (
            <>
              <Panel
                order={1}
                id="left"
                minSize={12}
                defaultSize={Math.min(23, 24000 / innerWidth)}
                maxSize={35}
              >
                <Explorer c={c} />
              </Panel>
              <PanelResizeHandle className="divider" />
            </>
          )}
          <Panel order={2} id="main" minSize={38}>
            <Workspace c={c} active={active} onActive={onActive} />
          </Panel>
          {r && (
            <>
              <PanelResizeHandle className="divider" />
              <Panel
                order={3}
                id="right"
                minSize={13}
                defaultSize={Math.min(25, 26300 / innerWidth)}
                maxSize={35}
              >
                <PanelRight c={c!} active={active} />
              </Panel>
            </>
          )}
        </PanelGroup>
      </div>
      {!s.full && <Status c={c} />}
      {s.menu && (
        <div className="menu" style={{ left: s.menu.x, top: s.menu.y }}>
          {s.menu.items.map(([name, fn], i) => (
            <button
              key={i}
              onClick={() => {
                set({ menu: undefined })
                fn()
              }}
            >
              {name}
            </button>
          ))}
        </div>
      )}
      <Dialogs c={c} />
      {(s.error || s.toast) && (
        <div className="toast row" onClick={() => set({ error: '', toast: '' })}>
          {s.error ? <X size={15} /> : <Check size={15} />}
          {s.error || s.toast}
        </div>
      )}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(
  <HashRouter>
    <App />
  </HashRouter>,
)
load()
