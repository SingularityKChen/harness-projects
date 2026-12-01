/**
 *
 */
import {
  CapabilityKey, ProjectErrorCode, projectError, providerErr, providerError, type ExternalObjectRef, type MutationAttemptRecord, type ProjectError, type ResolvedBinding,
  type StartWorkExternalIntent, type StartWorkExternalOperation,
} from '@harness-projects/capabilities'
import { ExecutionContextStatus, ProviderErrorCode, type ExecutionContextId, type ProviderBindingId } from '@harness-projects/domain'
import { toProjectError, unsupportedCapability } from './capabilities.ts'
import type { CoreContext } from './context.ts'
import { operationDeniedReason } from './runtime-access.ts'
import { routeDevelopment, type DevelopmentRoute } from './development-route.ts'
import { StartWorkFallback, type StartOutcome, type StartWorkRequest } from './execution-context.ts'
import {
  beginWrite, confirmWrite, markFailed, markUnknown, markWriting, reconcileWrite, reportFor, WritePhase,
  type ReconcileProbe, type WriteReport,
} from './write-machine.ts'

type Development = NonNullable<ResolvedBinding['development']>
/** 每次真实读均在冻结挂载/仓库上重新采样；预检仅观察 worktree.create 拒绝，不以读成功清写拒绝。 */
export function guardedDevelopmentReads(context: CoreContext, route: Extract<DevelopmentRoute, { ok: true }>): Development {
  const keys = new Map<PropertyKey, CapabilityKey>([['getRepository', CapabilityKey.DevelopmentRepositoryRead], ['listBranches', CapabilityKey.DevelopmentRepositoryRead], ['getWorktree', CapabilityKey.DevelopmentWorktreeRead], ['preflightWorktree', CapabilityKey.DevelopmentWorktreeCreate]])
  return new Proxy(route.provider, { get(provider, method) {
    const run = Reflect.get(provider, method), key = keys.get(method)
    if (typeof run !== 'function') return run
    if (!key) return run.bind(provider)
    return async (...args: unknown[]) => {
      try {
        const binding = route.binding.ref.bindingId, target = route.repository.externalId, version = context.runtimeAccess.operationVersion(binding, key, target)
        const error = await context.runtimeAccess.operation(route.binding, key, target, context.policy, key === CapabilityKey.DevelopmentWorktreeCreate ? 'write' : 'read', version)
        if (error) return providerErr(providerError(error.code === ProjectErrorCode.PermissionDenied ? ProviderErrorCode.PermissionDenied : error.code === ProjectErrorCode.NotSupported ? ProviderErrorCode.NotSupported : ProviderErrorCode.Unavailable, error.message))
        const ticket = key === CapabilityKey.DevelopmentRepositoryRead ? context.runtimeAccess.captureDelivery(binding, key, target) : undefined
        if (ticket) await context.runtimeAccess.beginDelivery(ticket, true)
        let result
        try { result = await run.apply(provider, args) }
        catch (error) { if (ticket) await context.runtimeAccess.settleDelivery(ticket, false); throw error }
        if (!result.ok && result.error.code === ProviderErrorCode.PermissionDenied) {
          if (ticket) { context.runtimeAccess.denyDelivery(ticket); await context.runtimeAccess.settleDelivery(ticket, true) }
          else context.runtimeAccess.observeOperation(binding, key, target, true)
          return providerErr(providerError(ProviderErrorCode.PermissionDenied, operationDeniedReason(key)))
        }
        if (ticket) {
          await context.runtimeAccess.settleDelivery(ticket, false)
          await context.runtimeAccess.syncDelivery(target)
        }
        if (result.ok && (context.runtimeAccess.operationVersion(binding, key, target) !== version || ticket && !context.runtimeAccess.currentOperationRead(ticket))) return providerErr(providerError(ProviderErrorCode.Unavailable, `${key} 准入版本变化，请重新验证`))
        if (result.ok && !ticket && key !== CapabilityKey.DevelopmentWorktreeCreate) context.runtimeAccess.observeOperation(binding, key, target, false, version)
        return result
      } catch { return providerErr(providerError(ProviderErrorCode.Unavailable, `${key} 读取确认未能提交，请重新验证`)) }
    }
  } })
}

