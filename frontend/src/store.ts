import { create } from 'zustand'
import {
  type Doc,
  type Library,
  type View,
  type Ref,
  type Message,
  uid,
  path,
  message,
  route,
  fork,
} from './domain'

export function read<T>(key: string, value: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') ?? value
  } catch {
    return value
  }
}
export function write(key: string, value: unknown) {
  localStorage.setItem(key, JSON.stringify(value))
}
type Tab = { id: string; branch: string; view: View; pin?: boolean }
type Menu = { x: number; y: number; items: [string, () => void][] }
export type Preview = {
  items: {
    id: string
    label: string
    content: string
    role: string
    tokens: number
    enabled: boolean
  }[]
  total: number
  window: number
  overflow: boolean
  payload: unknown
}
const prefs = {
  tabs: [] as Tab[],
  idx: 0,
  left: innerWidth >= 760,
  right: innerWidth >= 1050,
  fullToc: false,
  light: false,
  panel: 0,
  model: 'mock',
  recent: [] as string[],
  area: 0,
}
type State = typeof prefs & {
  lib: Library
  docs: Doc[]
  ready: boolean
  error: string
  popup: string
  toast: string
  menu?: Menu
  busy?: { id: string; branch: string; mid: string; ctrl: AbortController }
  jump?: { mid: string; block?: string }
  preview?: Preview
  query: string
  graphVersion: number
  full: boolean
}
export const useApp = create<State>(() => ({
  graphVersion: 0,
  ...prefs,
  ...read('prefs', {}),
  docs: [],
  ready: false,
  lib: { spaces: [], folders: [], templates: [], models: [] },
  popup: '',
  error: '',
  toast: '',
  query: '',
  full: false,
}))
export const get = useApp.getState,
  set = useApp.setState
