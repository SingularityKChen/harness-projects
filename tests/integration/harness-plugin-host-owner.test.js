import '../fixtures/resolution-preflight.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { mkdtemp, rm, mkdir, symlink, writeFile, link, realpath } from 'node:fs/promises'
import { spawn, spawnSync, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { createInterface } from 'node:readline'
import { DatabaseSync } from 'node:sqlite'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { createHostComposition } from '../../apps/harness-plugin/src/host-composition.ts'
import { acquireHostOwner } from '../../apps/harness-plugin/src/host-owner-lease.ts'
import { createPlanningLifetime } from '../../apps/harness-plugin/src/host-planning-lifetime.ts'
import { catalogOf } from '../../apps/harness-plugin/src/host-providers.ts'
import { world } from '../fixtures/change-request-world.mjs'

const optionsFor = (root) => ({ dataPath: path.join(root, 'workspace.sqlite'), catalog: new Map(), resolveCredential: async () => undefined })
const busy = { code: 'data_root_in_use', recoverable: true }
const hostModule = new URL('../../apps/harness-plugin/src/host-composition.ts', import.meta.url).href
const turn = () => new Promise((resolve) => setImmediate(resolve))
const childCleanups = new WeakMap()
function ownChild(t, child) {
  const exited = once(child, 'close')
  childCleanups.get(t).push(async () => { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); await exited })
  return exited
}
async function childHost(t, root) {
  const child = spawn(process.execPath, ['--input-type=module', '-e', `
    import {createHostComposition} from ${JSON.stringify(hostModule)};
    try { const host=await createHostComposition({dataPath:process.argv[1],catalog:new Map(),resolveCredential:async()=>undefined});
      console.log(JSON.stringify({owner:true})); process.stdin.once('data',async()=>{await host.dispose();process.exit()});
    } catch(e) {console.log(JSON.stringify({owner:false,code:e.code,recoverable:e.recoverable}));}
  `, path.join(root, 'workspace.sqlite')], { stdio: ['pipe', 'pipe', 'pipe'] })
  let stderr = ''; child.stderr.on('data', (value) => { stderr += value })
  const exited = ownChild(t, child)
  const lines = createInterface({ input: child.stdout })
  const message = await Promise.race([once(lines, 'line').then(([line]) => JSON.parse(line)), exited.then(() => { throw Error(stderr || 'owner child exited before handshake') })])
  return { child, message, close: async (signal) => { if (child.exitCode === null && child.signalCode === null) { if (signal) child.kill(signal); else child.stdin.end('release\n') }; await exited } }
}
async function temporary(t) {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), 'host-owner-')))
  const cleanup = []; childCleanups.set(t, cleanup)
  t.after(async () => { for (const stop of cleanup) await stop(); await rm(root, { recursive: true, force: true }) })
  return root
}

test('Host owner: 同一数据根的第二 Host 在业务准入前结构化拒绝，正常释放后可重开', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'host-owner-'))
  const options = { dataPath: path.join(root, 'workspace.sqlite'), catalog: new Map(), resolveCredential: async () => undefined }
  let first, second
  try {
    first = await createHostComposition(options)
    await assert.rejects(async () => { second = await createHostComposition(options) }, (error) => {
      assert.equal(error.code, 'data_root_in_use')
      assert.equal(error.recoverable, true)
      assert.match(error.message, /关闭.*Host.*重试/)
      assert.equal(error.message.includes(root), false)
      return true
    })
    await first.dispose()
    second = await createHostComposition(options)
  } finally { await second?.dispose(); await first?.dispose(); await rm(root, { recursive: true, force: true }) }
})

test('Host owner: 真实进程/祖先别名互斥，不同根和业务数据库独立，正常/硬退出后释放', async (t) => {
  const parent = await temporary(t), root = path.join(parent, 'harness-projects')
  const holder = await childHost(t, root)
  assert.equal(holder.message.owner, true)
  await assert.rejects(() => createHostComposition(optionsFor(root)), busy)
  const alias = path.join(parent, 'alias'); await symlink(parent, alias)
  await assert.rejects(() => createHostComposition(optionsFor(path.join(alias, 'harness-projects'))), busy)
  const independent = await createHostComposition(optionsFor(path.join(parent, 'independent')))
  await independent.dispose()
  const business = new DatabaseSync(path.join(root, 'workspace.sqlite'))
  try { business.exec('BEGIN IMMEDIATE; ROLLBACK') } finally { business.close() }
  await holder.close()
  const crashed = await childHost(t, root); assert.equal(crashed.message.owner, true)
  await crashed.close('SIGKILL')
  const reopened = await createHostComposition(optionsFor(root)); await reopened.dispose()
  assert.equal((await fs.promises.stat(path.join(root, 'host-owner.sqlite'))).size, 0)
  assert.equal(fs.existsSync(path.join(root, 'host-owner.sqlite-journal')), false)
})

