# 崩溃残留 Pending Git 意图的重启对账 ExecPlan

> 状态：Completed（2026-12-01 工程技术验收与独立复评完成；最终 head 发布回读、批准及合并仍由父会话执行）
> 创建：2026-11-27
> 范围：issue #682 —— 把 #673 的「同 key 重放前只读对账」从 `unknown` 行扩展到崩溃残留的 `pending` Git 意图（`createBranch` / `createWorktree`），在持久租约过期后由同 key 重放在认领事务内采纳或重发，保留现有 owner/generation 围栏；不新增列、表、端口、迁移或第二权威。
> 上游输入：issue #682 正文与验收；issue #191（保持 OPEN）；issue #683（跨 key/后继所有权，保持 OPEN）；`docs/exec-plan/completed/2026-11-21-restart-reconciliation.md`（D6/D20/D21/D23）；`docs/adr/ADR-0016-start-work-owner-generation.md`；`AGENTS.md` §1.1、§2、§7–§9；`PLANS.md`。
> 执行上下文：分支 `fix/crash-left-pending-recovery`，隔离工作树 `.worktrees/crash-left-pending-recovery/`；初始基线 `origin/main f5b731a4`（易失值不回抄正文，用 `git rev-parse HEAD` 回读）。

## Purpose / Big Picture

完成之后，一个在**外部 Git 写之前**或**写调用期间**进程被杀掉的 Start Work，不再永久停在「正在处理」：重启（或重新组装 Core）后，用户用**同一份表单、同一个 idempotency key** 再提交一次，core 先按持久 `externalIntent` 里的精确目标做一次只读对账，再决定答复与续跑：

- 目标其实已经在外部落地（分支已存在 / 工作树已登记且检出期望分支）：**采纳**并把这次开始工作做完，报 `saved` / `ready`，不重发那一步外部写；
- 目标被完整读取证明不存在（分支读完所有分页无同名 / 工作树确定 `not_found`）：在认领事务里覆盖旧槽位后**恰好重发一次**那一步，其余步骤照旧，报 `saved` / `ready`；
- 读不出来（不可用、权限拒绝、缺能力、缺持久句柄、provider 抛错）：保持 `unknown`，**零写入、零外部写、不起第二个 run**，错误里说清「对账只读，未重发」；
- 对账读到目标被别的分支占用：结构化 `conflict`，两侧值都报出，零写入；
- 资格不满足（无有效退休票据、租约未过期、进程内仍有 owner、run 已存在、代际/绑定/指纹不一致、上下文已记录不一致步骤）：保留 `pending`，不探测、不写。

用户可见的最小成功证据：一个 `pending` 的 Start Work 在重启且租约过期后，用同一 key 再提交一次即收敛到 `ready`，分支、工作树、run 各只有一份；provider 仍不可读时再提交仍是 `unknown` 而不是伪 Saved，也不会产生第二份外部对象。

## Context and Orientation

### 问题形状（已核实）

Start Work 在**每个真实外部写之前**用 `beforeExternal`（`packages/core/src/start-work.ts` 585–593）在同一事务里写 `mutation_attempt`：根 `state='pending'`、`externalIntent.state='pending'`、精确 input、`contextId`、`ownerGeneration`、`bindingId`。provider 调用返回后，成功路径立刻 `recordStep` 回填上下文并把该步标成 `saved`；失败路径在 settle 里把根写成 `unknown`/`failed`。

因此**崩溃残留**有三种形状：

| 崩溃点 | 根 state | intent.state | 上下文 | 今天的行为 |
|---|---|---|---|---|
| 认领事务已提交、`beforeExternal` 之前 | pending | intent 不存在 | provisioning | `safeResume` 可续跑（已工作） |
| `beforeExternal` 已提交、该步外部写/回执之前 | **pending** | **pending** | provisioning | **永久 pending（本 issue 的缺口）** |
| 某步已回填、下一步 `beforeExternal` 之前 | pending | 上一步 saved | provisioning | `safeResume` 可续跑（已工作） |
| 写结果不确定、settle 已提交 | unknown | unknown | failed | #673 已实现只读对账 |

只有第二行是 #682 的目标。它今天无法恢复：`reconcileReplay`（`start-work.ts` 198–224）用 `unknownGitIntent`（`git-provisioning.ts` 386–391）作谓词，后者只接受 `attempt.state === 'unknown'`；同 key 重放于是走 `replayRequest`（`start-work.ts` 169–182）的 `unresolved` 分支，把根 `pending` 逐字投影成 `pending` 报告，永远不再尝试。基线实测：崩溃残留行在越过 31s 租约后同 key 重放仍是 `writeState='pending'`、探针读 0 次、代际不变（证据见 `Surprises & Discoveries` S1）。

### 与既有机制的关系

- **#673（已完成）**：`unknown` 行的同 key 只读对账与「采纳 / 重发 / 冲突 / 未知」四态、采样行逐字复核、写门拒绝保留可恢复 unknown。本计划**复用同一形状**，不改其行为。
- **#191（保持 OPEN）**：其关闭条件没有子集限定；本 PR 只补一个子集（同 key / 崩溃残留 pending / Git 两创建步），关闭关系与范围口径沿用 #673 的 D20/D23 处理方式（见 D5）。
- **#683（保持 OPEN）**：跨 key 接管（新 key 取代旧未决槽位）与后继所有权。本计划**不**放开跨 key：新 key 在旧行未决时仍被 `pendingClaim` 挡成 `pending`。
- **#193**：Ready 缺 run 的对账属执行域，本计划不碰；`record.status === 'ready'` 一律不接受 pending 恢复（见 D8）。

### 关键术语

- **未决写（unresolved）**：`unresolved(attempt)`（`start-work.ts` 226–228）为真，即 intent 存在且（intent.state ∈ {pending, unknown} 或根 state 为 unknown）。它是 `safeResume` 的否决条件，也是今天 pending 行永久重放的机制。
- **崩溃残留 pending 意图**：根 `state='pending'` 且 `externalIntent.state='pending'` 的 Git 创建步。
- **只读对账（reconcile）**：用持久 intent 的精确输入读回外部目标，返回 `adopted` / `absent` / `conflict` / `inconclusive`；只在一次调用内存在，不落盘（`GitReconcileOutcome`，`git-provisioning.ts` 376–383）。
- **探针（probe）**：分支走 `branchProbe`（逐页读到 `nextCursor === undefined` 才敢说不存在）；工作树走 `getWorktree`，句柄**只能是** `intent.input.path`。
- **租约**：`PROVISIONING_LEASE_MS = 30_000`（`start-work.ts` 403）；`needsSupply`（422–424）在上下文终态或 `provisioning` 且租约过期时为真。租约只决定**何时允许探测/接管**，不是「外部没发生」的证据。
- **代际（generation）**：`provisioningGeneration`，每次认领 +1；`owned()`（297–302）是唯一写围栏。旧 owner 的迟到写一律 `OwnerLost`。
- **进程内 owner 否决（activeOwners veto）**：`activeOwners`（`start-work.ts` 104、124、239）记录本 CoreContext 内正在供应的 context。它只用于**拒绝发起恢复**，不授予任何权限。

### 相关文件

- `packages/core/src/start-work.ts`：入口、`reconcileReplay`、`claimContext`、`provision`、`saveContext`、`existingResult`。
- `packages/core/src/git-provisioning.ts`：`unknownGitIntent`、`reconcileGitStep`、`provisionGit`、`branchProbe`。
- `packages/core/src/write-machine.ts`：`WriteLedger.record/replay`（`record` 不写 `externalIntent`，155–164）。
- `packages/capabilities/src/storage.ts`：`MutationAttemptRecord` / `StartWorkExternalIntent` / `ExecutionContextRecord`（85–120、145–208、358–403）。
- `packages/storage/sqlite/migrations/001_init.sql`：329、338 两行 DDL 注释（**只读，不修改**，见 D3）。
- 测试：`tests/integration/start-work-step-recording.test.js`（#673 判别用例）、`start-work-external-intent.test.js`、`start-work-request-binding.test.js`、`start-work-owner-fencing.test.js`、`local-git-core-provisioning.test.js`、夹具 `tests/integration/local-git-fixture.js`。

### 当前状态与基线证据（历史时点，易失值以回读命令为准）

以下在 `f5b731a4` 的主检出根目录实测（工作树与主检出同 commit；工作树内运行前需先执行 V0）：

- V1 `pnpm run typecheck`：exit 0、无输出。
- V3 四个文件：`tests 142 / pass 142 / fail 0`。
- V4 三个文件：`local-git-core-provisioning` 20/20；`execution-uniqueness + retry-identity` 54/54。
- 一次性只读探针（未入库，见 S1）：`createBranch` 与 `createWorktree` 的崩溃残留 pending 行，越过 31s 租约后同 key 重放均得到 `writeState='pending'`、探针 0 次、代际仍为 1、外部对象计数不变。

## Design / Spec

### 方案（采纳）

在**既有**同 key 重放路径上把对账入口的谓词与资格从「unknown 行」扩到「崩溃残留 pending 行」，其余形状完全复用 #673：

1. **谓词（`git-provisioning.ts`）**：把 `unknownGitIntent` 改名为 `recoverableGitIntent`（调用点只有 `start-work.ts` 一处），保持 `unknown` 分支逐字不变，新增 `pending` 分支：
   - `attempt.commandName === 'startWork'`；
   - `attempt.state === 'unknown'`（原路径，不改），或 `attempt.state === 'pending' && intent.state === 'pending'`（新路径）；
   - `intent.operation ∈ {createBranch, createWorktree}`；
   - 返回值形状不变（`GitIntent`），`reconcileGitStep` / `gitIntentKey` 零改动。
2. **入口资格（`start-work.ts` `reconcileReplay`）**：在现有守卫之外，对新路径追加：
   - `record.status === 'Provisioning'` 且 `leaseExpired(record.provisioningStartedAt, now)`（不碰终态与 Ready；terminal 的 pending 行不是合法产品状态）；
   - 失败步骤一致性（同一意图目标）：`createBranch` 要求 `record.branchExternalId === undefined`；`createWorktree` 要求 `record.branchExternalId === intent.input.branch` 且 `record.worktreeExternalId === undefined`；
   - `!activeOwners.get(context)?.has(contextId)`（进程内 owner 否决；unknown 路径同样加，语义上 unknown 时 owner 已退出，不改变现有行为）。
   - 现有守卫全部保留：`!requestMismatch`、record 存在且 `needsSupply`、无 run、`intent.contextId === contextId`、`intent.ownerGeneration === record.provisioningGeneration`、`selectDevelopment` 成功且 `bindingId === attempt.bindingId`。