export interface Names { readonly branch: string; readonly path: string | undefined; readonly worktreeKey: string }
interface StepOutcome {
  readonly report: WriteReport; readonly ok: boolean; readonly value: string | undefined
  readonly failureKey?: CapabilityKey | undefined
  /** 被接管分支的头提交；只有分支步产得出它，工作树步为 undefined。 */
  readonly headCommit?: string | undefined
}

/** 补偿序列里 git 步骤的完整结果面；bindingId 同时用于写尝试账本的目标记录。 */
export interface GitOutcome {
  readonly contextId: ExecutionContextId
  readonly report: WriteReport
  readonly ok: boolean
  readonly bindingId: ProviderBindingId | undefined
  readonly status: ExecutionContextStatus
  readonly branchExternalId: string | undefined
  readonly worktreeExternalId: string | undefined
  /** 实际落地的分支头提交。接管一个既有分支时它是事实，不是可推导的值——所以要报出来。 */
  readonly branchHeadCommit: string | undefined
}

/**
 * 步骤回填钩子：每一步成功后由调用方落盘；默认 no-op，既有调用方不变。
 *
 * 钩子只决定**什么时候写**，写入本身仍然只有 `provision()` 一个调用方——provider 不落盘，
 * core 也不允许出现第二个写者。
 */
export type RecordStep = (outcome: GitOutcome, operation: 'createBranch' | 'createWorktree') => Promise<void>
type BeforeExternalWrite = (operation: StartWorkExternalOperation) => Promise<void>

/** 归一化后的 slug；`undefined` 表示这个 id 归一化之后为空（退化输入）。 */
function slugOrUndefined(raw: string): string | undefined {
  const cleaned = raw.replace(/[^A-Za-z0-9._-]+/g, '-')
  let start = 0; let end = cleaned.length
  // 首尾各走一次，不在合法的长内部连字符段上反复尝试尾锚定匹配。
  while (start < end && cleaned[start] === '-') start += 1
  while (end > start && cleaned[end - 1] === '-') end -= 1
  return start === end ? undefined : cleaned.slice(start, end)
}

/** 谱系投影用的展示名：退化 id 用它兜底，只影响标签——写入路径由 `namesProblem` 拒绝。 */
function slug(raw: string): string {
  return slugOrUndefined(raw) ?? 'work-item'
}

/**
 * 写入路径的身份闸门（批次计划 D6）：`slug` 对退化输入会塌成共享字面量 `work-item`，
 * 于是两个不同的工作项共用同一个分支名——那是一个**可猜的身份**，与「名字即身份」冲突。
 * 返回拒绝原因；合法 id 返回 undefined。
 */
export function namesProblem(workItemId: string): string | undefined {
  if (typeof workItemId !== 'string' || workItemId.trim() === '') return '工作项 id 不能为空'
  return slugOrUndefined(workItemId) === undefined
    ? `工作项 id ${JSON.stringify(workItemId)} 归一化后为空，无法派生稳定的分支名与工作树路径`
    : undefined
}

/** 分支与工作树的默认命名：只由工作项 id 派生，不含任何本机路径；谱系投影复用同一权威。 */
export function branchNameFor(workItemId: string): string {
  return `work/${slug(workItemId)}`
}
/** 未观察工作树的中性句柄：稳定 key，不是 checkout 内相对路径。 */
export function worktreeKeyFor(workItemId: string): string {
  return slug(workItemId)
}

/** 分支名与工作树路径都可由调用方覆盖；默认值只由工作项 id 派生，不含任何本机路径。 */
export function namesFor(request: StartWorkRequest): Names {
  const path = request.worktreePath
  return {
    branch: request.branchName ?? branchNameFor(request.workItemId),
    path: path === undefined || path.trim() === '' ? undefined : path,
    worktreeKey: slug(request.workItemId),
  }
}