useApp.subscribe((s) =>
  write('prefs', Object.fromEntries(Object.keys(prefs).map((k) => [k, s[k as keyof State]]))),
)
let timer: number
export function toast(t: string) {
  set({ toast: t })
  clearTimeout(timer)
  timer = window.setTimeout(() => set({ toast: '' }), 3200)
}
export async function api(
  url: string,
  body?: unknown,
  method = body ? 'POST' : 'GET',
  signal?: AbortSignal,
) {
  const r = await fetch('/api/' + url, {
    method,
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!r.ok) {
    const e = await r.json().catch(() => ({}))
    throw Error(typeof e.detail === 'string' ? e.detail : '请求失败，请检查数据格式 ' + r.status)
  }
  return r
}
export async function load() {
  try {
    const { docs, lib }: { docs: Doc[]; lib: Library } = await (await api('state')).json()
    const first = !localStorage.getItem('prefs')
    const tabs = first
      ? docs.slice(0, 3).map((c) => ({ id: c.id, branch: c.active, view: 'chat' as View }))
      : get().tabs.filter((t) => docs.find((c) => c.id === t.id)?.branches[t.branch])
    set({
      docs,
      lib,
      tabs,
      model: lib.models.some((m) => m.id === get().model) ? get().model : 'mock',
      idx: Math.max(0, Math.min(get().idx, tabs.length - 1)),
      ready: true,
    })
  } catch (e) {
    set({ error: String(e) })
  }
}
export const doc = (id: string) => get().docs.find((c) => c.id === id)!
export function current() {
  const t = get().tabs[get().idx]
  if (t) return { ...doc(t.id), active: t.branch }
}
export function openDoc(c: Doc, branch = c.active, view?: View, mid?: string, block?: string) {
  const tabs = [...get().tabs]
  let idx = tabs.findIndex((t) => t.id === c.id && t.branch === branch)
  if (idx < 0) idx = tabs.length
  tabs[idx] = { ...tabs[idx], id: c.id, branch, view: view || tabs[idx]?.view || 'chat' }
  set({
    tabs,
    idx,
    ...(innerWidth < 760 ? { left: false } : {}),
    jump: mid ? { mid, block } : undefined,
    popup: '',
    full: false,
    recent: [c.id, ...get().recent.filter((id) => id !== c.id)].slice(0, 8),
  })
}
export function changeTab(p: Partial<Tab>) {
  const { tabs, idx } = get()
  set({ tabs: tabs.map((t, i) => (idx === i ? { ...t, ...p } : t)), full: false })
}
export function closeTab(i: number) {
  const { tabs, idx } = get()
  set({
    tabs: tabs.filter((_, j) => j !== i),
    idx: Math.max(0, idx - (i < idx || idx === tabs.length - 1 ? 1 : 0)),
    full: false,
  })
}
export function locate(c: Doc, mid: string, block?: string) {
  openDoc(c, route(c, mid), get().tabs[get().idx]?.view === 'book' ? 'book' : 'chat', mid, block)
}
let queue = Promise.resolve()
const revisions = new Map<string, number>()
function replace(c: Doc) {
  set({ docs: get().docs.map((d) => (d.id === c.id ? c : d)) })
}
function enqueue(fn: () => Promise<void>) {
  const result = queue.then(fn)
  queue = result.catch((e) => {
    set({ error: String(e) })
  })
  return queue
}
export function save(c: Doc, patch: Partial<Doc> = {}) {
  const next = { ...doc(c.id), active: c.active, ...patch }
  replace(next)
  return enqueue(async () => {
    const { rev } = await (
      await api('conversation', { ...next, rev: revisions.get(c.id) ?? next.rev }, 'PUT')
    ).json()
    revisions.set(c.id, rev)
  })
}
export function catalog(lib: Library, secrets: Record<string, string> = {}) {
  set({ lib })
  return enqueue(async () => {
    await api('library', { lib, secrets }, 'PUT')
  })
}
export async function createDoc(workspace = get().lib.spaces[0]?.id, folder = '', data?: Doc) {
  if (!workspace) return toast('请先新建工作区')
  const title = data?.title || prompt('会话名称', '新建会话')?.trim()
  if (!title) return
  const c: Doc = {
    title,
    star: false,
    active: 'main',
    messages: {},
    folds: {},
    marks: [],
    branches: { main: { name: '主分支', head: null, anchor: null } },
    ...data,
    id: uid(),
    rev: 0,
    workspace,
    folder,
  }
  await queue
  try {
    const r = await api('conversation', c, 'PUT')
    c.rev = (await r.json()).rev
    const { docs }: { docs: Doc[] } = await (await api('state')).json()
    set({ docs: [...get().docs, docs.find((d) => d.id === c.id)!], area: 0 })
    openDoc(c)
    toast('会话已创建')
  } catch (e) {
    toast(String(e))
  }
}
export async function removeDoc(c: Doc, ask = true) {
  if (get().busy?.id === c.id) return toast('请先停止生成')
  if (ask && !confirm('确定删除「' + c.title + '」和全部分支？')) return
  await queue
  get().tabs.forEach(() => {
    const i = get().tabs.findIndex((t) => t.id === c.id)
    if (i >= 0) closeTab(i)
  })
  try {
    await api('conversation/' + c.id, undefined, 'DELETE')
    set({ docs: get().docs.filter((d) => d.id !== c.id) })
  } catch (e) {
    toast(String(e))
  }
}
export function menu(
  e: { clientX: number; clientY: number; preventDefault: () => void },
  items: Menu['items'],
) {
  e.preventDefault()
  set({
    menu: {
      x: Math.min(innerWidth - 196, e.clientX),
      y: Math.max(6, Math.min(innerHeight - items.length * 34 - 20, e.clientY)),
      items,
    },
  })
}
export function copy(text: string) {
  navigator.clipboard.writeText(text).then(
    () => toast('已复制'),
    () => toast('浏览器未允许复制'),
  )
}
export function mark(c: Doc, r: Ref, kind = 'favorite', note = '') {
  const old = c.marks.find(
    (m) =>
      m.source === r.source &&
      m.block === r.block &&
      m.kind === kind &&
      m.start === r.start &&
      m.end === r.end,
  )
  save(c, {
    marks: old
      ? note
        ? c.marks.map((x) => (x === old ? { ...x, note } : x))
        : c.marks.filter((m) => m !== old)
      : [...c.marks, { ...r, id: uid(), note, kind }],
  })
  toast(old && !note ? '已移除标记' : '已保存标记')
}
export function selectBranch(c: Doc, branch: string, mid?: string) {
  save(c, { active: branch })
  const { tabs } = get()
  if (!tabs.some((t) => t.id === c.id && t.branch === branch)) changeTab({ branch })
  openDoc(c, branch, 'chat', mid)
}
export function branch(c: Doc, parent: string | null, r?: Ref, draft = '') {
  const name = prompt('新分支名称', '分支 ' + Object.keys(c.branches).length)?.trim()
  if (!name) return
  const next = fork(c, parent, name)
  save(c, next)
  input(next, {
    pinned: data(c).pinned,
    disabled: data(c).disabled.filter((k) => !k.startsWith('ref-')),
  })
  if (r) input(next, { refs: [r] })
  if (draft) input(next, { draft })
  openDoc(next, next.active, 'chat', parent || undefined)
}
export type Input = { draft: string; refs: Ref[]; pinned: string[]; disabled: string[] }
const empty: Input = { draft: '', refs: [], pinned: [], disabled: [] }
const key = (c: Doc) => c.id + ':' + c.active
export const useInput = create<Record<string, Input>>(() => read('input', {}))
export const data = (c: Doc) => useInput.getState()[key(c)] || empty
export function useDraft(c: Doc) {
  return useInput((s) => s[key(c)] || empty)
}
export function input(c: Doc, p: Partial<Input>) {
  const updated = { ...data(c), ...p }
  if (p.refs && !p.disabled) {
    const previous = data(c)
    updated.disabled = previous.disabled.filter((k) => !k.startsWith('ref-'))
    p.refs.forEach((r, i) => {
      const old = previous.refs.indexOf(r)
      if (previous.disabled.includes('ref-' + old)) updated.disabled.push('ref-' + i)
    })
  }
  const patch: Record<string, Input> = { [key(c)]: updated }
  if (p.pinned)
    for (const active of Object.keys(c.branches)) {
      const other = { ...c, active }
      patch[key(other)] = { ...(active === c.active ? updated : data(other)), pinned: p.pinned }
    }
  useInput.setState(patch)
  write('input', useInput.getState())
}
export function quote(c: Doc, r: Ref) {
  input(c, { refs: [...data(c).refs, r] })
  changeTab({ view: 'chat' })
  toast('已加入引用')
}
export function request(c: Doc, d = data(c)) {
  return {
    conversation: c.id,
    parent: c.branches[c.active].head,
    model: get().model,
    prompt: d.draft,
    refs: d.refs,
    disabled: d.disabled,
    pinned: d.pinned,
  }
}
type SendOptions = { anchor?: Ref; thread?: string; prompt?: string; retry?: Message }
export async function send(c: Doc, opts: SendOptions = {}) {
  if (get().busy) return toast('已有回复生成中')
  const inline = opts.anchor || opts.thread
  const d = inline
    ? {
        ...empty,
        disabled: data(c).disabled.filter(
          (id) => !!c.messages[id] || id === 'system' || id === 'workspace',
        ),
        draft: opts.prompt || '',
        refs: opts.anchor ? [{ ...opts.anchor, kind: 'inline' }] : [],
      }
    : data(c)
  if (!opts.retry && !d.draft.trim()) return
  let dest = opts.thread || c.active
  let req = request({ ...c, active: dest }, d)
  let base = c
  if (opts.anchor) {
    base = fork(c, opts.anchor.source, d.draft.slice(0, 18), opts.anchor)
    dest = base.active
    req.parent = opts.anchor.source
  }
  if (opts.retry) {
    base = fork(c, opts.retry.parent_id, '重新生成 ' + Object.keys(c.branches).length)
    dest = base.active
    const original = opts.retry.parent_id ? c.messages[opts.retry.parent_id] : undefined
    req =
      original?.role === 'user'
        ? { ...req, parent: original.parent_id, prompt: original.raw_markdown, refs: original.refs }
        : { ...req, parent: opts.retry.parent_id, prompt: '', refs: [] }
  }
  const user = opts.retry
    ? null
    : message(
        'user',
        req.parent,
        d.draft,
        d.refs.filter((_, i) => !d.disabled.includes('ref-' + i)),
      )
  const answer = message(
    'assistant',
    user?.id || opts.retry?.parent_id || req.parent,
    '',
    [],
    get().lib.models.find((m) => m.id === req.model)?.model,
  )
  const ctrl = new AbortController()
  set({ busy: { id: c.id, branch: dest, mid: answer.id, ctrl } })
  let started = false
  try {
    await queue
    const response = await api('generate', req, 'POST', ctrl.signal)
    const latest = doc(c.id)
    const messages = {
      ...latest.messages,
      ...(user ? { [user.id]: user } : {}),
      [answer.id]: answer,
    }
    const next = {
      ...latest,
      active: inline ? c.active : dest,
      messages,
      branches: { ...latest.branches, [dest]: { ...base.branches[dest], head: answer.id } },
    }
    save(latest, next)
    started = true
    if (!inline && current()?.id === c.id && current()?.active === c.active)
      set({ jump: { mid: user?.id || answer.id } })
    if (opts.retry) {
      input(next, { pinned: d.pinned })
      openDoc(next, dest, 'chat', answer.id)
    } else if (!inline)
      input(c, { draft: '', refs: [], disabled: d.disabled.filter((k) => !k.startsWith('ref-')) })
    const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader()
    let buffer = '',
      last = 0,
      done = false
    while (true) {
      const chunk = await reader.read()
      if (chunk.done) break
      buffer += chunk.value
      const parts = buffer.split('\n\n')
      buffer = parts.pop()!
      for (const line of parts) {
        const event = JSON.parse(line.slice(6))
        if (event.error) throw Error(event.error)
        if (event.done) done = true
        answer.raw_markdown += event.text || ''
      }
      if (Date.now() - last > 90) {
        const latest = doc(c.id)
        replace({ ...latest, messages: { ...latest.messages, [answer.id]: { ...answer } } })
        last = Date.now()
      }
    }
    if (!done) throw Error('响应意外中断')
    answer.status = 'done'
  } catch (e) {
    answer.status = ctrl.signal.aborted ? 'stopped' : 'error'
    if (!ctrl.signal.aborted) {
      toast(String(e))
      answer.metadata.error = String(e)
    }
  } finally {
    if (started) {
      const latest = doc(c.id)
      answer.updated_at = new Date().toISOString()
      await save(latest, { messages: { ...latest.messages, [answer.id]: { ...answer } } })
    }
    set({ busy: undefined })
  }
}
export function download(c: Doc, json = false) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(
    new Blob([
      json
        ? JSON.stringify(c, null, 2)
        : path(c)
            .map((m) => (m.role === 'user' ? '# ' : '') + m.raw_markdown)
            .join('\n\n'),
    ]),
  )
  a.download = c.title + (json ? '.json' : '.md')
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 500)
}