3. **只读对账**：直接调用现有 `reconcileGitStep(context, route, intent)`，零改动；结论语义见下表。
4. **认领事务内的时序资格复核（`claimContext`）**：`Resuming` 增加 `record: ExecutionContextRecord`；`sampled` 的判定从「只比 attempt 行」改为「attempt 行与 execution_context 记录都逐字相同」（用事务内的 `tx` 读取）；不等即视为「没有对账证据」，完全回落到今天的 replay/observe 语义（不抛错、不采纳、不写）。`generation = nextGeneration(existing)` 只在 sampled 成立时执行。
5. **被采纳句柄的持久化**：`claimContext` 的过期 Provisioning 续跑分支（`start-work.ts` 508）今天只写 `adoptedBranch`；本轮在同一事务里把 `adoptedWorktree` 也写回（`worktreeExternalId`），并订正该处「unknown 行归属终态接管分支，写在这里不可判别」的注释——pending 行让这个分支第一次可携带对账证明的工作树句柄。其它写路径（分支回填、settle、`has_worktree` 边）不动。
6. **不新增任何持久形状**：不加列/表/端口/迁移/开关；`reconcileGitStep` 结论不落盘；不存在「怎么知道的」第二状态轴。

### 对账结论 → 行为

**2026-12-01 F1 修订**：下表原 `absent` 的“覆盖旧槽位 + 内存 resendPath”设计由本段取代（Superseded by 本段，2026-12-01）。真实 Git/SQLite 证明，认领提交后再次崩溃会丢失原目标，默认目标漂移后写到 B；若 A 迟到落地，原对象被遗忘且同 key 永久 failed。新方案：在认领事务里把原 typed `externalIntent` 的精确 input 原子转交新 generation，根与 intent 保持 pending；不把 absent 路径写成 ack 句柄。供应只重发该持久 input；`beforeExternal` 仅允许当前 generation、同 binding/context/operation/input 的 pending 意图幂等续写。步骤回填按 operation 推进，分支回填不结清后继 worktree intent。其它未决槽位仍拒绝。无新状态列、表、公共 API 或通用恢复框架。

**F2 初审暂停记录**：首审发现正式第二 Host 可在旧 owner 仍活时接管同 key；D1/D4 的原残余声明不足以豁免 #682 AC1/AC3。原“等待裁定/本批不实施”由以下消费方案取代（2026-12-01）；候选与人类具体裁定见 `docs/review/pr-701-owner-authority-decision.md`。

**F2 消费方案（2026-12-01）**：人类原话“采用你优化后的方案 1”；单根单可写 Host、真实 raw 退休、write epoch 及 issuer 归前置 #706/ADR-0017，本 PR 仅消费可选 `pendingGitRecovery.capture()` → 同步 `ticket.isCurrent()`。pending Git 探测前、探测后及认领事务提交前复核同一票，异常/无票/撤销均保守拒绝。认领提交前是线性化点，若已经写入新 intent/generation 后撤销，必须事务内抛专用错误回滚整笔，再回放 pending，不做提交后补偿。公共认领处还覆盖 `safeResume` 的无 intent/已 saved intent 路径；这两种形态均由真实命令提交后中断证明可达，不能仅保护 `recoverableGitIntent` 分支。activeOwners 只额外 veto；unknown 既有对账不依赖此票据。

**孤儿 Git 效果**：OS 租约只证明 Host 已退，不证明其 Git 子进程结束。真实 `reference-transaction` prepared hook 持引用锁时目标分支尚不可见，absent 重发会得到真实确定拒绝；拒绝只证明本次重发未成功，不能否定原进程稍后落地。所有原意图重发失败（含后续 unknown 重放和认领后权限撤销）保留 unknown 与精确 input；原进程释放锁并落地后可采纳。没有新增来源标记列，也不把第一次失败转换后的 unknown 当作不同业务状态。该 Core/Git 反例不冒充正式 Host 硬退出证据，后者在接合前置完整实现后补齐。

| 结论 | 判定依据 | 行为 | 用户可见 |
|---|---|---|---|
| `adopted`（branch） | `branchProbe` 读完所有分页并命中 `intent.input.name` | 认领事务写 adopted branch + 代际 +1；`provisionGit` 因 `record.branchExternalId` 已存在而跳过 `ensureBranch`；继续工作树与 run | `saved` / `ready`；`branchExternalId` = 持久 intent 的名字；`branchHeadCommit` 来自探针 |
| `adopted`（worktree） | `getWorktree({externalId: intent.input.path})` 命中且 `branch === intent.input.branch` | 认领事务写 adopted branch（若有）与 **adopted worktree 句柄** + 代际 +1；`provisionGit` 跳过 `ensureWorktree`；预检使用被采纳路径 | `saved` / `ready`；`worktreeExternalId` = 探针命中的路径 |
| `absent` | 分支读完所有分页无同名；工作树确定 `not_found` | 原“覆盖旧槽位 + 内存 resendPath”方案已由本节 F1 修订取代（2026-12-01）：原 typed intent/input 同事务转交新 generation；仅重发原精确输入 | `saved` / `ready`；外部对象各一份 |
| `conflict` | 工作树命中但检出分支 ≠ `intent.input.branch` | 零写入，报告 `attemptedValue` / `lastKnownAuthoritative` | `conflict`，两侧值都可见 |
| `inconclusive` | 读失败/权限/缺能力/缺 `intent.input.path`/provider 抛错 | 零写入、零外部写；保留 pending 行与 provisioning 上下文 | `unknown` + 读失败自身 code + 「对账只读，未重发」 |
| 不合资格 | 任一资格条件不满足 | 完全沿用今天：`replayRequest` / `safeResume` / observe | `pending`，零写入 |

**报告阶段（WritePhase）的诚实口径**：最终结果面的 report 来自**最后一个实际步骤**。被采纳的是 branch、工作树随后被真实创建时，最终 report 是 `confirmed`；被采纳的是 worktree（末步）时是 `reconciled`。两者 `writeState='saved'`、`confirmed=true`。本计划**不为**「必须报 reconciled」新增合成报告（见 D10）；验收只断言 `writeState` / `confirmed` / `status` / 外部对象计数。

### 你不该期待的行为（边界）

- 租约未过期时同 key 重放仍报 `pending`，**不探测**：租约是既有接管边界，不是新时间权威；用户等 30s 后再试即可。
- 进程内仍有 owner 在供应时，即使租约过期也不探测、不取代：本进程的 owner 是唯一能让「外部调用还在飞」成立的证据，不能被时间阈值推翻（D1）。
- 跨 key（换 idempotency key）仍被保守阻挡成 `pending`：这是 #683 的范围，本 PR 不开（D4）。
- `intent.input.path` 缺失的 pending 工作树意图只能停在 `unknown`：没有持久句柄就无法证明目标，新增耐久输入字段越出范围（#673 D21 的 R-A 同源残余）。
- `absent` 的分支重发会按 provider 当前默认分支重新取基线（`ensureBranch → baseRef`），不重放 `intent.input.fromRef`：与 #673 同一残余（分支名不变、只影响起点），不产生第二份对象。

### 被放弃的方案

1. **给 `mutation_attempt` 加 `resolution`/`last_known_state` 列或新表**：把「怎么知道的」物化成第二状态轴（L1/#119 已拆掉），且结论会过期；issue #682 验收 1 明示禁止第二列/第二权威。
2. **把 pending 行按「租约过期」直接判成可重发（不探测）**：租约不是外部副作用的证据；不探测就重发会违反「先对账再动作」，且可能对已落地的分支/工作树再发一次写。issue 验收 2 明示禁止。
3. **启动时批量扫描 `mutation_attempt` 做对账**：把宿主启动与外部可用性硬耦合，且仍要落「上次对账结论」才能避免重复扫描，等于方案 1 的变体。
4. **新 key 接管旧未决槽位**：与端口契约「未决槽位由 core 跨 key 阻挡」（`capabilities/storage.ts` 398–400）与 DDL 注释冲突；属 #683，需要新 authority 规则。
5. **由对账直接结算并对外报 Saved（不续跑供应）**：会让「分支在、工作树/run 未建」冒充权威 Saved，违反「外部写 ack/reconcile 前本地不得显示权威 Saved」（`AGENTS.md` §1.1）。
6. **自动推进「退休代际」的 pending 意图**（某设计提出：认领后如遗留 ownerGeneration < 当前代际的 pending intent，就替它推进）：**不可达**（见 D7 的证明），且会让写者在 `owned(generation)` 之外改 intent 行，等于第二个写者；驳回。
7. **把恢复探测放进查询/读路径或 `WriteLedger.replay`**：读路径调 provider 越过读门与 Host 权威；`replay` 只回答已结算收据。
8. **修改 `001_init.sql` 的过期注释**：单资产基线字节冻结（#596/#658/#659），SQL 不得改（D3）。

### 不变量（实现与测试都必须成立）

- I1 对账只读：`adopted/absent/conflict/inconclusive` 任一结论在认领事务之前零写入；结论不落盘。
- I2 所有恢复写入只发生在认领事务或 `owned(generation)` 内；provider I/O 不进事务。
- I3 时序资格：认领事务内 attempt 行**与** execution_context 记录都必须与采样逐字相同，否则不得采纳。
- I4 代际围栏不变：旧 owner 的迟到写一律 `OwnerLost`，不得覆盖后继；`preflight`/provider 读不能绕过写门。
- I5 采纳不重发：被证明落地的步骤不发起外部写；被证明缺失才重发，且恰好一次。
- I6 `absent` 只能来自完整读取（分支分页读完 / 确定 `not_found`）；读失败、权限、缺能力、provider 抛错一律 `inconclusive`。
- I7 不确定不冒充：`inconclusive` 保持 `unknown`，零外部写、不起第二个 run；不得把 unknown 显示成 Saved。
- I8 未决槽位跨 key 仍保守阻挡；新 key 不因本改动获得接管能力。
- I9 `unknown` 行（#673）既有四态、不可变收据、跨 key 阻挡与权限拒绝保证保持；原“行为逐字不变”由 F1 修订取代（2026-12-01），共享 absent 路径也必须原子保留精确 input，不能重复保留已证实的恢复缺陷。
- I10 只有被 ack 或被只读对账证明的句柄才可耐久；`has_worktree` 边仍只由成功结算写。

### 命名与边界决策

- 谓词函数改名 `recoverableGitIntent`（旧名 `unknownGitIntent` 在扩展后不再准确）；结论类型与 `reconcileGitStep` 形状不变。
- 不新增 wire 字段、不新增客户端状态、不改 UI 文案；`pending` 与 `unknown` 的既有展示语义不变。
- 恢复的判定由持久记录、Host 可撤销退休票据与当次只读探测共同组成；`activeOwners` 只用于否决，不作为授权（原“只由记录+探测”已由 F2 消费方案取代，2026-12-01）。

## Global Constraints

- **允许改的文件（唯一声明处）**：
  - `packages/core/src/git-provisioning.ts`
  - `packages/core/src/start-work.ts`
  - `tests/integration/start-work-pending-recovery.test.js`（新增）
  - `tests/integration/start-work-external-intent.test.js`
  - `tests/integration/start-work-request-binding.test.js`
  - `tests/integration/local-git-fixture.js`、`tests/integration/local-git-core-provisioning.test.js`
  - `tests/integration/start-work-owner-fencing.test.js`、`tests/integration/start-work-execution-uniqueness.test.js`、`tests/integration/start-work-retry-identity.test.js`
  - `tests/integration/start-work-sqlite-registration.test.js`（仅既有已退出故障 owner 的恢复夹具显式退休模型）
  - `docs/exec-plan/completed/2026-11-27-crash-left-pending-git-recovery.md`（本计划）
  - `docs/review/pr-701-mmp-review.md`、`docs/review/pr-701-owner-authority-decision.md`（本轮评审、修复与具体权威候选）
  - `docs/README.md`（仅 Active 索引一行）