test('Host owner: 两个首次启动的真实进程只有一个 owner，失败者不释放获胜者锁', async (t) => {
  const root = path.join(await temporary(t), 'harness-projects')
  const children = await Promise.all([childHost(t, root), childHost(t, root)])
  assert.deepEqual(children.map(({ message }) => message.owner).sort(), [false, true])
  assert.deepEqual(children.find(({ message }) => !message.owner).message, { owner: false, ...busy })
  await assert.rejects(() => createHostComposition(optionsFor(root)), busy)
})

test('Host owner: second Host 拒绝前不打开业务 fd，已有业务事务的 OS 锁保持有效', async (t) => {
  const root = await temporary(t), options = optionsFor(root), host = await createHostComposition(options)
  const db = new DatabaseSync(options.dataPath)
  try {
    db.exec('BEGIN EXCLUSIVE')
    await assert.rejects(() => createHostComposition(options), busy)
    const result = spawnSync(process.execPath, ['-e', `const{DatabaseSync}=require('node:sqlite');let d;try{d=new DatabaseSync(process.argv[1],{timeout:0});d.exec('BEGIN EXCLUSIVE');console.log('acquired')}catch(e){console.log(e.errcode)}finally{d?.close()}`, options.dataPath], { encoding: 'utf8' })
    assert.equal(result.status, 0); assert.equal(result.stdout.trim(), '5', '失败的 second Host 不能通过普通 close 掉业务库的锁')
  } finally { db.close(); await host.dispose() }
})

test('Host owner: 非空/链接/非文件/遗留 sidecar 拒绝且不修改外部哨兵', async (t) => {
  for (const kind of ['symlink', 'hardlink', 'nonempty', 'directory', 'journal', 'wal', 'shm', ...(process.platform === 'win32' ? [] : ['fifo'])]) await t.test(kind, async (t) => {
    const parent = await temporary(t), root = path.join(parent, 'harness-projects'); await mkdir(root, { mode: 0o700 })
    const file = path.join(root, 'host-owner.sqlite'), sentinel = path.join(parent, 'sentinel'); await writeFile(sentinel, 'protected bytes')
    if (kind === 'symlink') await symlink(sentinel, file)
    else if (kind === 'hardlink') await link(sentinel, file)
    else if (kind === 'nonempty') await writeFile(file, 'not an empty lock')
    else if (kind === 'directory') await mkdir(file)
    else if (kind === 'fifo') execFileSync('mkfifo', [file])
    else await writeFile(file + '-' + kind, 'sidecar sentinel')
    await assert.rejects(() => createHostComposition(optionsFor(root)), { name: 'HostAuthorityError', message: 'Host project data is unavailable' })
    assert.equal(await fs.promises.readFile(sentinel, 'utf8'), 'protected bytes')
    assert.equal(fs.existsSync(path.join(root, 'workspace.sqlite')), false, '锁拒绝前不创建业务文件')
  })
})

test('Host owner: ticket 的 raw epoch 防 ABA，wrapper abort 不提前释放租约', async (t) => {
  const root = await temporary(t), owner = await acquireHostOwner(root)
  let release
  try {
    assert.equal(typeof owner.capture, 'function', 'owner 必须签发可撤销票据')
    const ticket = owner.capture(() => true); assert.equal(ticket.isCurrent(), true)
    await owner.run(() => Promise.resolve(), true)
    assert.equal(ticket.isCurrent(), false, '写开始又结束不能令旧票重新有效')
    const lifetime = createPlanningLifetime(15, owner.run)
    const port = lifetime.wrap({ startRun: () => new Promise((resolve) => { release = resolve }) })
    const pending = port.startRun(); await turn(); lifetime.stop(); await assert.rejects(pending)
    assert.equal(owner.capture(() => true), undefined)
    const releasing = owner.release()
    await assert.rejects(() => acquireHostOwner(root), busy)
    release(); await releasing
    const next = await acquireHostOwner(root); await next.release()
  } finally { release?.(); await owner.release() }
})