function gitFailure(
  contextId: ExecutionContextId, report: WriteReport, bindingId: ProviderBindingId | undefined,
  branch: string | undefined, branchHeadCommit: string | undefined = undefined,
  worktreeExternalId: string | undefined = undefined,
): GitOutcome {
  // 失败的尝试也必须携带**已耐久的工作树句柄**（对账 ack 证明过的物质身份，只有新否定证据才能清掉）；清成 undefined 会让重启按默认目标重发。
  return {
    contextId, report, ok: false, bindingId, status: ExecutionContextStatus.Failed,
    branchExternalId: branch, worktreeExternalId, branchHeadCommit,
  }
}

export function outcomeOf(git: GitOutcome, fallback?: StartWorkFallback, runExternalId?: string): StartOutcome {
  return {
    contextId: git.contextId, status: git.status, branchExternalId: git.branchExternalId,
    worktreeExternalId: git.worktreeExternalId, branchHeadCommit: git.branchHeadCommit,
    fallback, runExternalId,
  }
}

/** 分步回填用的中间结果面：序列没走完，状态仍是 `Provisioning`，不得报 `Ready`。 */
function stepRecord(
  contextId: ExecutionContextId, report: WriteReport, bindingId: ProviderBindingId | undefined,
  branchExternalId: string | undefined, branchHeadCommit: string | undefined,
  worktreeExternalId: string | undefined = undefined,
): GitOutcome {
  return {
    contextId, report, ok: true, bindingId, status: ExecutionContextStatus.Provisioning,
    branchExternalId, worktreeExternalId, branchHeadCommit,
  }
}