- **禁止改**：`packages/capabilities/`、`packages/domain/`、`packages/storage/sqlite/`（含 `001_init.sql` 与任何迁移）、`packages/client/`、`packages/controller/`、`packages/ui/`、`packages/ui-model/`、`packages/providers/`、`apps/`、`tests/contract/`、`tests/e2e/`、`.github/`、`docs/adr/`、`docs/architecture/`、`docs/product/`、`package.json`、`pnpm-lock.yaml`。
- 不新增依赖、端口、表、列、事件、迁移、兼容层或开关；不做数据修复。
- **体量**（估）：生产 `+60/−19`；测试 `+370/−14`（新文件约 340、两个既有文件约 44）；文档 360 行（本计划 359 + `docs/README.md` 索引 1）。技术改动合计约 463（用户预算 800，仓库硬上限 1000）；文档 360（用户 1300，硬上限 1500）。实现后以 V6 回读的实测数为准；若实测技术改动 > 800，先取得人类对预算的确认，不得静默越过。
- **2026-12-01 重估（父按当前规则重估，取代上一条实施预算）**：800 是 issue 目标，硬约束为代码 ≤1000；父据本次 authority 缺口和独立前置拆分，将本 PR Core 消费闭环重估为约 850–900，正式 Host 接合后预计 955–980；不是人类批准过该数值，不改 Project CodeBudget/Status。实际超过 900 先回报最小闭环，超过 1000 必须重切交付，不机械删测试或压缩算法。文档仍按目标 1300/硬帽 1500。
- **判别力**：只允许新增用例与新增断言；不删既有用例、不放宽既有断言、不改变既有注入语义。`unknown` 行（#673）的 142 条既有用例必须逐字保持绿。
- **行为边界**：不放开跨 key；不改变 `pending`/`unknown`/`saved` 的 `WriteState` 映射；不改 UI；不改 provider 契约；不新增公开 API。
- 语言：文档正文中文；代码标识符、路径与命令英文；提交信息 `<type>(<scope>): <中文摘要>`，正文说明为什么，末尾 `Closes #682` + `Refs #191` + `Refs #683`（PR body 同一口径）。
- 验证命令只在 `Validation and Acceptance` 定义一次（V0–V8），批次只引用编号；同一命令不重复展开。
- 证据带执行上下文：所有验证在检出 `fix/crash-left-pending-recovery` 的工作树 `.worktrees/crash-left-pending-recovery/` 根目录运行；先执行 V0 安装依赖；不把本机绝对路径写进文档。
- 易失值（head SHA、测试条数、行数、check 列表）一律写成「回读命令 + 期望」，不回抄成正文事实。

## Plan of Work

### Batch F2-Core · 退休票据、事务回滚与原意图重发

先运行 V10：缺票/抛错/拒票/失效、probe 后撤销、claim 读/写后撤销应红；无 intent/已 saved intent 通过真实命令中断形成，不能手写假行来掩盖 `safeResume`。unknown 不 capture 是兼容正控。然后仅消费前置已落的可选类型，公共认领门拒绝未证明退休的供应态恢复，提交前检查撤销并 throw rollback。既有恢复夹具显式注入“已退休”单元模型，普通 live Core 不能注入它来通过；旧活 owner 测试改为公开拒绝，迟到结算围栏仍以显式后继 generation 验证。V11 使用真实 Git 锁，第一次及连续 unknown 重试均保留原意图，迟到落地可采纳。V2/V3/V4 窄集及因果变异后冻结 Core 候选；父接合完整 #706 Host 后另做真实 Host/硬退出/孤儿 Git 端到端。回滚为本批消费者和相应契约测试一起撤回，不触碰前置 Host 实现。

### Batch F2-Host · 实际 issuer 与硬退出联合验证

复用同文件已有真实 Git/SQLite 夹具、生产 catalog 和新的可复用 Git prepared hook；不复制下层物理排他/全 OS 矩阵。V12 的第一个用例先让生产 local-git raw 在途，第二正式 Host 被拒且原槽位不变，同 Host 切换等待 raw；再注入 ack 后本地步骤事务失败，留下真实 pending。raw 退休并 A→B→A 后，另一工作项的 raw 仍在途时本 pending 不增代；根静止后只恢复原目标一次。第二用例由真实 child Host 在 Git 引用锁阶段被 SIGKILL，确认 Git pid 仍存活；新正式 Host 读 absent、实际重发拒绝后保留 unknown/input，无 run，旧 Git 释放后采纳原分支并只有一个运行。使用生产人工备用签发、固定 synthetic issuer，并强制主会话失败，零真实模型调用；直接计启动调用数，不能只靠唯一行隐藏重复。下层保持只读。通过后仅交独立复评，不自动 resolve/ready/归档/合并。

### Batch F1 · 评审修复：absent 输入跨认领与再次崩溃耐久

**最小闭环**：原 typed intent 与新 generation 同事务保存；未 ack 的路径不成为权威句柄；同代同输入写前续写；分支回填不提前结清 worktree 步。复用现有夹具，在认领/分支回填提交后再次崩溃并关库重开，默认目标 A→B 时仍只恢复 A；原 A 迟到落地时采纳且零重发。先用 V9 验红，再实现并以 V1–V5/V9/变异验证。回滚仅本批修改，不动 F2 决策文件及初审记录。尚未 commit/push；完成后交独立复评。

### Batch 1 · 判别性用例先行（红，只改测试）

**最小闭环**：新用例在旧实现上按预期失败（失败形态是行为断言：`pending` 而非 `saved`/`conflict`/`unknown`，或探针 0 次），两条守卫负控在旧实现上本来就绿；产品代码零改动。

**涉及文件**：`tests/integration/start-work-pending-recovery.test.js`（新增）、`tests/integration/start-work-external-intent.test.js`、`tests/integration/start-work-request-binding.test.js`。

1. **新文件的结构**：沿用 `start-work-external-intent.test.js` 的 `setup(kind)` / `depsOf` / `sqlite()` / `controllableClock` 形状，`kind ∈ {'Fake','SQLite'}`；新增两个夹具：
   - `crashAfterIntentCommit(w, operation)`：包装 `storage.transaction`，在某个事务提交之后检查同 key 行，若 `externalIntent.operation === operation && externalIntent.state === 'pending'` 则抛 `Error('测试注入：意图提交后进程退出')`，且只抛一次。它把「答复 `unknown`、落库 `pending`」的崩溃残留状态造出来（与 `start-work-external-intent.test.js` 既有注入同一手法）。
   - `restart(w)`：SQLite 关库 → 同路径 `openDatabase`/`createSqliteStorage`；Fake 用 `createFakeStorage(exportFakeStorageState(w.storage))`；两者都重新 `composeCore(depsOf(w))`。provider 对象保持（外部对象活在 provider 内存/磁盘上）。
   - 计数辅助：`probes(w)`（包装 `listBranches` 与 `getWorktree`）、`creates(w)`（包装 `createBranch`/`createWorktree`）、`counts(w)`（分支/工作树/run 数）、`attempt(w)`、`record(w)`。**零写入判据 = `mutation_attempt` 行 + `execution_context` 记录逐字相等 + 外部对象计数不变**；不要用整库快照：只读对账经过读门时会写 `sync_cursor`/运行权限记账（S7）。
2. **用例表**（每条都断言「探针 ≥1」与「外部写计数」两个判别点，而不是只看最终 saved；除 C8/C9 外，每条都按表内前置重启或重新组装 core 并推进 31s 越过租约后，用**同一 key** 重放；C8 不推进时钟、C9 保留进程内 owner）：

| # | 场景 | 关键注入 / 前置 | 断言（恢复后同 key） |
|---|---|---|---|
| C1 | pending createBranch，目标不存在 | 崩溃残留后不预建分支 | `saved`/`ready`；探针≥1；`createBranch` 共 1 次（重发恰好一次）；分支 1、工作树 1、run 1；行 `saved` |
| C2 | pending createBranch，目标已存在 | 崩溃前用 provider 直接预建同名分支 | `saved`/`ready`；探针≥1；核心 `createBranch` 0 次；`branchExternalId`=持久 intent 名；`branchHeadCommit`=预建头 |
| C3 | pending createWorktree，目标不存在且默认目标漂移 | 崩溃后把 preflight 默认目标从 `.worktrees/original-target` 改为 `.worktrees/new-default` | `saved`/`ready`；探针≥1；`createWorktree` 共 1 次且输入 `path` 等于持久 `intent.input.path`；工作树只 1 份且路径为 original |
| C4 | pending createWorktree，目标已落地 | 崩溃后用 provider 按 `intent.input.path` 直接建工作树 | `saved`/`ready`；探针≥1；核心 `createWorktree` 0 次；`worktreeExternalId`=持久路径；工作树 1 份 |
| C5 | pending createWorktree，命中但分支不符 | 崩溃后把同路径工作树记录的分支改成 `work/other` | `conflict`；消息点名两侧分支；attempt 行与 context 记录逐字不变；零外部写 |
| C6 | pending 意图 + 读不可用 | 崩溃后把 `listBranches` 或 `getWorktree` 换成 `unavailable` | `unknown`；消息含「对账只读，未重发」；attempt 行与 context 记录逐字不变（读门记账见 S7）；零外部写、无 run |
| C7 | pending 意图 + 写门只读 | 崩溃后用 `policy` 把 `DevelopmentBranchCreate` 与 `DevelopmentWorktreeCreate` 都设为 `ReadOnly` 组装 core | `unknown` + `permission_denied`；行/记录逐字不变、零外部写；恢复策略 + 同 key 后 `saved`/`ready`（F2 形状） |
| C8 | 租约内同 key（负控） | 崩溃后不推进时钟 | `pending`；探针 0；记录与行逐字不变；零外部写 |
| C9 | 进程内 owner 越过租约（负控，M3 判别） | 用 barrier 把 `createWorktree` 挂在半空（同 `start-work-step-recording` 在途用例手法），推进 31s 后同 key 再发 | `pending`；探针 0；记录与行逐字不变 |
| C10 | 采样后记录被别的写者改（M2 判别） | 崩溃残留 createBranch + 已存在分支；在 `listBranches` 探针里直接写 `execution_context`：`status='ready'`、`provisioningGeneration += 5`（行不动） | 不得采纳：`pending`；探针≥1；记录仍为注入值、行逐字不变、零外部写 |
| C11 | 认领提交后崩溃、被采纳工作树句柄必须耐久（M8 判别） | C4 的采纳路径；在同 key 恢复时注入「认领事务提交后抛错」，再重启、改默认目标、推进租约、再同 key | 第一次恢复 `rejects`；重启后同 key `saved`/`ready`；工作树只 1 份且仍是 original 路径；记录 `worktreeExternalId`=original |
| C12 | 手工构造跨步错位记录（M10 判别） | 崩溃残留 createWorktree，但直接改记录 `branchExternalId` 为另一个分支 | 不合资格、不采纳：`pending`；探针 0；attempt 行与 context 记录不变 |

