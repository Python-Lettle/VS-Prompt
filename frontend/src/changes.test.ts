import { it, expect } from 'vitest'
import { convert, parseSource } from './transcript'
import { source, syncPlan } from './snapshot'
import { editBranch } from './branchEdit'
import { path, refOf } from './domain'
const url = 'https://chatgpt.com/share/abc123'
const base = '用户：问题一\nAI：答案一\n用户：问题二\nAI：答案二'
const make = (text = base) => convert(parseSource(text)[0], '0')
it('syncs only new messages onto main even with a local edit and a different active branch', async () => {
  const doc = make()
  doc.share = await source(url, path(doc))
  const [q, a] = path(doc)
  const fork = editBranch(doc, 'main', { type: 'create', head: a.id, name: '其他' })
  const edited = editBranch(fork, 'main', { type: 'edit', mid: q.id, text: '本地' })
  const local = editBranch(edited, 'main', { type: 'append', role: 'user', text: '保留' })
  const remote = make(base + '\n用户：三\nAI：答案三')
  const { next, added } = await syncPlan(local, remote, url)
  expect(added).toHaveLength(2)
  expect(path(next)).toEqual([q, a])
  expect(path(next, next.branches.main.head).map((m) => m.raw_markdown)).toEqual([
    '本地',
    '答案一',
    '问题二',
    '答案二',
    '保留',
    '三',
    '答案三',
  ])
  expect((await syncPlan(next, remote, url)).added).toHaveLength(0)
  await expect(syncPlan(next, doc, url)).rejects.toThrow(/短/)
  await expect(syncPlan(doc, make(base.replace('问题二', '其他')), url)).rejects.toThrow(/不一致/)
})
it('binds matching legacy snapshots and rejects unrelated links', async () => {
  const doc = make()
  const { next } = await syncPlan(doc, make(base + '\n用户：三\nAI：新'), url)
  expect(next.share?.count).toBe(6)
  expect((await syncPlan(next, make(base + '\n用户：三\nAI：新'), url + '2')).next.share?.url).toBe(
    url + '2',
  )
  await expect(syncPlan(doc, make('用户：问题一\nAI：答案二'), url)).rejects.toThrow()
})
it('isolates branch edits and removes exclusive turns while keeping shared history', () => {
  const doc = make()
  const [q, a, q2, a2] = path(doc)
  const copy = editBranch(doc, 'main', { type: 'create', head: a2.id, name: 'copy' })
  const edited = editBranch(copy, copy.active, { type: 'edit', mid: q.id, text: '新' })
  expect(path(edited)[0].raw_markdown).toBe('新')
  expect(path(edited, edited.branches.main.head)).toEqual([q, a, q2, a2])
  const removed = editBranch(copy, copy.active, { type: 'turn', mid: q.id })
  expect(path(removed).map((m) => m.raw_markdown)).toEqual(['问题二', '答案二'])
  const promoted = editBranch(removed, removed.active, { type: 'promote' })
  const deleted = editBranch(promoted, removed.active, { type: 'delete' })
  expect(Object.keys(deleted.messages)).toHaveLength(2)
  expect(deleted.branches.main.name).toBe('copy')
  expect(() => editBranch(deleted, 'main', { type: 'delete' })).toThrow()
  const trimmed = editBranch(doc, 'main', { type: 'trim', mid: a.id })
  expect(path(trimmed)).toEqual([q, a])
  copy.branches[copy.active].anchor = refOf(a)
  expect(() => editBranch(copy, copy.active, { type: 'remove', mid: q.id })).toThrow()
  expect(editBranch(copy, copy.active, { type: 'detach' }).branches[copy.active].anchor).toBeNull()
})
it('inserts in the middle without mutating the original branch', () => {
  const doc = make()
  const copy = editBranch(doc, 'main', {
    type: 'create',
    head: doc.branches.main.head,
    name: '补充',
  })
  const inserted = editBranch(copy, copy.active, {
    type: 'insert',
    mid: path(doc)[1].id,
    role: 'user',
    text: '补充',
  })
  expect(path(inserted).map((m) => m.raw_markdown)).toEqual([
    '问题一',
    '答案一',
    '补充',
    '问题二',
    '答案二',
  ])
  expect(path(inserted, inserted.branches.main.head)).toEqual(path(doc))
})