export async function provisionGit(
  context: CoreContext, request: StartWorkRequest, names: Names, contextId: ExecutionContextId,
  recordStep: RecordStep = async () => {}, frozenRoute?: DevelopmentRoute, beforeExternalWrite: BeforeExternalWrite = async () => {},
  adopted?: AdoptedGitStep, retry?: GitIntent,
): Promise<GitOutcome> {
  const route = frozenRoute ?? await routeDevelopment(context, request.repositoryId, CapabilityKey.DevelopmentWorktreeCreate, 'write')
  if (!route.ok) return gitFailure(contextId, markFailed(beginWrite(names.path ?? names.worktreeKey), route.error), undefined, undefined)
  const { repository } = route, provider = guardedDevelopmentReads(context, route)
  const bindingId = repository.bindingId
  // 恢复：上下文里已经记录了分支步的结果就**整个跳过它**——不解析 `fromRef`，因此「基线是否
  // 前进」不进入判定。分支名是身份，我们记录的那一行是所有权（批次计划 D1 / D2）。
  const recorded = await context.storage.getExecutionContext(contextId)
  // 被对账采纳的分支身份**已经由认领事务写回记录**（D9/D14）：`decided` 这一条就是唯一来源，
  // 因此这里不需要第二份 adopted 分支实现——预检、branchName 拒绝与跳过 ensureBranch 都走同一条路径。
  const decided = recorded?.branchExternalId
  // 已确认句柄优先；absent 重发输入来自认领事务保留的 typed intent，但不冒充已存在的句柄。
  const durablePath = recorded?.worktreeExternalId ?? (retry?.operation === 'createWorktree' ? retry.input.path : undefined)
  const intent: Names = durablePath === undefined ? names : { ...names, path: durablePath }
  // 调用方在重放时声明一个**不同**的分支名是**矛盾**，不是新输入：序列已经决定了身份，静默采纳新名字
  // 会让「报出去的身份」与「磁盘上的事实」分叉——工作树落在新名字上、而 `branchExternalId` 报的是旧名字，
  // 与 PR #160 第二轮 P1 是同一形态。所以拒绝并点名两个名字，而不是忽略调用方的输入。
  if (decided !== undefined && request.branchName !== undefined && request.branchName !== decided) {
    const message = `本次请求声明的分支名 ${request.branchName} 与已经决定的分支身份 ${decided} 不一致：`
      + '重放不得改变已经决定的身份，请去掉 branchName 或另开一次供应'
    return gitFailure(
      contextId, markFailed(beginWrite(names.branch), projectError(ProjectErrorCode.InvalidInput, message)),
      bindingId, decided, undefined, recorded?.worktreeExternalId,
    )
  }
  // 预检也属于同一条供应序列：恢复时分支身份已经由先前的 ack 决定，
  // 分支敏感 provider 不得看本次请求重新推导的 names.branch。
  // 预检照跑（它仍是权限与安全边界），但看到的是序列已经决定 / 被采纳的身份：
  // 分支名取已决定的分支，工作树路径取被采纳的持久句柄。
  const preflightIntent: Names = {
    ...intent,
    ...(decided === undefined ? {} : { branch: decided }),
    ...(adopted?.operation === 'createWorktree' ? { path: adopted.value } : {}),
  }
  const target = await preflightWorktree(provider, repository, preflightIntent)
  if (!target.ok) return gitFailure(contextId, target.report, bindingId, decided, undefined, recorded?.worktreeExternalId)
  const branchVersion = context.runtimeAccess.operationVersion(bindingId, CapabilityKey.DevelopmentBranchCreate, request.repositoryId)
  const prior = decided === undefined ? undefined : await branchProbe(provider, repository, decided)
  if (prior?.probe.error?.code === ProjectErrorCode.PermissionDenied) return gitFailure(contextId, markFailed(beginWrite(decided), prior.probe.error), bindingId, decided, undefined, recorded?.worktreeExternalId)
  const branch = decided === undefined
    ? await ensureBranch(provider, repository, names.branch, beforeExternalWrite, retry?.operation === 'createBranch' ? retry.input : undefined)
    : {
      report: confirmWrite(markWriting(beginWrite(decided)), decided),
      ok: true, value: decided,
      headCommit: prior?.headCommit,
    }
  if (!branch.ok || branch.value === undefined) {
    if (!branch.failureKey && branch.report.error?.code === ProjectErrorCode.PermissionDenied) context.runtimeAccess.observeOperation(bindingId, CapabilityKey.DevelopmentBranchCreate, request.repositoryId, true)
    return gitFailure(contextId, branch.report, bindingId, undefined, undefined, recorded?.worktreeExternalId)
  }
  if (decided === undefined) context.runtimeAccess.observeOperation(bindingId, CapabilityKey.DevelopmentBranchCreate, request.repositoryId, false, branchVersion)
  // 分支步已经成功：立刻回填，然后才跑工作树步。中断在两步之间时，重放因此能跳过它。
  // 工作树步用的是**序列已经决定的分支**（`branch.value`），不是本次请求重新算出来的 `names.branch`：
  // 序列一旦决定了身份，后续每一步都必须用它，否则「报出去的」与「落盘的」会指向两个分支。
  // 工作树步**正常重跑**才能保证工作树真的在（PR #160 的 F1 教训）；幂等由稳定的实体身份提供，不由跳过提供。
  // 唯一的例外是同 key 对账已经用**持久句柄**读到「工作树在、且检出同一分支」：那时才采信对账证据并跳过它。
  // 回填必须携带记录里已有的工作树句柄：分支步回填写 `undefined` 会清掉认领事务刚写入的被采纳身份（F1b）。
  await recordStep(stepRecord(contextId, branch.report, bindingId, branch.value, branch.headCommit, recorded?.worktreeExternalId), 'createBranch')
  const worktreeVersion = context.runtimeAccess.operationVersion(bindingId, CapabilityKey.DevelopmentWorktreeCreate, request.repositoryId)
  const worktree = adopted?.operation === 'createWorktree'
    ? { report: reportFor(WritePhase.Reconciled, { attemptedValue: adopted.value, lastKnownAuthoritative: adopted.value }, undefined), ok: true, value: adopted.value }
    : await ensureWorktree(provider, repository, branch.value, intent, target.path, beforeExternalWrite, retry?.operation === 'createWorktree' ? retry.input : undefined)
  if (!worktree.ok || worktree.value === undefined) {
    if (!worktree.failureKey && worktree.report.error?.code === ProjectErrorCode.PermissionDenied) context.runtimeAccess.observeOperation(bindingId, CapabilityKey.DevelopmentWorktreeCreate, request.repositoryId, true)
    return gitFailure(contextId, worktree.report, bindingId, branch.value, branch.headCommit, recorded?.worktreeExternalId)
  }
  // 跳过被证明的工作树步不得把该写能力记成健康（D10）：`observeOperation(..., false, ...)` 只表示「刚刚成功写过」。
  if (adopted?.operation !== 'createWorktree') context.runtimeAccess.observeOperation(bindingId, CapabilityKey.DevelopmentWorktreeCreate, request.repositoryId, false, worktreeVersion)
  const done: GitOutcome = {
    contextId, report: worktree.report, ok: true, bindingId, status: ExecutionContextStatus.Ready,
    branchExternalId: branch.value, worktreeExternalId: worktree.value, branchHeadCommit: branch.headCommit,
  }
  // 工作树末步只回填句柄，状态仍是 Provisioning：Ready 要等调用方的最终事务把关系与账本一并提交；返回值的 Ready 只表示外部供应完成。
  await recordStep({ ...done, status: ExecutionContextStatus.Provisioning }, 'createWorktree')
  return done
}