3. **真实 Git / SQLite 重开矩阵**（同一新文件；复用 `tests/integration/local-git-fixture.js` 的 `fixtureFor` / `providerFor` / `controllableClock` / `LEASE_EXPIRED_MS` / `coreContextFor` / `registerWorkItem` / `worktreePaths` / `git`）：
   - G1 pending createBranch 不存在 → 关库重开 → 同 key：`ready`、`refs/heads/work/*` 恰好 1 条、`worktreePaths == [repositoryPath, expectedPath]`；
   - G2 pending createWorktree 不存在 → 关库重开 → 同 key：`ready`、真实磁盘只有主检出 + 1 份工作树、`createWorktree` 真实执行 1 次；
   - G3 pending createWorktree 已落地（用 provider 按持久 `intent.input.path` 直接建）→ 关库重开 → 同 key：`ready`、工作树仍 1 份、不新增登记。
4. **两个既有文件的改写**：
   - `start-work-external-intent.test.js` 末尾「committed intent before call interruption remains conservative」（139–146）：**改写契约**——崩溃残留（答复 `unknown`、落库 `pending`）后，越过 31s **同 key** 重放必须收敛为 `saved`/`ready`、核心 `createBranch` 恰好 1 次、最终行 `saved`；插入断言前先保留「恢复前新 key `replacement` 仍 `pending` 且不占键」作为跨 key 负控（#683 边界）。
   - `start-work-request-binding.test.js` 的「Pending exact replay observes without lease takeover」（55–71）：改名为「进程内 owner 在租约内外都否决接管」，加入 `listBranches`/`getWorktree` 探针计数，断言 `advance ∈ {0, 60_000}` 两档都 `pending`、`probes === 0`、库快照逐字不变。它编码的新契约是：**保护来自进程内 owner 否决，不是「pending 永远不可恢复」**（D1/D11）；数值期望不变是为了保住 in-flight 安全。
   - 不改 `start-work-request-binding.test.js` 的 SQLite 关库重开三阶段用例（145–155）：它用「provider 内抛错」造的是 `unknown` 行，属 #673 已覆盖行为，重复的恢复矩阵由新文件持有，避免同一行为两份用例。
5. **验证（红态）**：V0（首次安装）、V1、V2（期望 C1–C7、C10–C12、G1–G3 失败，失败形态为 `pending !== saved/conflict/unknown` 或 `probes 0 !== ≥1`；C8/C9 绿——负控的定义）、V3（期望既有 142 条仍绿，除被改写的两条按新期望红）、V4。
6. **回滚**：`git revert <Batch 1 commit>`（只删/改测试，产品行为不变）。

### Batch 2 · 生产修复（绿）

**最小闭环**：谓词扩展 + pending 资格 + 认领事务内时序复核 + adopted 句柄耐久；四个新文件用例与两条改写全绿，`unknown` 路径（#673）142 条既有用例逐字保持绿。

**涉及文件**：`packages/core/src/git-provisioning.ts`、`packages/core/src/start-work.ts`（见 `Global Constraints`）。

1. `git-provisioning.ts`（386–391）：`unknownGitIntent → recoverableGitIntent`；新增 pending 分支；注释写清「pending 行是 beforeExternal 已提交、写结果未知的崩溃残留；unknown 行是 settle 已提交的未决结论；两者共用同一只读对账与同一结论类型」。
2. `start-work.ts` 的 `Resuming`（183–187）：加 `record: ExecutionContextRecord`；`reconcileReplay`（198–224）返回它，并按 Design 第 2 条加入 pending 专属资格与 activeOwners 否决；`unknown` 路径只增加 veto、其余不变。
3. `claimContext`（434–516）：先读 `attempt` 与 `existing`，再算 `sampled = resuming !== undefined && isDeepStrictEqual(attempt, resuming.attempt) && isDeepStrictEqual(existing, resuming.record)`；`resuming !== undefined && !sampled` 时按「无 resuming」路径处理（现有 replay / `safeResume` / observe 判定不动）。注意 `pendingClaim` 的「同 key 证据行」放行判定（454–458）继续用 `resuming.attempt`，只在 sampled 成立时才可能进入；不成立时该行会走 observe/replay。
4. `claimContext` 过期 Provisioning 续跑分支（508）：把 `adoptedWorktree` 与 `adoptedBranch` 一并写入同一事务，并订正注释；**不**在其它路径凭空产生句柄（`has_worktree` 边仍只由 settle 写）。
5. 不改 `provisionGit` 的 adopted 逻辑（196–241 已具备：预检使用 adopted 路径、跳过被采纳步骤、不把跳过记成能力健康、branch headCommit 透传）；pending 路径走同一代码。原“完全不改 provisionGit”范围由 Batch F1 取代（2026-12-01）：重发 typed input 与 operation 标注进入原供应序列，不新增第二套供应实现。
6. **验证（绿态）**：V1、V2、V3、V4、V5；记录每条用例的实测输出到 `Progress`。
7. **回滚**：`git revert <Batch 2 commit>`——回到「pending 行永久重放」的旧行为；无 schema/迁移，pending 行仍在且仍被保守阻挡，无数据损坏风险。

### Batch 3 · 变异验证、文档与归档前收尾

**最小闭环**：十个变异各自只让对应判别用例变红（输出逐条记入 `Progress`），每个变异还原后重跑映射命令确认绿；文档（本计划 + `docs/README.md`）落盘，V6/V7/V8 达标。

**涉及文件**：本计划、`docs/README.md`（仅索引），以及变异期间临时改动的两个生产文件（必须逐个还原）。

| 变异 | 改动 | 期望只让谁红 |
|---|---|---|
| M1 | `recoverableGitIntent` 只保留 `state==='unknown'` 分支 | V2 全部 pending 正控（C1–C7、C10–C12、G1–G3） |
| M2 | 删认领事务里的 `isDeepStrictEqual(existing, resuming.record)` | C10 |
| M3 | 删 `reconcileReplay` 的 activeOwners 否决 | C9 |
| M4 | pending 资格去掉 `leaseExpired` / `record.status === 'Provisioning'` | C8 |
| M5 | 工作树 absent 重发改用 `namesFor(request)`（当前默认目标） | C3、G2 |
| M6 | 把 `probe.error` 当 `absent` | C6 |
| M7 | 删工作树探针的分支一致性检查 | C5 |
| M8 | 删 508 的 `adoptedWorktree` 写回 | C11 |
| M9 | 删 508 的 `adoptedBranch` 写回 | C2（核心 createBranch 变成 1 次） |
| M10 | 删 pending 的跨步一致性资格（Design 第 2 条第 2 项） | C12 |

变异纪律：一次只改一处 → 跑映射命令记录 RED → `git checkout -- <file>`（或字节备份还原）→ 重跑确认 GREEN → 才做下一个。任何变异跑不出红：先补一条针对该守卫的负控（只加断言），补不出判别用例的守卫按最小化原则删除并记入 `Decision Log`。

**文档步骤**：

1. 本计划已写在 `docs/exec-plan/completed/2026-11-27-crash-left-pending-git-recovery.md`；实现后回填 `Progress`、`Surprises & Discoveries`、`Outcomes & Retrospective`。
2. `docs/README.md` 的 `### Active` 表加一行（本计划路径 + 一句话用途）。
3. 交付面（规划所有者/人类执行，不在本计划内）：PR body 写清闭环、ExecPlan + Batch、`Closes #682` / `Refs #191` / `Refs #683`、V0–V8 实测、残余风险与回滚；push 后回读 head/base/checks/issue 关联/threads；不自行合并。

**验证**：V6、V7、V8；还原全部变异后重跑 V1–V5。
**回滚**：文档单独 commit，可整体 revert；变异只存在于工作区，不提交。

## Validation and Acceptance

以下命令是唯一来源，均在工作树 `.worktrees/crash-left-pending-recovery/` 根目录运行（批次只引用编号）：

- **V0** `pnpm install --frozen-lockfile` → 期望 exit 0（工作树首次运行前的一次性准备；不改变 lockfile）。
- **V1** `pnpm run typecheck` → 期望 exit 0、无输出。
- **V2** `pnpm test:file tests/integration/start-work-pending-recovery.test.js` → 期望 `fail 0`；实现后回读实测 `tests / pass / fail` 条数并记入 `Progress`（C1–C12 各 `kind` 两条 + G1–G3，预计 27 条上下，以实测为准）。
- **V3** `pnpm test:file tests/integration/start-work-external-intent.test.js tests/integration/start-work-request-binding.test.js tests/integration/start-work-step-recording.test.js tests/integration/start-work-owner-fencing.test.js` → 期望 `fail 0`；基线 `142 / 142 / 0`（历史时点），改写后条数以回读为准，`step-recording` 的 #673 用例必须逐条出现在 pass 列表。
- **V4** `pnpm test:file tests/integration/local-git-core-provisioning.test.js tests/integration/start-work-execution-uniqueness.test.js tests/integration/start-work-retry-identity.test.js` → 期望 `fail 0`；基线 `20/20` 与 `54/54`（历史时点），条数以回读为准。
- **V5** `pnpm run boundaries` → 期望 `tests 10` / `pass 10` / `fail 0`。
- **V9** `pnpm test:file --test-name-pattern='absent 工作树' tests/integration/start-work-pending-recovery.test.js` → Batch F1 红态三场景因丢失 pending intent 失败；修复后均通过且实际对象/句柄仍为原目标。
- **V10** `pnpm test:file --test-name-pattern='（F2）' tests/integration/start-work-pending-recovery.test.js` → 新证明/原意图失败路径均通过，unknown 不依赖票据；撤销后两条契约行逐字不变、零外部写。
- **V11** `pnpm test:file --test-name-pattern='真实 Git 引用锁' tests/integration/start-work-pending-recovery.test.js` → Git 子进程真实持锁时重试诚实 unknown、完整原 input 保留；释放后原分支被采纳并只供应一份工作树。
- **V12** `pnpm test:file --test-name-pattern='正式 Host' tests/integration/start-work-pending-recovery.test.js` → 两项联合用例通过；实际 Host issuer 约束代际、原 intent 和运行调用数，硬退出后仍活 Git 的真实副作用可采纳。
- **V13** `pnpm test:file tests/integration/start-work-sqlite-registration.test.js` → 最终事务故障已返回后的恢复夹具显式注入退休模型；保留旧 Core 租约内的完整性/零新增写断言，以及过期后分支/工作树/run 增量 `[1,1,1]`。
- **V6** `node scripts/rule-checks.mjs size main` → 期望首行打印 base/head 后给出代码与文档行数；判据：代码 ≤800（用户预算）/ ≤1000（仓库硬上限），文档 ≤1300 / ≤1500；实测值回读记入 `Progress`。
- **V7** `node scripts/rule-checks.mjs disclosure main` → 期望输出含「机械扫描通过」。
- **V8** `git diff --check main...HEAD` → 期望无输出、exit 0。