test('Host owner: 普通只读调用与持续 reconcile 不阻挡释放或改写 epoch', async (t) => {
  const root = await temporary(t), owner = await acquireHostOwner(root), lifetime = createPlanningLifetime(10, owner.run)
  const ticket = owner.capture(() => true), port = lifetime.wrap({ getRun: () => new Promise(() => {}), async *reconcile() { await new Promise(() => {}) } })
  const reading = port.getRun(), watching = port.reconcile()[Symbol.asyncIterator]().next()
  await turn(); assert.equal(ticket.isCurrent(), true, '只读不是 raw 写，也不推进写 epoch')
  lifetime.stop(); await Promise.all([assert.rejects(reading), assert.rejects(watching)])
  await owner.release()
  const next = await acquireHostOwner(root); await next.release()
})

test('Host owner: bounded 释放后强制 GC 仍保留未退休 raw 的 OS 租约', async (t) => {
  const root = await temporary(t), module = new URL('../../apps/harness-plugin/src/host-owner-lease.ts', import.meta.url).href
  const child = spawn(process.execPath, ['--expose-gc', '--input-type=module', '-e', `
    import {acquireHostOwner} from ${JSON.stringify(module)};
    let owner=await acquireHostOwner(process.argv[1]); owner.run(()=>new Promise(()=>{}),true); void owner.release(); owner=null;
    for(let i=0;i<3;i++){globalThis.gc();await new Promise(r=>setImmediate(r))}
    console.log('ready');process.stdin.resume();
  `, root], { stdio: ['pipe', 'pipe', 'pipe'] })
  const exited = ownChild(t, child)
  const lines = createInterface({ input: child.stdout }); assert.equal((await once(lines, 'line'))[0], 'ready')
  await assert.rejects(() => createHostComposition(optionsFor(root)), busy)
  child.kill('SIGKILL'); await exited
  const reopened = await createHostComposition(optionsFor(root)); await reopened.dispose()
})

test('Host owner: 锁叶子身份变化撤销本地写准入，不重建或采纳替身', { skip: process.platform === 'win32' }, async (t) => {
  const root = await temporary(t), host = await createHostComposition(optionsFor(root)), file = path.join(root, 'host-owner.sqlite')
  try {
    await fs.promises.rename(file, file + '.held')
    await writeFile(file, '')
    await assert.rejects(() => host.call('createWorkspace', { actorRef: { kind: 'user' }, idempotencyKey: 'foreign-inode', name: 'must not write' }), { name: 'HostAuthorityError' })
    const db = new DatabaseSync(path.join(root, 'workspace.sqlite'))
    try { assert.equal(db.prepare('SELECT count(*) AS n FROM workspace').get().n, 0) } finally { db.close() }
  } finally { await host.dispose() }
})

for (const phase of ['fetch', 'body']) test(`Host owner: 真实 HTTP ${phase} 叶子晚于 wrapper 时保锁且不追加外部写`, async (t) => {
  const w = await world(t, 'SQLite'), entered = Promise.withResolvers(), gate = Promise.withResolvers()
  const catalog = catalogOf(Object.values(w.providers).map((provider) => ({ definition: provider.definition, configuration: {}, create: async ({ fetch }) => provider === w.f.provider ? new Proxy(provider, {
    get(target, key) {
      const fn = Reflect.get(target, key, target)
      return key === 'createChangeRequest' ? async (input) => { const response = await fetch('https://example.invalid/write', { method: 'POST' }); await response.json(); return fn.call(target, input) } : typeof fn === 'function' ? fn.bind(target) : fn
    },
  }) : provider })))
  const response = { json: () => { entered.resolve(); return phase === 'body' ? gate.promise : {} } }
  const options = { dataPath: w.path, workspaceId: w.workspace.id, catalog, resolveCredential: async () => undefined,
    fetch: () => { if (phase === 'fetch') { entered.resolve(); return gate.promise } return Promise.resolve(response) } }
  let host = await createHostComposition(options), premature
  try {
    const pending = host.call('createChangeRequest', { ...w.request, actorRef: { kind: 'user' } }); void pending.catch(() => undefined)
    await entered.promise; host.stop(); await host.dispose(Date.now() + 50)
    try { await assert.rejects(async () => { premature = await createHostComposition(options) }, busy) }
    finally { await premature?.dispose() }
    gate.resolve(phase === 'fetch' ? response : {}); await pending.catch(() => undefined); await turn(); await turn()
    assert.equal(w.f.mutations().length, 0, 'stop 后的 late HTTP 值不能触发后继写')
    host = await createHostComposition(options)
  } finally { gate.resolve(response); await host.dispose() }
})