async function ensureBranch(provider: Development, repository: ExternalObjectRef, name: string, before: BeforeExternalWrite,
  retryInput?: Extract<StartWorkExternalOperation, { operation: 'createBranch' }>['input'],
): Promise<StepOutcome> {
  if (provider.createBranch === undefined) {
    return { report: markFailed(beginWrite(name), unsupportedCapability(CapabilityKey.DevelopmentBranchCreate)), ok: false, value: undefined }
  }
  let input = retryInput
  if (input === undefined) {
    const base = await baseRef(provider, repository)
    if (!base.ok) return { report: markFailed(beginWrite(name), base.error), ok: false, value: undefined, failureKey: CapabilityKey.DevelopmentRepositoryRead }
    input = { repository: { ...repository, url: undefined }, name, fromRef: base.value }
  }
  await before({ operation: 'createBranch', input })
  let result
  try { result = await provider.createBranch(structuredClone(input)) }
  catch (error) { return { report: markUnknown(markWriting(beginWrite(name)), projectError(ProjectErrorCode.ResultUnknown, String(error))), ok: false, value: undefined } }
  if (result.ok) {
    return { report: confirmWrite(markWriting(beginWrite(name)), name), ok: true, value: name, headCommit: result.value.headCommit }
  }
  const error = toProjectError(result.error)
  if (result.error.code === ProviderErrorCode.Conflict) {
    const found = await branchProbe(provider, repository, name)
    if (found.probe.found) {
      return { report: confirmWrite(markWriting(beginWrite(name)), name), ok: true, value: name, headCommit: found.headCommit }
    }
    if (found.probe.error !== undefined) {
      return { report: markUnknown(markWriting(beginWrite(name)), found.probe.error), ok: false, value: undefined, failureKey: CapabilityKey.DevelopmentRepositoryRead }
    }
  }
  if (result.error.code !== ProviderErrorCode.AmbiguousResult) {
    return { report: markFailed(beginWrite(name), error), ok: false, value: undefined }
  }
  const probed = await branchProbe(provider, repository, name)
  const report = reconcileWrite(markUnknown(markWriting(beginWrite(name)), error), probed.probe)
  const reconciled = report.phase === WritePhase.Reconciled
  return { report, ok: reconciled, value: reconciled ? name : undefined, headCommit: probed.headCommit, failureKey: probed.probe.error ? CapabilityKey.DevelopmentRepositoryRead : undefined }
}