**验收判据（全部满足才算完成）**：

1. **判别性**：Batch 1 的 C1–C7、C10–C12、G1–G3 在旧实现上红、Batch 2 后全绿；C8/C9 在两个阶段都绿（负控定义）。M1–M10 各自只让表中用例红，逐条记录 RED/GREEN 输出。
2. **产品面**：崩溃残留 pending 在重启且租约过期后，同 key 重放收敛到 `ready`，分支/工作树/run 各一份；provider 不可读时保持 `unknown` 且零外部写；工作树分支不符时 `conflict` 且零写入；租约内/进程内在途时不探测、`pending` 且库快照不变。
3. **守卫面**：V3 全绿——`unknown` 行四态行为、写门拒绝保留 unknown、采样行推进不采纳、旧代际与在途不探测逐条保持；新 key 仍被保守阻挡（改写的负控与 `owner-fencing` 的 `winner` 用例）。
4. **边界面**：`git diff --stat` 只含 `Global Constraints` 列出的文件；无 schema/契约/API/UI 变化；V5/V6/V7/V8 达标。
5. **诚实的证据边界**：证据面 = Fake + 真实 local-git 临时仓库 + 真实 SQLite 关库重开 + barrier；真实平台 Host/Provider 端到端、双进程并发、跨 key 不在此声明（残余见 `Outcomes & Retrospective`）；#191 保持 OPEN，`Closes #682`，`Refs #683`。

**issue #682 验收对照**：

| #682 验收 | 本计划的落点 | 判别证据 |
|---|---|---|
| AC1 记录 owner/代际与活性证据；保留 active-owner fence；不把时间阈值/进程内标志变成权威；不加第二列 | **技术通过**：#706 单根 OS owner/真实 raw 退休与 write epoch 票据；本层捕获/复核票据并保留持久 generation、activeOwners 额外 veto，无新业务列 | V10 缺票/异常/撤销与两条真实 safeResume；V12 正式 Host；独立 47/47 |
| AC2 硬崩溃 fixture 停在写前/写后/回执前边界，重建 Core/SQLite 后对同一目标对账再动作；唯一既有目标可采纳，含糊/不可读保持 unknown 且不起第二个 run | **技术通过**：C1–C7/G1–G3 的写前/落地未回执重建、F1 三种再次崩溃、V12 真实 Host SIGKILL 后仍活 Git；全部复用原 typed repository/branch/path | V2/V9/V11/V12；不存在才重发，锁拒绝及连续 unknown 保留原 input，无 run |
| AC3 旧 owner 与迟到回复不可取代/覆盖新代际；transaction-time 反例；保留同 key unknown 与不可变回执 | **技术通过**：探测前后及事务提交前复核同票，写后撤销 throw 回滚；公共认领门覆盖 safeResume；活 raw 第二 Host 拒绝/新 assembly raw veto；迟到写受 owned 围栏 | V10 probe/read/write 撤销，V12 实际 Host；独立 request/intent/owner 123/123 |
| AC4 恢复保留耐久对象身份、一个外部对象、诚实可见状态；不声称一次 Provider 调用 | **技术通过**：原 input 随新代际原子耐久、operation 匹配结算；原目标采纳，原意图重发确定拒绝不否定孤儿 Git；直接计运行调用而非只数唯一行 | V9/V11/V12；独立 registration 126/126 保留 delta `[1,1,1]`；conflict 复用允许不止一次 Provider 调用 |
| AC5 #191 关闭条件与残余跨 key/Planning/真实 Host 证据显式记录；若需不同 authority 先取决定 | **技术通过**：D19 记录人类原话“采用你优化后的方案 1”；#706 前置与 #701 消费独立交付；本节与 Outcomes 明确保留原广义关闭边界 | 具体裁定文档、ADR-0017、两份独立评审；#191/#683/#71 与 installed/R1 不由本切片关闭 |

## Progress

- [x] (2026-12-01 SGT) `764129c9` 技术验收：独立消费复评 P0–P3 无新增发现，47 恢复 + 123 相关守卫 + 126 registration = 296/296；父同 head 完整 `pnpm verify` exit 0（contract 1677/1677，integration 2545 total / 2501 pass / 44 平台条件 skip / 0 fail，e2e 226/226）。证据见 `docs/review/pr-701-f2-independent-review.md`；运行态完整日志 `.worktrees/mmp-review-690-701-state/pr-701-verify-764129c9.log`。原 registration 两红已按真实已退 owner 迁移，原完整性/唯一性断言保留。
- [x] (2026-12-01 SGT) 归档工程计划并更新索引/机械链接；代码保持 985 行，不改产品或测试。前置 #706 已获 Bot review `6130932992` 与 CI run `46640927801` 通过，随后父按 expected-head 原生 rebase 合并到真实 main `91909be9a37dc147e94f0a18afac51c28b6f7450`，完整 tree 与 `8d75bf73` 相同；#682 仍 OPEN。本检出尚待父重放到该真实 main；前置计划归档路径 `docs/exec-plan/completed/2026-12-01-host-data-root-owner.md` 随已合并 PR #706 在该次重放引入。
- [x] (2026-12-01 SGT) 归档文档检查：plan-facts-consistency 3/3、六份修改文档的本地 Markdown 链接存在、本文 13 个强制章节齐全、旧 active 路径已移除、diff-check 通过；对 HEAD 的 `packages/tests/apps` diff 为零。未为文档批重跑产品测试或改写变异证据。
- [ ] 最终发布门：父在整理为单一可回滚 fix commit、重放归档下层及最终 push 后，重新回读 head/base/checks/issue/threads，回复/resolve F2 并取得当前版本批准；最终合并尚未执行。归档只表示技术完成，不代表已发布、Planning Status 或 R1 接受。

- [x] (2026-12-01 SGT) 父在 `73830576` 全量验证发现 registration 两个既有恢复夹具遗漏；重新运行该 named case 两项均以 pending/provisioning/run0 而非 saved/ready/run1 失败。根因是 seed 故障调用早已 await 返回，但恢复未显式提供退休模型，不是活 raw 或产品绕过。本批仅 expired 阶段重组带证明的 Core，保留租约内旧 Core、Query 完整性、外部对象/run 唯一性全部原断言；named 2/2、V13 文件 126/126 通过，日志 `.superpowers/review-701-registration-migration.log`。技术增删仅 +4/−2，完整 upper 985 行，保持硬帽内。

- [x] (2026-12-01 SGT) F2 消费 RED：V10 初始 11 项中 10 项以 saved≠pending 失败、unknown 正控通过，证明两条 `safeResume` 缺口确实可达；提交前撤销覆盖真实 SQLite rollback。V11 最初以 failed≠unknown 失败；第一次修复后连续 unknown 再试仍 failed 的第二个 RED 促使收敛到全部原意图重发保留 unknown。认领后权限撤销同样先红后绿。
- [x] (2026-12-01 SGT) Core 候选冻结（检出 `a1c842fd` 加本批未提交修改）：V2/V3/V4 八文件 261/261、typecheck exit 0、boundaries 10/10、workflow/diff-check 通过。F2-M1–M6 最终整表均 KILLED，脚本逐字还原且重跑绿基线，分别归因于缺票、probe 后撤销、safeResume 公共门、提交前 rollback、真实 Git 拒绝与权限撤销的原意图保留。当前相对本地合同基线 `ce7bcab2` 实算技术 894 行，文档约 650 行；命令为 `git diff --numstat ce7bcab2`（本行是该时点工作树证据，V6 的 HEAD 统计不能替代）。
- [x] (2026-12-01 SGT) 父 checkpoint 后本检出接合前置完整 Host `28c6ef3f`，上层为 `d345a0d2` 加联合测试。V12 两项通过：活 raw 拒绝第二 Host/延迟切换；新 assembly 全根 raw 未退休时 pending 不变；根静止后原 worktree 只恢复一次。真实 Host SIGKILL 后 Git pid 仍活，新 Host 重发受锁拒绝为 unknown/原输入/无 run，释放后采纳原分支并只分配一个生产人工备用 run。初轮 fixture 未提供人工签发密钥导致缺 run ref，修正 synthetic issuer 后通过；该次不当作产品红测。V2/V3/V4 八文件最终 263/263；typecheck/boundaries/workflow/diff-check 通过；F2-M1–M6 与 F2-H1/H2 全部 KILLED。相对 `28c6ef3f` 完整技术增删 979、文档 666，低于硬帽但余量 21，不再扩写非必要代码。
- [x] (2026-12-01 SGT) 最终联合候选冻结并回传父：本批仅测试与三份记录，最终相对已接合下层技术 979 / 文档 676；后续父 checkpoint/rebase/完整 CI/独立复评仍是交付门。未 commit/push/外部回复；不把下层已知 tests-only 迁移问题或单元模型混同本批结果，不自动关闭 #682。

- [x] (2026-12-01 Asia/Singapore) 首审 review `6128800661` 一次提交两项 P1；父会话指定本会话为 #701 修复 owner，仅先修 F1，禁止先实现待裁定 F2；评审事实与反例见 `docs/review/pr-701-mmp-review.md`。
- [x] (2026-12-01 Asia/Singapore) Batch F1 RED：新增真实 Git/SQLite 三场景（认领提交、分支回填提交、认领后原 A 迟到落地）在锁定初审 head 加测试时均以“未决 intent 丢失，undefined !== pending”失败，产品代码尚未修改。
- [x] (2026-12-01 Asia/Singapore) Batch F1 GREEN（初审 head 加未提交修复）：V9 3/3；V2/V3/V4 八文件合跑 248/248；V1 exit 0；V5 10/10；F1-M1–M4 整表四项 KILLED，归因分别为认领耐久、后继步骤结算、同代续写与精确输入透传，脚本逐字还原后绿基线通过。
- [x] (2026-12-01 Asia/Singapore) Batch F1 全量 `pnpm verify` exit 0（contract 1677/1677；integration 2497 total / 2463 pass / 34 平台条件 skip / 0 fail；e2e 226/226），日志 `.superpowers/review-701-f1-verify.log`；workflow-check/diff-check 通过。工作树对 base 的实际代码增删合计 705 行，仍低于用户 800；V6 默认只看 HEAD，不能用旧 592 代表未提交修复。
- [x] (2026-12-01 Asia/Singapore) 历史 F1 冻结时暂停记录：当时待独立复评与 F2 裁定；现已由本节最终技术验收取代，原停止写入/不发布边界当时有效。

