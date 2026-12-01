import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { AsyncLocalStorage } from 'node:async_hooks'
import { assertPrivateAcl } from './host-private-acl.ts'
import { HostAuthorityError } from './remote.ts'

export const HOST_OWNER_FILE = 'host-owner.sqlite'
// 仅保留 OS 资源，防止有界 dispose 后 GC 关闭 DatabaseSync；不参与 owner/死亡判断。
const retained = new Set<object>()
const unavailable = () => new HostAuthorityError('Host project data is unavailable')
class HostDataRootInUseError extends HostAuthorityError {
  readonly code = 'data_root_in_use'
  readonly recoverable = true
  constructor() { super('此数据根已有 Host 正在使用，请关闭另一 Host 后重试。') }
}
const inspect = (file: string) => {
  try { return fs.lstatSync(file, { bigint: true }) }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; return undefined }
}
const same = (left: fs.BigIntStats, right: fs.BigIntStats) => left.dev === right.dev && left.ino === right.ino
const plain = (entry: fs.BigIntStats) => entry.isFile() && entry.nlink === 1n && entry.size === 0n
  && (process.platform === 'win32' || entry.uid === BigInt(process.getuid!()))

/** private 根先于此函数准入；固定空文件仅承载 OS 锁，不保存 owner/PID/业务事实。 */
export async function acquireHostOwner(directory: string, signal?: AbortSignal) {
  let db: DatabaseSync | undefined, fd: number | undefined
  try {
    signal?.throwIfAborted()
    const canonical = fs.realpathSync(directory), root = fs.statSync(canonical, { bigint: true })
    const file = path.join(canonical, HOST_OWNER_FILE), before = inspect(file)
    if (before && !plain(before)) throw unavailable()
    for (const suffix of ['-journal', '-wal', '-shm']) if (inspect(file + suffix)) throw unavailable()
    // SQLite 负责首次创建和同进程 fd 协调；争用者绝不能先 raw open/close 该 inode。
    db = new DatabaseSync(file, { timeout: 0 })
    if (db.prepare('PRAGMA journal_mode=MEMORY').get()?.journal_mode !== 'memory') throw unavailable()
    db.exec('BEGIN EXCLUSIVE')
    fd = fs.openSync(file, fs.constants.O_RDWR | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK)
    const identity = fs.fstatSync(fd, { bigint: true })
    if (!plain(identity) || !same(identity, fs.lstatSync(file, { bigint: true }))) throw unavailable()
    if (process.platform !== 'win32') {
      await assertPrivateAcl([fd], performance.now() + 3000, signal)
      fs.fchmodSync(fd, 0o600)
      if ((fs.fstatSync(fd).mode & 0o777) !== 0o600) throw unavailable()
    }
    signal?.throwIfAborted()
    let closed = false, stopping = false, raw = 0, epoch = 0n
    let releasing: Promise<void> | undefined, finish: (() => void) | undefined
    const scope = new AsyncLocalStorage<boolean>()
    const assertActive = () => {
      try {
        const entry = fs.lstatSync(file, { bigint: true })
        if (closed || stopping || !plain(entry) || !same(entry, identity) || !same(root, fs.statSync(canonical, { bigint: true }))) throw unavailable()
      } catch { if (!stopping) { stopping = true; epoch++ }; throw unavailable() }
    }
    assertActive()
    const idle = () => { if (raw === 0) finish?.() }
    const stop = () => { if (!stopping) { stopping = true; epoch++ } }
    const owner = { assertActive, stop,
      run: <T>(work: () => T | PromiseLike<T>, write = false): T | PromiseLike<T> => {
        if (!write && !scope.getStore()) return work()
        assertActive(); raw++; epoch++
        const done = () => { raw--; epoch++; idle() }
        return scope.run(true, () => {
          let task: Promise<T>
          try { task = Promise.resolve(work()) } catch (error) { task = Promise.reject(error) }
          return task.then((value) => { done(); return value }, (error) => { done(); throw error })
        })
      },
      capture: (current: () => boolean) => {
        const valid = () => { try { assertActive(); return raw === 0 && current() } catch { return false } }
        if (!valid()) return undefined
        const captured = epoch
        return { isCurrent: () => captured === epoch && valid() }
      },
      release: (): Promise<void> => releasing ??= new Promise((resolve, reject) => {
        stop()
        finish = () => {
          if (closed) return
          closed = true
          // POSIX: 先关 SQLite，最后关闭同 inode 身份 fd；固定文件永不删除。
          try { try { db!.close() } finally { fs.closeSync(fd!) }; resolve() } catch (error) { reject(error) }
          finally { retained.delete(owner) }
        }
        idle()
      }),
    }
    retained.add(owner)
    return owner
  } catch (error) {
    try { db?.close() } finally { if (fd !== undefined) fs.closeSync(fd) }
    if ((error as { errcode?: number }).errcode === 5) throw new HostDataRootInUseError()
    throw error instanceof HostAuthorityError ? error : unavailable()
  }
}
export type HostOwnerLease = Awaited<ReturnType<typeof acquireHostOwner>>
export type AcquireHostOwner = (directory: string, signal?: AbortSignal) => Promise<HostOwnerLease>