async function ensureWorktree(
  provider: Development, repository: ExternalObjectRef, branch: string, names: Names, target: string | undefined, before: BeforeExternalWrite,
  retryInput?: Extract<StartWorkExternalOperation, { operation: 'createWorktree' }>['input'],
): Promise<StepOutcome> {
  if (provider.createWorktree === undefined) {
    return { report: markFailed(beginWrite(target ?? names.worktreeKey), unsupportedCapability(CapabilityKey.DevelopmentWorktreeCreate)), ok: false, value: undefined }
  }
  const canonicalPath = target ?? names.path
  const input = retryInput ?? { repository: { ...repository, url: undefined }, worktreeKey: names.worktreeKey, branch, ...(canonicalPath === undefined ? {} : { path: canonicalPath }) }
  await before({ operation: 'createWorktree', input })
  let result
  try { result = await provider.createWorktree(structuredClone(input)) }
  catch (error) { return { report: markUnknown(markWriting(beginWrite(target ?? names.worktreeKey)), projectError(ProjectErrorCode.ResultUnknown, String(error))), ok: false, value: undefined } }
  if (!result.ok) {
    if (result.error.code === ProviderErrorCode.Conflict) {
      if (provider.getWorktree === undefined) {
        return { report: markFailed(beginWrite(target ?? names.worktreeKey), projectError(ProjectErrorCode.NotSupported, '工作树冲突无法在当前 provider 上确认')), ok: false, value: undefined }
      }
      const ref = { bindingId: repository.bindingId, objectKind: 'worktree', externalId: target ?? names.path ?? names.worktreeKey, url: undefined }
      const observed = await provider.getWorktree({ worktree: ref })
      if (observed.ok && observed.value.branch === branch) {
        return { report: confirmWrite(markWriting(beginWrite(target ?? names.worktreeKey)), observed.value.path), ok: true, value: observed.value.path }
      }
      return { report: markFailed(beginWrite(target ?? names.worktreeKey), observed.ok ? projectError(ProjectErrorCode.Conflict, '工作树冲突但分支不匹配') : toProjectError(observed.error)), ok: false, value: undefined, failureKey: CapabilityKey.DevelopmentWorktreeRead }
    }
    if (result.error.code !== ProviderErrorCode.AmbiguousResult) {
      return { report: markFailed(beginWrite(target ?? names.worktreeKey), toProjectError(result.error)), ok: false, value: undefined }
    }
    if (provider.getWorktree === undefined) return { report: markUnknown(markWriting(beginWrite(target ?? names.worktreeKey)), toProjectError(result.error)), ok: false, value: undefined }
    // 结果不确定：与分支步同一个对账出口（评审 P3）——读回同路径，检出同一分支即 reconciled，确定不存在才 failed，读失败仍是 unknown。
    const handle = target ?? names.path ?? names.worktreeKey
    const unknown = markUnknown(markWriting(beginWrite(handle)), toProjectError(result.error))
    let observed
    try { observed = await provider.getWorktree({ worktree: { bindingId: repository.bindingId, objectKind: 'worktree', externalId: handle, url: undefined } }) }
    catch (error) { return { report: markUnknown(markWriting(beginWrite(handle)), projectError(ProjectErrorCode.ResultUnknown, String(error))), ok: false, value: undefined } }
    if (observed.ok && observed.value.branch !== branch) return { report: markFailed(beginWrite(handle), projectError(ProjectErrorCode.Conflict, `创建结果不确定，对账读到的工作树检出 ${observed.value.branch}，不是 ${branch}`)), ok: false, value: undefined } // 与 conflict 路径同判 Failed
    const probe = { found: observed.ok, value: observed.ok ? handle : undefined, error: observed.ok || observed.error.code === ProviderErrorCode.NotFound ? undefined : toProjectError(observed.error) }
    const report = reconcileWrite(unknown, probe)
    return report.phase === WritePhase.Reconciled && observed.ok ? { report, ok: true, value: observed.value.path } : { report, ok: false, value: undefined, failureKey: CapabilityKey.DevelopmentWorktreeRead }
  }
  return { report: confirmWrite(markWriting(beginWrite(result.value.path)), result.value.path), ok: true, value: result.value.path }
}

async function preflightWorktree(
  provider: Development, repository: ExternalObjectRef, names: Names,
): Promise<{ readonly ok: true; readonly path: string | undefined } | { readonly ok: false; readonly report: WriteReport }> {
  if (provider.preflightWorktree === undefined) return { ok: true, path: undefined }
  const result = await provider.preflightWorktree({ repository, worktreeKey: names.worktreeKey, branch: names.branch, ...(names.path === undefined ? {} : { path: names.path }) })
  if (result.ok) return { ok: true, path: result.value.path }
  return { ok: false, report: markFailed(beginWrite(names.path ?? names.worktreeKey), result.error.code === ProviderErrorCode.PermissionDenied
    ? projectError(ProjectErrorCode.PermissionDenied, operationDeniedReason(CapabilityKey.DevelopmentWorktreeCreate)) : toProjectError(result.error)) }
}