- [x] (2026-11-27 15:38–15:52 Asia/Singapore) 事实核对与基线取证：读 `start-work.ts`、`git-provisioning.ts`、`write-machine.ts`、`capabilities/storage.ts`、`001_init.sql`、ADR-0016、`2026-11-21-restart-reconciliation.md` D6/D20/D21/D23 与相关测试；在 `f5b731a4` 主检出实测 V3 `142/142`、`local-git-core-provisioning 20/20`、`execution-uniqueness + retry-identity 54/54`；一次性只读探针确认崩溃残留 pending 行同 key 重放仍 `pending`、探针 0、代际不变（S1）。
- [x] (2026-11-27 Asia/Singapore) 独立验证（只读，未改文件）：Q1「退休代际 pending intent 不可达」证明成立（代际推进事务总在同事务清空 intent 行）；Q2「无 veto 时 31s 后同 key 会探测并改代际」与「加 veto 后 pending、零探针、零写」均确认；Q3 被采纳分支最终阶段为 `confirmed`（末步是工作树）；Q4 事务内只采样两条契约行、`AdmissionInvalid` 整笔回滚不构成误杀；Q5 `unsettled` 写门路径对 pending 恢复同样成立（零写入保留可恢复 unknown）。据此补充 S7/D13 与零写入判据。
- [x] (2026-11-27 Asia/Singapore，检出 `fix/crash-left-pending-recovery` 工作树) Batch 1 · 判别性用例先行，提交 `66d045c`：新增 `tests/integration/start-work-pending-recovery.test.js`（C1–C12 + G1–G3）、改写两条既有契约断言，产品代码零改动。
  - RED 实测（基线 `f5b731a4` 的两个生产文件 + 本测试 @ `66d045c`）：新文件 `29 tests / 8 pass / 21 fail`——C1–C7、C10、C11、G1–G3 全部按行为断言红（`pending ≠ saved / conflict / unknown`，或「对账探针一次都没跑」）；C8/C9/C12 与终态负控本来就绿（负控定义）。
  - V3 `142 / 140 / 2`：只有改写后的 `committed pending intent recovers on the same key after the lease expires`（Fake/SQLite 各一）按新契约红；`start-work-request-binding` 的 in-flight 用例数值期望不变，语义改由进程内 owner 否决承担。
  - V1 exit 0；V4 `74 / 74`。
- [x] (2026-11-27 Asia/Singapore) Batch 2 · 生产修复，提交 `726c432`：`recoverableGitIntent` 谓词扩展、pending 专属资格（Provisioning + 租约 + 跨步一致 + 进程内 owner 否决）、认领事务内 attempt 行与 execution_context 记录双重逐字复核、过期 Provisioning 续跑同事务写回 adopted worktree 句柄。
  - GREEN：V1 exit 0；V2 `29 / 29`；V3 `142 / 142`（#673 的 `unknown` 路径逐字保持）；V4 `74 / 74`；V5 `10 / 10`。
- [x] (2026-11-27 Asia/Singapore) Batch 3 · 变异与终态负控，提交 `4394b2c`：`node scripts/review-mutate.mjs .superpowers/impl-682/mutations.json` 退出 0，M1–M10 + 补充 M4b 全部 KILLED，基线与还原后基线绿、逐字节还原（日志 `.superpowers/impl-682/mutations.log`）。
  - 归因：M1 → C1–C7/C10/C11/G1–G3；M2 → C10；M3 → C9；M4 → C8+C13；M4b → C13；M5 → C3；M6 → C6；M7 → C5；M8 → C11；M9 → C2；M10 → C12。
  - M4b 在补 C13 前跑不出红（见 S9），按变异纪律补负控而不是删除 D8 守卫。
- [x] (2026-11-27 Asia/Singapore) Batch 3 · 文档与门禁收尾：`docs/README.md` Active 描述更新；V6/V7/V8 与 `pnpm verify`、`boundaries`、`workflow-check` 回读见 `Outcomes & Retrospective`。

## Surprises & Discoveries

- **S11（2026-12-01，F1）**：原 C3 与 C11 各自绿不覆盖“absent × 认领后再次崩溃”。认领清槽位会丢精确路径；只补保留还不够，分支回填会误把后继 worktree intent 结成 saved。新增三项真实 Git/SQLite 回归与 F1-M1/M2 分别证明两处因果；F2 仍由正式双 Host 反例独立证明，不以 F1 的绿测冲销。

- **S1 缺口实测（2026-11-27，f5b731a4，主检出）**：用 `crashAfterIntentCommit` 手法造出崩溃残留 pending 行（`createBranch` 与 `createWorktree` 各一次），越过 `LEASE_EXPIRED_MS` 后同 key 重放：`writeState='pending'`、`status='provisioning'`、探针读 0 次、`provisioningGeneration` 仍 1、外部对象计数不变、行与记录逐字不变。结论：本 issue 的缺口是「谓词不认 pending」，不是「没有对账实现」。
- **S2 对三份设计一处共同说法的订正**：三份设计都写「request-binding 的在途用例只保护 within-lease」。实测与代码表明，今天 0ms 与 60s 两档都由 `unresolved(attempt)` 的重放分支保护（`replayRequest` 174），与租约无关；本改动后 60s 档的保护改由 `activeOwners` 否决承担。因此该用例的**数值期望不变**，真正变化的是它所编码的契约（D1/D11）。
- **S3 DDL 注释有两处过时，不止 338**：`001_init.sql` 的 329（「同键精确回放只观察，不接管租约」）与 338（「未知步骤跨 key/lease 保守阻挡，非自动恢复日志」）在 #673 之后都已部分失真；本计划只按 D3 在计划与代码注释里 supersede，**不改 SQL**（单资产基线字节冻结）。
- **S4 `unknown` 与 `pending` 的上下文状态不同构**：`unknown` 恒伴随 `failed` 上下文（settle 原子写），`pending` 恒伴随 `provisioning` 上下文；`failed + pending intent` 只可能由手工写库构造（跨 key 的 467 行 markFailed 只作用于 intent 已 saved 的行）。因此 pending 恢复要求 `record.status === 'Provisioning'`，unknown 路径的 `needsSupply` 语义保持不变。
- **S5 Fake 的默认 worktree 句柄是稳定的 key 形状，不是文件系统路径**：默认请求下 `preflightWorktree` 返回 `worktreeKey`（工作项 id 归一化串），所以持久 `intent.input.path` 在 Fake 里没有路径分隔符；测试断言必须与**回读的 intent.input.path** 比较，不能写死 `.worktrees/...`。真实 Git 矩阵里它是规范化绝对路径。
- **S6 被采纳分支的报告阶段是 `confirmed` 不是 `reconciled`**：`provisionGit` 用 `recorded.branchExternalId` 跳过分支步并合成 `confirmWrite` 报告，最终结果面取末步（工作树）报告；只有末步被采纳时才是 `reconciled`。验收因此不断言阶段名（D10），避免把实现细节钉成产品契约。

- **S7 只读对账不是「对整库零副作用」**：探针经 `guardedDevelopmentReads` 的读门会写 `sync_cursor` 与运行权限记账（`runtime-access.ts` 的版本/交付票），因此「零写入」的判别对象必须是 **`mutation_attempt` 行 + `execution_context` 记录 + 外部对象计数**，不是整库快照；同理，认领事务内做逐字复核时只采样这两条契约行（全库快照会把自己与读门记账一起卷进来）。独立验证（2026-11-27）另确认：记录-only 写者（Ready 读回校验）不可能与 pending Git intent 共存，因此「记录变了」只可能来自外部写者，判为失效不是误杀。
- **S8 C12 在基线本来就绿（计划把它的基线期望写反了）**：计划 Batch 1 把 C12 列为「基线必红的正控」，但它断言的是「跨步错位记录不合资格、不探测、不采纳」。旧实现对**任何** pending 行都不探测，因此 C12 的每条断言在基线都成立。它的判别力只来自 M10（实现后删除跨步一致性守卫时必红）。未放宽断言：按负控口径记录，M10 实测只让 C12 变红。
- **S9 租约资格实际由既有 `needsSupply` 承担，新增守卫只排除终态**：计划 M4 写的是「pending 资格去掉 `leaseExpired` / `record.status === Provisioning`」，但 `Provisioning + 租约过期` 已由共享的 `needsSupply` 判定；本条新增守卫的净作用是「不让终态/Ready 的 pending 意图进入对账」（D8）。因此 M4 按「同时去掉 `needsSupply` 与终态守卫」施加（KILLED：C8 + C13），另补 M4b「只去掉终态守卫」；M4b 在补 C13 前 SURVIVED，补一条手工构造 `failed + pending intent` 的负控后 KILLED。守卫保留。
- **S10 两处测试夹具口径（不改产品行为）**：离线 Execution 替身自带 2 条种子 run，运行计数必须以「新增量」为准；`providerFor` 注入 `allowedRoot=fixture.root` 时真实工作树的默认根是**允许根本身**（`<root>/<workItemId>`），不是 `<repo>.worktrees`（后者只在不注入 allowedRoot、走 `deriveDefaultRoot` 时成立）。Batch 1 首次跑绿时据此校正了新文件的计数与 G1 的期望路径。

## Decision Log

- **D19（2026-12-01，人类具体裁定）**：本会话直接原话“采用你优化后的方案 1”。单 canonical 根单可写 Host 的 OS 租约覆盖真实 raw 退休，保留同 Host 多项目/多客户端；前置 #706 独立交付，本 PR 随后消费。Rationale：落实 #682 AC5，取代 D1/D4 自行将同 key 双活残余转给 #683 的边界，不能据 Core 单元绿测宣告 F2 全闭环。
- **D20（2026-12-01，父实施门与预算重估）**：父已单独提交可选 Core 合同并在本检出重放，明确放行本 PR Core 消费/测试/计划/评审/具体裁定文档；前置保持只读。父按当前规则将本批重估 850–900、整体硬帽 1000，未声称人类批准过数值，也不修改规划字段。Rationale：保留必要故障证据并控制两 PR 独立职责。

- **D19（2026-12-01 SGT / 本会话人类）**：原话“采用你优化后的方案 1”。同canonical数据根仅一可写Host，排他租约覆盖真实raw写生命周期；同Host多项目/多客户端保持。Host租约/生命周期proof作为独立前置交付，本PR消费，默认无有效proof保留pending；批准不替代实现、测试、平台或独立评审门。本轮具体合同已裁定，不再为同一方向重复询问。

- **D16（2026-12-01，父会话转交的人类 owner 指定）**：父会话原任务授权：“现在明确授权你作为本会话#701修复owner，仅先修F1”；本执行者仅改 F1 产品与判别回归、原计划和评审证据，不 commit/push/外部回复，F2 继续等待具体裁定。Rationale：按 MVP 评审职责串行修复，产品单元只有一个写 owner。
- **D17（2026-12-01，F1 根因设计）**：保留并重绑原 typed intent，而不在 ExecutionContextRecord 新增 attempted path 或把 absent path 写成 `worktreeExternalId`。Rationale：原 input 是唯一恢复事实；同 operation 的回填才能结清该步，前驱分支回填不证明工作树发生。
- **D18（2026-12-01，F1 代际不变量）**：原 typed intent 仅在采样行/记录逐字相等、只读对账为 absent 且写门获准的认领事务中重绑；context 与 intent 一起转入新 generation，不产生旧代际 intent。`beforeExternal` 的例外仅为这一同代同输入 pending 意图的幂等续写，未知、跨代、跨 binding/context/operation/input 仍拒绝。Rationale：修复 D7 原清槽位假设，不新增 `owned(generation)` 外的写者。