// Reuse the reading tab unless pinned. Respect tabs already open on the destination.
export function readBranch(c: Doc, branch: string, mid?: string, block?: string) {
  if (!c.branches[branch]) return
  const { tabs, idx } = get()
  const next = [...tabs]
  let dest = tabs.findIndex((t) => t.id === c.id && t.branch === branch)
  if (dest < 0) dest = tabs[idx].pin ? tabs.length : idx
  next[dest] = { ...next[dest], id: c.id, branch, view: 'book' }
  write('previousBook:' + c.id, c.active)
  set({ tabs: next, idx: dest, jump: mid ? { mid, block } : undefined })
}

// Structural changes become visible only after SQLite accepts the revision.
export function commitStructure(before: Doc, next: Doc, promote?: string) {
  return enqueue(async () => {
    const original = doc(before.id)
    if (
      !original ||
      original.messages !== before.messages ||
      original.branches !== before.branches ||
      original.marks !== before.marks ||
      get().busy?.id === before.id
    )
      throw Error('会话已变化或正在生成，请稍后重试')
    const updated = {
      ...original,
      messages: next.messages,
      branches: next.branches,
      marks: next.marks,
      share: next.share,
      active: next.active,
      folds: next.folds,
    }
    const { rev } = await (
      await api(
        'conversation',
        { ...updated, rev: revisions.get(before.id) ?? original.rev },
        'PUT',
      )
    ).json()
    revisions.set(before.id, rev)
    const { tabs, idx, docs, graphVersion } = get()
    const swap = (id: string) =>
      promote ? (id === 'main' ? promote : id === promote ? 'main' : id) : id
    const inputState = { ...useInput.getState() }
    const existing = useInput.getState()
    const prefix = before.id + ':'
    for (const id of Object.keys(before.branches)) {
      const target = prefix + swap(id)
      const old = existing[prefix + id]
      if (!next.branches[swap(id)] || !old) delete inputState[target]
      else {
        const refs = old.refs.filter((r) => updated.messages[r.source])
        const disabled = old.disabled.filter((k) => !k.startsWith('ref-'))
        refs.forEach((r, i) => {
          if (old.disabled.includes('ref-' + old.refs.indexOf(r))) disabled.push('ref-' + i)
        })
        inputState[target] = {
          ...old,
          pinned: old.pinned.filter((mid) => updated.messages[mid]),
          refs,
          disabled,
        }
      }
    }
    useInput.setState(inputState, true)
    write('input', inputState)
    if (promote) {
      const base = 'position' + before.id
      const entries = Object.keys(localStorage)
        .filter((k) =>
          [base + 'main', base + promote].some(
            (start) => k === start || k === start + 'false' || k.startsWith(start + ':turn:'),
          ),
        )
        .map((k) => [k, localStorage.getItem(k)!])
      for (const [k] of entries) localStorage.removeItem(k)
      for (const [k, v] of entries) {
        const id = k.startsWith(base + 'main') ? 'main' : promote
        localStorage.setItem(base + swap(id) + k.slice(base.length + id.length), v)
      }
      const prev = read('previousBook:' + before.id, '')
      if (prev) write('previousBook:' + before.id, swap(prev))
    }
    const mapped = tabs.map((t) => (t.id === before.id ? { ...t, branch: swap(t.branch) } : t))
    const selected = mapped[idx]
    const remaining = mapped.filter((t) => t.id !== before.id || updated.branches[t.branch])
    let activeIndex = remaining.indexOf(selected)
    if (activeIndex < 0) {
      activeIndex = remaining.findIndex((t) => t.id === before.id && t.branch === 'main')
      if (activeIndex < 0) activeIndex = remaining.push({ ...selected, branch: 'main' }) - 1
    }
    set({
      docs: docs.map((d) => (d.id === before.id ? { ...updated, rev } : d)),
      tabs: remaining,
      idx: activeIndex,
      graphVersion: graphVersion + 1,
      jump: undefined,
    })
  })
}