/** 基线分支读不到不是致命错误：用约定名继续，创建失败会得到结构化结果。 */
async function baseRef(provider: Development, repository: ExternalObjectRef): Promise<{ readonly ok: true; readonly value: string } | { readonly ok: false; readonly error: ProjectError }> {
  const found = await provider.getRepository(repository)
  if (!found.ok) return { ok: false, error: toProjectError(found.error) }
  if (found.value.defaultBranch !== undefined && found.value.defaultBranch !== '') {
    return { ok: true, value: found.value.defaultBranch }
  }
  return {
    ok: false,
    error: projectError(ProjectErrorCode.NotFound, '无法确定仓库基线；请在 provider binding 注入 defaultBranch，或提供 origin/HEAD、唯一本地分支或约定分支'),
  }
}

interface BranchProbe { readonly probe: ReconcileProbe; readonly headCommit: string | undefined }

const PROBE_PAGE_SIZE = 100
/** 页数上限：同时兜住「同一游标循环」与「游标一直前进但永不结束」两种违反端口分页义务的 provider。 */
const PROBE_MAX_PAGES = 1000

/**
 * 按名字找分支：逐页读、找到即停，只有读完全部页（`nextCursor === undefined`）才回答「不存在」。
 * 读失败或超过页数上限一律回答「不知道」（`probe.error`），对账因此停在 `unknown` 而不是 `markFailed`——
 * 三个消费者（conflict 复用、ambiguous 对账、接管路径的头提交报告）因此在分支多于一页时都得到正确事实。
 * 端口的分页义务见 `development-provider.ts`；头提交只做报告，读不到时报 `undefined`，不改变序列走向。
 */
async function branchProbe(provider: Development, repository: ExternalObjectRef, name: string): Promise<BranchProbe> {
  let cursor: string | undefined
  for (let page = 0; page < PROBE_MAX_PAGES; page += 1) {
    let listed
    try { listed = await provider.listBranches({ repository, cursor, limit: PROBE_PAGE_SIZE }) }
    catch (error) { return { probe: { found: false, value: undefined, error: projectError(ProjectErrorCode.ResultUnknown, String(error)) }, headCommit: undefined } }
    if (!listed.ok) return { probe: { found: false, value: undefined, error: toProjectError(listed.error) }, headCommit: undefined }
    const found = listed.value.items.find((item) => item.name === name)
    if (found !== undefined) return { probe: { found: true, value: found.name, error: undefined }, headCommit: found.headCommit }
    if (listed.value.nextCursor === undefined) return { probe: { found: false, value: undefined, error: undefined }, headCommit: undefined }
    cursor = listed.value.nextCursor
  }
  const error = projectError(
    ProjectErrorCode.ResultUnknown,
    `读了 ${PROBE_MAX_PAGES} 页仍没有读完分支列表，无法确认分支 ${name} 是否存在：provider 的游标没有结束`,
  )
  return { probe: { found: false, value: undefined, error }, headCommit: undefined }
}
/** 未决 Git 创建步的持久意图：重启对账唯一接受的输入形状（issue #191）。 */
type GitIntent = Extract<StartWorkExternalIntent, { operation: 'createBranch' | 'createWorktree' }>

/** 重启对账的结论；只在一次调用内存在，不落盘（ExecPlan D3 不新增持久形状）。 */
export type GitReconcileOutcome =
  | { readonly kind: 'adopted'; readonly operation: 'createBranch' | 'createWorktree'; readonly value: string; readonly headCommit: string | undefined }
  | { readonly kind: 'absent'; readonly operation: 'createBranch' | 'createWorktree' }
  | { readonly kind: 'conflict'; readonly attemptedValue: string | undefined; readonly lastKnownAuthoritative: string | undefined; readonly error: ProjectError }
  | { readonly kind: 'inconclusive'; readonly error: ProjectError }

/** 被对账采纳的那一步：值就是已落地的身份，头提交只在分支步可得。 */
export type AdoptedGitStep = Extract<GitReconcileOutcome, { kind: 'adopted' }>