- **D1（2026-11-27，评审收敛；D1 处置）保留进程内 `activeOwners` 否决；「租约过期可被取代」只适用于进程外/活性不可知的 owner。** Rationale：in-process owner 是「外部调用可能仍在飞」的唯一进程内证据；一旦越过租约就取代它，会让同一步在同一进程内被并发重发两次，而收益为零——真正的 #682 场景（进程崩溃）里新 CoreContext 的 activeOwners 为空，恢复不受影响。否决只**拒绝发起恢复**，不构成时间/进程内标志成为权威（符合 #682 AC1）。跨进程双活 owner 的取代仍然是 D1 批准的行为（见 D4），安全依据是「先只读探测再动作」+ provider 的 conflict 复用契约，不是租约本身。若 Lead 要求「进程内也按租约取代」，需要人类确认，因为它会改变 `start-work-request-binding` 的 in-flight 契约与并发的对外写次数。 **Superseded by 2026-12-01 首审 F2 与具体权威裁定门**：该历史表述不能豁免 #682 AC1/AC3；#683 只负责后继/跨 key，当时仍有 P1；该门现由本计划最终工程技术结果取代（2026-12-01）。
- **D2（2026-11-27；D2 处置）不新增耐久活性谓词。** Rationale：活性证据 = 既有 `provisioningGeneration`/binding/指纹围栏 + 当次只读探测结论；加 heartbeat/last-seen/租约续期列会成为第二状态轴（AC1 禁止）且结论会过期。记录：本题的「活性」是**决策是否需要动作**的证据，不是产品状态。 **Superseded by 2026-12-01 首审 F2 与具体权威裁定门**：该历史表述不能豁免 #682 AC1/AC3；#683 只负责后继/跨 key，当时仍有 P1；该门现由本计划最终工程技术结果取代（2026-12-01）。
- **D3（2026-11-27；D3 处置）`001_init.sql` 保持字节冻结；329/338 的表述在计划与代码注释里 supersede，不改 SQL。** Rationale：单资产基线（#596/#658/#659）要求安装件字节一致；DDL 注释不是运行时契约，但**是**发布面事实，故用 `Superseded by` 记录。不在 SQL 里写「pending 也可恢复」，以免把过期句子留成假事实。
- **D4（2026-11-27；D4 处置）跨进程双 Host 同 profile DB 仍是文档化残余，不在本 PR。** Rationale：第二个进程无法观察第一个进程的 activeOwners；它可能在租约过期后取代一个仍活着的 owner。后果被本设计限住（探测先于动作；旧 owner 的本地写被代际围栏拒绝；同一目标的重发由 provider conflict 复用吸收），但「谁是活性权威」需要新的 authority 规则，超出 #682 的「不新增权威」，归 #683/后续。记录在 `Outcomes & Retrospective`。 **Superseded by 2026-12-01 首审 F2 与具体权威裁定门**：该历史表述不能豁免 #682 AC1/AC3；#683 只负责后继/跨 key，当时仍有 P1；该门现由本计划最终工程技术结果取代（2026-12-01）。
- **D5（2026-11-27；D5 处置）#191 保持 OPEN，`Closes #682`，`Refs #683`。** Rationale：#191 关闭条件没有子集限定；本 PR 只补「同 key / 崩溃残留 pending / Git 两创建步」子集，沿用 #673 的 D20/D23 交付口径。PR body 必须写已验证子集与残余清单，不宣告 #191 关闭。 **Superseded by 本轮 F2 门（2026-12-01）**：当时保持关联而不关闭；现 AC1–AC5 技术通过，最终关闭意图由父在发布时明确回读。
- **D6（2026-11-27）租约只决定「何时允许探测/接管」，探测结论才是动作依据；不引入心跳或时间证据。** Rationale：#682 验收 1/2 明确「elapsed lease time alone is not proof」；本设计的动作全部由完整读取（`nextCursor === undefined` / 确定 `not_found`）或明确的 `conflict`/`inconclusive` 决定。**Superseded by D19/F2 消费方案与最终工程技术结果（2026-12-01）**：age 仅令请求成为候选，不授权探测或接管；pending 还必须有有效 Host 退休票据并在探测后及认领提交前复核，探测结论仍不能代替该票据。
- **D7（2026-11-27）驳回「退休代际 pending intent 自动推进」。** 证明：`provisioningGeneration` 只在 `claimContext` 的 `nextGeneration` 处推进（`start-work.ts` 461、487、501、508）与 route 失败路径的 `saveContext(..., generation)`（472）；前四处与 `createWriteLedger.record`（479，写入不含 `externalIntent` 的新行）在**同一事务**内；472 处若 `attempt !== undefined`，同事务的 `writeReceipt` 会把根改成 `failed` 并把 intent.state 从 pending 推进成 failed，若 `attempt === undefined` 则根本没有遗留行。因此「根 pending、intent.state pending、且 intent.ownerGeneration < record.provisioningGeneration」不能被任何产品路径产生；`beforeExternal` 的 `unresolved` 拒绝是自洽性断言（触发即内部错误），不是可恢复状态。放宽它会在 `owned(generation)` 之外增加第二个 intent 写者，违反 I2/I4。**Superseded by D18（2026-12-01）**：absent 的 intent 不再清空，而与 context 同事务重绑到新 generation；仍不允许跨代自动推进。
- **D8（2026-11-27）pending 恢复要求 `record.status === 'Provisioning'`，不碰终态与 Ready。** Rationale：`unknown` 行恒配 `failed` 上下文；`Ready + pending intent` 是 settle 与 recordRun 之间的既有缺口（#193 域），用 pending 恢复去驱动它会越过执行域边界并可能重复起 run。
- **D9（2026-11-27）过期 Provisioning 续跑分支（508）要写 adopted worktree 句柄，并订正旧注释。** Rationale：这是 #673 D21「被采纳身份必须与认领同事务耐久」的 pending 对应面。反例：采纳的 worktree A 在认领提交后、工作树步回填前崩溃，句柄只在内存里；重启后 `durablePath` 回落成请求/默认目标，默认目标漂移时会产生第二份工作树（C11/M8）。句柄来源仍是只读对账的 ack 等价证据，`has_worktree` 边仍只由成功结算写（I10）。
- **D10（2026-11-27）不为「必须报 reconciled」新造合成报告；验收断言 `writeState`/`confirmed`/`status`。** Rationale：report 来自末步；被采纳 branch + 新建 worktree 时阶段是 `confirmed`（S6）。把阶段名钉死会迫使代码伪造证据链，违反「权威 Saved 必须有证据」的类型流。
- **D11（2026-11-27）测试改写范围：`start-work-external-intent.test.js` 改契约（同 key 现在必须恢复），`start-work-request-binding.test.js` 改语义并补 veto 计数断言；不在 request-binding 里重复 SQLite 重开恢复矩阵。** Rationale：行为矩阵只应在最小地点出现一次（`docs/development/workflow.md` §2）；新文件持有完整矩阵，两个既有文件各自只改「编码了旧契约」的那一处。
- **D12（2026-11-27）预算与越界处理。** 目标技术改动约 463 行（用户预算 800）；若实测超过 800，先取得人类确认再继续，不静默越过；若需压缩，优先压缩新文件的重复矩阵（保留 C1/C3/C5/C6/C8/C11 与 G1/G2），不得删判别断言或把断言改成空断言。
- **D13（2026-11-27，独立验证补充）零写入与采样范围固定在两条契约行。** Rationale：只读对账经过读门会写 `sync_cursor`/运行权限记账，整库快照既不适合作为「零写入」判据，也会让认领事务内的时序复核被无关记账干扰；只采样 `mutation_attempt` 行与 `execution_context` 记录，正是「决策是否需要动作」所需的全部事实。

- **D14（2026-11-27，实施期）补 C13 终态负控，不删除 D8 守卫。** Rationale：`failed + pending intent` 只可能由手工写库构造（产品终态结算会把 intent 一并推进），但它正是 D8「pending 恢复只受理 Provisioning」的判别面；M4b 在补负控前跑不出红。按变异纪律「先补一条针对该守卫的负控（只加断言）」补 C13（提交 `4394b2c`），守卫保留。
- **D15（2026-11-27，实施期）M4 拆分为 M4（`needsSupply` + 终态守卫合并去掉）与 M4b（只去掉终态守卫）。** Rationale：租约判别由既有 `needsSupply` 承担（S9），计划里「pending 资格去掉 leaseExpired」的措辞与实现位置不同；合并变异回答「整条资格是否承重」（C8 + C13 红），M4b 回答「新增的终态守卫是否承重」（C13 红）。两个变异都 KILLED，M1–M10 表按实测归因记录。

**历史待裁定列表（Superseded by D19/D20 与 2026-12-01 技术验收；保留追溯）**：

1. D1 的「进程内 owner 是否也允许越过租约被取代」：本计划建议**不允许**（保留否决）。若 Lead 选择允许，需人类确认，并同时改写 `start-work-request-binding` 的 in-flight 契约与并发外部写次数证据。
2. 若 V6 实测技术改动 > 800 行用户预算：是否继续（需人类确认）或按 D12 压缩。
3. 关闭口径（D5）与 #683 归属由规划所有者/Lead 在 PR body 确认；这是机械交付面，不阻塞实现。

## Idempotence and Recovery

- **可重复执行**：只读对账、探针、V0–V8 全部幂等；同 key 重放在每次失败后都可再次执行，结论只由当次读取决定，不落盘。
- **单批失败**：Batch 1 失败只涉及测试，`git revert` 即可；Batch 2 失败回滚到「pending 永久重放」，pending 行仍在、仍被保守阻挡，无数据迁移、无需修库。Batch 3 文档可整体 revert。
- **实现期间的状态清洁**：变异只改工作区且逐个还原（`git checkout -- <file>` 或字节备份 + sha1 校验）；提交前 `git status --short` 必须只剩允许集合的改动，V8 无输出。
- **回到已知良好状态**：`git checkout -- packages/core/src/start-work.ts packages/core/src/git-provisioning.ts` + 删除新测试文件即可回到基线绿（V3 142/142、V4 20/54 的历史时点证据）；不涉及数据库文件、外部平台或凭据。
- **不做的事**：不删除/不做数据修复、不 prune 工作树、不动真实用户 profile、不创建 commit/PR（交付面由 Lead/人类执行）。

## Interfaces and Dependencies

- **代码内契约**：只改 `packages/core` 内两个文件的私有函数与类型（`recoverableGitIntent`、`Resuming`、`claimContext` 内部判定）；`packages/capabilities` 的 `Storage`/`MutationAttemptRecord`/`ExecutionContextRecord` 与 `GitReconcileOutcome` 形状不变。
- **Provider 能力**：分支探针需要 `DevelopmentRepositoryRead`（`listBranches`）；工作树探针需要 `DevelopmentWorktreeRead`（`getWorktree`），两者都经 `guardedDevelopmentReads` 的读门与能力记账；缺能力 → `inconclusive`。写门仍走 `runtimeAccess.operation(..., 'write')`。
- **Storage**：只用既有 `transaction` / `findMutationAttempt` / `putMutationAttempt` / `getExecutionContext` / `putExecutionContext` / `getExecutionRun`；SQLite 事务体是 `BEGIN IMMEDIATE`（#673 记录），认领内比较与写入串行。
- **运行时**：Node 版本按 `.nvmrc`、pnpm 按 `package.json`；租约 `30_000ms` 与测试的 `LEASE_EXPIRED_MS = 31_000`（`tests/integration/local-git-fixture.js`）耦合，改租约必须同改夹具（夹具注释已写明）。
- **外部系统**：无新增凭据、网络、平台 API；真实 Git 用例只在本机临时仓库与临时 SQLite 上跑，需 `git` 可执行。
- **发布/流程**：issue #682 是 `kind:fix area:core area:tests`；AC1–AC5 已获工程技术证据，最终发布由父按当前 head 设置关联/关闭意图并回读，不在本归档批写外部系统。#191/#683/#71 保持独立；分支保护只需 `PR Fast Gate`，不改 workflow。

## Outcomes & Retrospective

### 2026-12-01 最终工程技术结果

初审两项 P1 一次 review 提交，F1 的精确 typed input 耐久/按 operation 结算及 F2 的可信退休票据消费、公共认领门、撤销回滚和孤儿 Git 收敛均已修复并独立复评通过，`764129c9` 全量验证零失败。下层 #706 单根 owner 的独立审查与此前真实 CI 通过；本计划按技术完成归档。后续归档/整合只改变文档与历史，仍须由父确认最终 source/test blob 和当前 checks，不能拿本段或旧 head 取代发布门。

F1 三场景真实二次崩溃 RED→GREEN；F2 正式 Host 两条验证实际 raw veto、原目标/一份 run 与 Host SIGKILL 后仍活 Git。F2-M1–M6/H1/H2 八项变异均由对应因果测试 KILLED，来源是实际 `review-mutate.mjs` 工具输出 transcript，没有单独磁盘自动变异日志；普通 suite 日志不是变异日志。registration 后继夹具两项 RED→GREEN，整文件 126/126；没有放宽原 delta `[1,1,1]` 或完整性断言。技术代码 985，硬帽 1000，无新增 schema/数据修复/来源列。

**边界**：本次只完成 #682 同 key pending Git 创建恢复。#191 原始广义“restart always re-runs reconciliation first”仍未由本切片穷尽；#683 后继/跨 key、#71 一般 Planning 写恢复各有独立范围。#694/#636 安装态多项目接受、#138 工作树移除、#647 Windows Desktop 人验及 R1 不由本次本地/CI/技术评审代签。未启动真实模型、未操作用户数据、未改 Planning Status/阻塞关系。已知 conflict、缺持久路径的诚实拒绝与 Provider 合同边界保留，不新增未归属技术债。

### 历史阶段结果（以下时点结论不代表最终状态）

**实施结果（2026-11-27，检出 `fix/crash-left-pending-recovery`；head 以 `git rev-parse HEAD` 回读）**

- 提交：`66d045c`（Batch 1 判别性测试与两条既有契约改写）、`726c432`（Batch 2 生产修复）、`4394b2c`（终态负控 C13）、本文档提交。
- 体量实测（V6，base `f5b731a4`）：代码 592 / 1000 行（用户预算 800，未越过）、文档 381 / 1500 行（用户 1300）；技术改动比计划估值（≈463）高约 28%，主要来自新文件 G1–G3 真实 Git 矩阵与 12 条 Fake/SQLite 双跑用例（新文件 459 行），未删判别断言、未放宽既有断言。
- 门禁（最终 head 重跑，数字以回读为准）：V0 exit 0；V1 exit 0；V2 `29 / 29`；V3 `142 / 142`；V4 `74 / 74`；V5 `10 / 10`；V6 见上；V7「机械扫描通过」；V8 无输出、exit 0；`pnpm verify` exit 0（contract 1677/1677、integration 2494 tests / 2460 pass / 34 skipped / 0 fail、e2e 226/226）；`node scripts/workflow-check.mjs` exit 0（7 个文件无发现）。
- 变异（M1–M10 + M4b）：全部 KILLED，无 SURVIVED / KILLED_OTHER / NOT_APPLIED；基线与还原后基线绿、源文件逐字节还原（`scripts/review-mutate.mjs` 语义）。逐条归因见 `Progress`。
- 与设计/计划的偏差：(1) C12 在基线本来绿（S8），按变异守卫记录；(2) M4 的租约判别由既有 `needsSupply` 承担，新增守卫只排除终态，因此补 C13 与 M4b（S9/D14/D15）；(3) 测试夹具的种子 run 与真实默认根口径（S10）。设计裁决与范围未变。
- 残余风险：R1–R6 按设计阶段清单保持（跨进程双活 owner 归 #683；分支 absent 重发不重放 `fromRef`；conflict 需要外部修复；缺持久 `intent.input.path` 的 pending 工作树只能 inconclusive；provider 不遵守 conflict 复用契约不在支持面；证据面 = Fake + 真实 local-git 临时仓库 + 真实 SQLite 关库重开 + barrier，无真实平台 Host/端到端、无双进程并发、无 Windows 原生证据）。 **Superseded by 本轮 F1/F2（2026-12-01）**：F1 已耐久完整 input（含原 fromRef），正式双 Host 已复现实证 F2，不能再归给 #683。
- 关闭口径：#191 保持 OPEN，#683 保持 OPEN；历史 PR 意图为 `Closes #682`、`Refs #191`、`Refs #683`（实际关联以 `gh pr view 701 -R SingularityKChen/harness-projects --json closingIssuesReferences` 回读）。 **Superseded by 当时 F2 门（2026-12-01）**：当时 #682 尚未验收，只关联且禁止合并；**该门再由本节“最终工程技术结果”（2026-12-01）取代**：AC1–AC5 现已技术通过，最终关联/关闭、当前 head CI/批准与合并由父发布时回读，不把历史禁令当现行结论。

**已知残余（设计阶段）**：

1. **R1 跨进程双活 owner**（D4）：第二个 Host 可能在租约过期后取代一个仍活着的 owner；后果由「探测先于动作 + 代际围栏 + provider conflict 复用」限住，但活性权威问题归 #683/后续。 **Superseded by 2026-12-01 首审 F2 与具体权威裁定门**：该历史表述不能豁免 #682 AC1/AC3；#683 只负责后继/跨 key，当时仍有 P1；该门现由本计划最终工程技术结果取代（2026-12-01）。
2. **R2 分支 absent 重发不重放 `fromRef`**：按 provider 当前默认分支重新取基线；分支名不变、只影响起点；与 #673 D21 R-A 同源，不产生第二份对象。**Superseded by Batch F1（2026-12-01）**：重发完整持久 input，分支 `fromRef` 也不再重新推导。
3. **R3 `conflict` 会留下长期 pending 行**：目标被别的分支占用时，同 key 会一直得到 `conflict`，需要外部修复（移除错误工作树）后才能收敛；这是诚实拒绝，不是自动修复。
4. **R4 缺持久 `intent.input.path` 的 pending 工作树意图**：只能 `inconclusive`（未知），不会重发、不会产生第二份对象；新增耐久输入字段越界。
5. **R5 provider 不遵守「同目标 conflict 复用」端口契约**：重发会得到 `invalid_input` 而非复用；属端口违约，不在支持面内。
6. **R6 证据边界**：无真实平台 Host/Provider 端到端、无双进程并发、无 Windows 原生证据；本 PR 只声明 Fake + 真实 local-git + 真实 SQLite 重开 + barrier。**Superseded by 本节最终工程技术结果（2026-12-01）**：已加入正式 Host、真实 SIGKILL/仍活 Git 联合证据，#706 自己拥有 OS/raw 原生资格；安装态人验与 R1 仍独立。
7. **#191/#683 边界**：跨 key 与后继所有权仍 OPEN；#191 的关闭条件未全部覆盖。

**待执行时确认（已确认）**：V6 实测代码 592 / 文档 381；新文件 459 行（含 C13）；两个既有测试文件增删合计 39 行（external-intent 23、request-binding 16）。与计划估值偏差 >30% 的原因已记入本节（G1–G3 真实 Git 矩阵），未静默调整预算。

## Bottom Change Note

- 2026-12-01：依据 `764129c9` 独立 296/296、父完整 verify 与 #682 AC1–AC5 技术映射归档；补记 #706 实际前置合并，保留上层最终发布回读与批准合并待办；历史 F2 禁令/D6/证据边界的 Superseded 链指向最终技术结果，更新相对索引，代码不变。

- 2026-12-01：修正全量验证暴露的 registration 已退出故障 owner 夹具，仅恢复阶段提供显式退休模型，保留全部原完整性与唯一性断言，未改产品代码。

- 2026-12-01：接合前置完整 Host 后新增两项正式 issuer 联合用例，覆盖新 assembly 全根 raw 静止、真实 Host 硬退出而 Git 仍活及原意图/单 run；复用 Git hook 并保持下层只读，交独立复评。

- 2026-12-01：记录具体方案 1 裁定、Core 消费门与父按当前规则重估；补真实 `safeResume` 绕过、票据写后撤销 rollback、真实 Git 引用锁与连续重试原意图保留的红绿设计，正式 Host 接合仍未验收。

- 2026-12-01：首审两项 P1 后保持 Active，记录已提交 review、修复 owner 与 F2 待具体权威裁定；以真实二次崩溃 RED 证据收敛 Batch F1 typed intent 耐久设计。

- 2026-11-27（Asia/Singapore）修订 1：并入独立验证结论（Q1–Q5），补 S7（零写入判据固定在两条契约行）、D13（采样范围）与 Progress 的独立验证条目；用途是让测试断言不误把读门记账当写入。
- 2026-11-27（Asia/Singapore）创建本计划：收敛三份独立设计，裁定 D1–D12；确定谓词扩展 + pending 专属资格 + 认领事务时序复核 + adopted 句柄耐久的实现面；给出 Batch 1–3、M1–M10、V0–V8 与残余风险。无代码改动。
- 2026-11-27（Asia/Singapore）修订 2：回填 Batch 1–3 的 RED/GREEN、M1–M10 + M4b 实测与 V0–V8 证据；补 S8–S10、D14–D15 与 `Outcomes & Retrospective`；修正计划文件 EOF 空行、更新 `docs/README.md` Active 描述。设计裁决、范围与预算不变。

- 2026-12-01 SGT：F1独立复评3/3二次崩溃、81/81既有守卫与额外分支原始输入反例通过；原D1/D2/D4、关闭与残余陈述就地标被F2推翻，不把历史实现决定当人类豁免。

- 2026-12-01 SGT：人类明确采用优化后方案1，记录D19与独立Host前置→Core消费的实际执行边界；F2仍待实现验证，不提前归档或关闭。