/**
 * 只认「可对账的未决 Git 创建步」：intent 是两种 Git 创建之一，且槽位停在可恢复的未决形态——
 * - 根 state `unknown`：settle 已提交的未决结论（#673 原路径）；
 * - 根 state `pending` 且 intent.state `pending`：beforeExternal 已提交、外部写结果未知的崩溃残留（#682）。
 *
 * 两者共用同一只读对账与同一结论类型；崩溃残留的额外资格（租约过期、上下文仍在供应、跨步一致、
 * 进程内无 owner）由 `start-work.ts` 的 `reconcileReplay` 判定，本函数只回答「这行的意图形状是否可对账」。
 */
export function recoverableGitIntent(attempt: MutationAttemptRecord): GitIntent | undefined {
  const intent = attempt.externalIntent
  if (attempt.commandName !== 'startWork' || intent === undefined) return undefined
  if (intent.operation !== 'createBranch' && intent.operation !== 'createWorktree') return undefined
  if (attempt.state === 'unknown') return intent
  return attempt.state === 'pending' && intent.state === 'pending' ? intent : undefined
}

/** 报告面用的自然键：分支名 / 持久工作树句柄（没有句柄时退回稳定 key）。 */
export function gitIntentKey(intent: GitIntent): string {
  return intent.operation === 'createBranch' ? intent.input.name : intent.input.path ?? intent.input.worktreeKey
}

const RECONCILE_READ_ONLY = '对账只读，未重发外部写入'
/** 读不出唯一结论：保留读失败自身的 code（ExecPlan D4），只在消息里补一条「只读」事实。 */
function readOnlyFailure(error: ProjectError): GitReconcileOutcome {
  return { kind: 'inconclusive', error: projectError(error.code, `${error.message}；${RECONCILE_READ_ONLY}`) }
}

/**
 * 未决 Git 创建步的只读对账：用**持久 intent 里的精确输入**读回外部对象，回答
 * adopted / absent / conflict / inconclusive。它不写任何本地状态，也不改变所有权。
 *
 * 分支走 `branchProbe`（读完所有分页才敢说不存在）；工作树只认持久 `path` 句柄——
 * 拿本次请求重新推导句柄会读到另一个目标。两种读都经 `guardedDevelopmentReads`，
 * 与首遇路径共享同一读门与能力记账口径；provider 抛错也归 inconclusive。
 */
export async function reconcileGitStep(
  context: CoreContext, route: Extract<DevelopmentRoute, { ok: true }>, intent: GitIntent,
): Promise<GitReconcileOutcome> {
  const provider = guardedDevelopmentReads(context, route)
  if (intent.operation === 'createBranch') {
    const name = intent.input.name
    const probed = await branchProbe(provider, route.repository, name)
    if (probed.probe.error !== undefined) return readOnlyFailure(probed.probe.error)
    if (!probed.probe.found) return { kind: 'absent', operation: 'createBranch' }
    return { kind: 'adopted', operation: 'createBranch', value: name, headCommit: probed.headCommit }
  }
  const path = intent.input.path
  if (path === undefined) return readOnlyFailure(projectError(ProjectErrorCode.ResultUnknown, '未决工作树意图没有持久句柄，无法对账'))
  if (provider.getWorktree === undefined) return readOnlyFailure(projectError(ProjectErrorCode.NotSupported, '当前 Development provider 没有工作树读能力，无法对账'))
  const ref = { bindingId: route.binding.ref.bindingId, objectKind: 'worktree', externalId: path, url: undefined }
  let observed
  try { observed = await provider.getWorktree({ worktree: ref }) }
  catch (error) { return readOnlyFailure(projectError(ProjectErrorCode.ResultUnknown, String(error))) }
  if (!observed.ok) {
    if (observed.error.code === ProviderErrorCode.NotFound) return { kind: 'absent', operation: 'createWorktree' }
    return readOnlyFailure(toProjectError(observed.error))
  }
  const branch = intent.input.branch
  if (observed.value.branch !== branch) {
    return {
      kind: 'conflict', attemptedValue: branch, lastKnownAuthoritative: observed.value.branch,
      error: projectError(ProjectErrorCode.Conflict, `对账读到工作树 ${path} 检出 ${observed.value.branch}，不是持久意图里的 ${branch}`),
    }
  }
  return { kind: 'adopted', operation: 'createWorktree', value: observed.value.path, headCommit: undefined }
}
