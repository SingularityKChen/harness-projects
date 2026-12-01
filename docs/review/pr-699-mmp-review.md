# PR #699 MMP 交付评审

## Purpose / Big Picture

判断符号链接检出路径修复能否独立验收、合并和回滚；合法 checkout 别名须可创建工作树，越界或根位置链接必须在 Git 执行前拒绝。

## Context and Orientation

2026-12-01 首审，检出 `fix/symlink-canonical-checkout`，head `ae4b4d8a4d73d781993489d5a1f9d3df0ff809d3`，base `main@f5b731a4b695cb6cf61070cfbd1746fc05f0639d`。关联 #340；事实快照来自仓库根 `.worktrees/mmp-review-690-701-state/pr-699*`。锁定快照：OPEN、非 draft、MERGEABLE；review/comment/thread 均为空；PR Fast Gate 成功，可选 Create review session 失败。末次 `gh pr view 699 -R SingularityKChen/harness-projects --json headRefOid,baseRefOid,baseRefName,mergeable,mergeStateStatus,isDraft,labels,closingIssuesReferences` 确认同一 head/base，`kind:fix` 与 `area:providers`，关闭关联只有 #340。

提交顺序是计划、测试、修复、实施文档四个提交；实施只改 `paths.ts`，技术增删 135 行、文档增删 360 行。没有公共接口、schema、凭据存储、CI 或 Provider 调用约定变化。

## Design / Spec

先建立下表再进入 diff。按 First Principles Development 的交付审计与 Qian Systems Router 的接口/信任边界分析执行，不以测试数量替代用户结果。

| 级别 | 代码 | 产品闭环 | 架构/七不变量 | 测试 | 工作项 |
|---|---|---|---|---|---|
| P0 | Git 前拒绝非法路径，不破坏 main | 不产生越界工作树或错误权威状态 | Host 权威及安全硬约束 | 零 argv 门可判定 | 禁止越权合并/状态写入 |
| P1 | canonical/拼写映射、祖先/后代、嵌套及不存在路径 | 合法别名真实建树、错误明确 | realpath 与 symlink 信任边界，七条逐项核对 | 正控/逃逸反例及平台行为 | #340 验收与闭环范围 |
| P2 | 失败传播、兼容性、可恢复性 | 诊断误导或局部不可用 | 无第二事实源、无反向依赖 | 缺失判别性或错误归因 | 计划/验收/证据不一致 |
| P3 | 可维护性、实现复杂度 | 文案与已知残余边界 | 设计必要性/过度设计 | 证据可复现与残余平台空白 | 文档生命周期、重复追踪 |

### 完整矩阵结论

| 层 | 已核查内容与结论 |
|---|---|
| 代码 | 默认 alias 与真实路径派生同一根并真实创建；R1 逐分量判写法，R2 拒绝根位置链接。祖先根、后代根、alias 的子目录、嵌套不存在根、目标存在/不存在、同前缀外部路径和原样 `..` 分量均符合预期。循环根链接存在 R699-01 的诊断残余，无越界写。 |
| 产品闭环 | `preflightWorktree` 不调用 Git；`createWorktree` 先复用同一解析路径，再读分支和创建；成功返回 canonical 路径并由真实 `worktree list` 回读。Core 的预检失败零孤立分支、canonical 目标透传与持久意图恢复 20/20。没有把工程结果写为规划事实。 |
| 架构 | 不变量 1/2/3：未触碰 Planning 所有权、多 Provider 装配或规划状态；4：未改变阶段/并行门禁；5：没有 LLM 控制或隐式关联；6：未重新识别谱系；7：路径准入仍由 Host/Provider 控制。依赖边与返回形状不变。外部 ack/Saved、secret 句柄边界无变化。 |
| 信任边界 | `..`/控制字符/Windows plain-path 在规范化前；检出内种下的链接仍有零 Git argv 拒绝。检出外显式根是宿主输入，R2 只新增根位置叶子的拒绝，没有借此扩大到通用祖先信任策略。已知 alias 下显式根且尾部不存在的旧消息残余不构成新增安全放行。 |
| 测试 | Provider 98/98、Core 20/20；六变异全部 KILLED 并归因到 T2/T3，脚本退出 0 保证最终基线复跑及字节还原。新增正控证明没有把 alias 全拒。未把本地 POSIX 当 Windows 原生证据。 |
| 工作项 | #340 四条原验收均有对应工程证据；本轮未重跑全量 `pnpm verify`，其当前 head 历史输出及 hosted Verify/Browser/Windows Native/PR Fast Gate 均成功。根链接诊断的循环反例见 R699-01；归档时点见 R699-02。没有发布/R1 接受推断。 |
| 设计恰当性 | 复用 `symlinked_root`、既有 `firstLink` 与 canonical 返回值，生产净增 22 行；没有引入新通用层、重复规范化、兼容实现或为行数扩张。文档较长但自包含，生产边界克制。 |

### 非阻塞意见

**R699-01 · P3 · 循环根链接绕过点名诊断。** 锚定新增 `packages/providers/development-local-git/src/paths.ts:174`（R2）。触发：默认根 `<repo>.worktrees` 是自循环链接，或根链接参与循环。`canonicalize(candidate)` 在 `stat` 遇 ELOOP 后返回 undefined，随后第 153 行提前返回；因此新增 `lstat(rootSpelling)` 到不了。真实 Provider 的 preflight/create 都返回 `invalid_input`、消息为“目标不可访问或找不到可规范化的祖先目录”，直接 resolver 返回 `unresolvable`，没有 #340 AC2 承诺的“允许根本身是符号链接”消息。Git 调用仍为 0，安全保持，按消息残余定为 P3。建议在保持 R1 对检出内链接消息优先级的前提下，在规范化失败出口前识别根叶子链接，并以循环根反例和普通 dangling 根正控验证。

**R699-02 · P3 · 归档顺序与仓库收尾约定相反。** 锚定新增 `docs/exec-plan/completed/2026-11-27-canonical-checkout-symlink-root.md:348`。该行要求“PR 合并后”归档、合并前保持 Active；`docs/review/mvp-review.md` §5 要求修复独立复评后先归档 ExecPlan 和更新索引，再整理、验收与合并。照当前计划执行会把已验收 Active 计划合入 main，并需要另一轮补归档。建议把归档作为本 PR 交付收尾，在独立复评后移入 completed 并同步索引；不改变用户合并授权。

## Global Constraints

首审轮唯一写入为本文件，禁止实现修复、commit、push、GitHub review/评论写入与规划字段写入。证据固定首审 head；变更后必须重新评审。修复轮范围 Superseded by Decision Log「修复 owner 与权限边界」（2026-12-01）：允许该条约定的本地修复和文档归档，不允许发布。

## Plan of Work

首批读取 diff、实现与 #340 及相关 issue；随后运行最窄集成测试和安全反例；最后补齐全矩阵结论。以下命令均在上述分支工作树根执行：

| 编号 | 命令/验证 | 实际结果 |
|---|---|---|
| V1 | `pnpm test:file tests/integration/development-local-git.test.js` | tests 98 / pass 98 / fail 0 / skipped 0。 |
| V2 | `node scripts/review-mutate.mjs .superpowers/r340-mutants.json` | 退出 0；下表全部 KILLED；脚本最终基线与还原校验通过。spec 是实施者留下的被忽略运行材料，变异锚点与 killedBy 在本轮逐项读回。 |
| V3 | `pnpm test:file tests/integration/local-git-core-provisioning.test.js` | tests 20 / pass 20 / fail 0 / skipped 0。 |
| V4 | 下述循环默认根 Provider 反例，及 resolver 的普通 dangling 根正控 | 循环：preflight/create 均 invalid_input、泛化目标消息，Git calls=0；dangling 正控：symlinked_root 且点名根链接。 |
| V5 | 直接调用实际导出 resolver 的 9 行路径矩阵 | canonical/alias 外部缺失尾部、alias 子目录、允许根为祖先/后代、嵌套不存在根、存在目标均 ok；同前缀兄弟路径 outside_root；保留原样 `..` 的路径 parent_segment。首次探针用 `path.join` 意外先消掉 `..`，已改为原样字符串并重跑 9/9；该探针失误不是产品缺陷。 |

V4 可复现命令（仅创建自动清理的临时测试仓库）：

```sh
node --input-type=module <<'NODE'
import { symlink } from 'node:fs/promises'
import path from 'node:path'
import { makeFixture, BINDING, REPOSITORY_ID, repositoryRef, recordingRunner } from './tests/integration/local-git-fixture.js'
import { createLocalGitDevelopmentProvider } from './packages/providers/development-local-git/src/index.ts'
const cleanups = []
const fixture = await makeFixture((cleanup) => cleanups.push(cleanup))
try {
  const root = path.join(fixture.root, 'repo.worktrees')
  await symlink(root, root)
  const recorder = recordingRunner()
  const provider = createLocalGitDevelopmentProvider({ bindingId: BINDING, repository: { externalId: REPOSITORY_ID, path: fixture.repositoryPath }, runGit: recorder.runGit })
  const input = { repository: repositoryRef, worktreeKey: 'wi-cycle', branch: 'main' }
  console.log(JSON.stringify({ preflight: await provider.preflightWorktree(input), create: await provider.createWorktree(input), gitCalls: recorder.calls.length }))
} finally { for (const cleanup of cleanups.reverse()) await cleanup() }
NODE
```

| 变异 | 改动 | killedBy / 实测归因 |
|---|---|---|
| M1 | 删除 R1 | T3「显式注入检出内的旧允许根」/ KILLED |
| M2 | canonical 锚点退回拼写锚点 | T3 / KILLED |
| M3 | 删除 R2 | T2「默认根位置本身是符号链接」/ KILLED |
| M4 | R2 的 lstat 改 stat | T2 / KILLED |
| M5 | R2 提前到 R1 之前 | T3 / KILLED |
| M6 | 删除 alias 尾部映射 | T3 / KILLED |

回滚仅撤销本评审文档；没有执行实现修复。

### 2026-12-01 修复轮证据

检出仍为 `fix/symlink-canonical-checkout`，提交 head 仍是首审锁定的 `ae4b4d8a`；以下是尚未提交的工作树修复，不能继承旧 head 的 hosted checks 或独立首审批准。完整命令统一见归档 ExecPlan 的 Batch 5。

| 验证 | 实际结果 |
|---|---|
| 新增循环根链接回归，生产实现未改时运行 | RED：tests 1 / pass 0 / fail 1；恰好失败在“ELOOP 不得把根链接诊断降为泛化的目标不可访问”，实际旧消息为“目标不可访问或找不到可规范化的祖先目录”。 |
| 仅后移 target/root 两条规范化失败出口，运行同一新回归 | GREEN：tests 1 / pass 1 / fail 0；preflight/create 的根链接消息、resolver 的 symlinked_root、零 Git argv 和无工作树残留均通过。 |
| Provider 与 Core 两个相关集成文件 | tests 119 / pass 119 / fail 0 / skipped 0（Provider 99 + Core 20）；T3 仍验证 R1 优先于 R2，非 ENOENT/ENOTDIR 的失败仍结构化拒绝。 |
| `pnpm typecheck` | 退出 0；错误出口移动后 target/root 的类型收窄保持有效。 |
| 归档后的计划事实/文档路径检查 | 3/3；Active 旧路径引用搜索无命中，归档文件与 Completed 索引、历史计划 Superseded 指针已同步。 |

R699-01 的本地处置是移动两条错误返回并新增一条回归，没有新增助手、拒绝类型、平台策略或阈值。R699-02 的本地处置是合并前归档、相关引用更新及原规则就地 Superseded。两项都仍等待父任务安排修复本身的独立复评；本节不是复评通过记录。

## Validation and Acceptance

每个结论需关联新增行、触发条件、实际影响和可复现证据；无 P0/P1 方可建议后续批准。Windows/安装/R1 不能用 POSIX 本地测试替代。

## Progress

- [x] 2026-12-01：锁定事实与先建 P0–P3 矩阵。
- [x] 2026-12-01：完成 diff、实现、issue、全部现有线程与检查核查。
- [x] 2026-12-01：完成 V1–V5 与六变异归因，记录 2 项 P3。
- [x] 2026-12-01：接收修复 owner 指派，R699-01 先 RED 后 GREEN，相关集成 119/119；R699-02 本地归档与相关引用更新，文档契约 3/3。
- [ ] 2026-12-01：父任务安排修复本身的独立复评、最终提交/push 回读及明确授权下的 rebase merge。

## Surprises & Discoveries

- 根链接循环在 `canonicalize` 前置失败，导致新增 R2 的 `lstat` 不可达；这与普通 dangling 根的正常点名拒绝不同，见 R699-01。
- `Create review session` 的真实 run `45965888099` 失败在本地评审端点转发，日志为 HTTP 404；它是可选辅助检查，不是 PR Fast Gate，不能混作实现失败或宣称全检查绿。
- 相关全部状态查询确认：#340 OPEN；#214、#645、#648、#338 CLOSED；#341、#681、#138 OPEN。按 symlink/canonical/root/worktree 标题搜索没有找到循环根诊断的独立跟踪。#645 是 Windows 路径资格，#648 是 Host 私有/canonical 容器，#341 是持久旧句柄恢复，均不与本 PR 默认 Provider 修复重复。
- 修复轮根因：R2 本身已能正确 lstat 循环链接，问题是规范化错误提前终止了 R1/R2；因此无需把 R2 移到 R1 前，也无需额外文件系统助手或重复 lstat。

## Decision Log

- 2026-12-01 / 独立评审：本轮只审查，不执行修复或发布；遵循父任务约束。
- 2026-12-01 / 独立评审：全矩阵未发现 P0/P1/P2；R699-01 保持零 Git 调用且只缺诊断，定 P3，不夸大成安全绕过。R699-02 是可机械收尾的文档生命周期问题。建议完成处置与独立复评后进入批准门，本轮不提交 review。
- 2026-12-01 / 父任务发布回传：首审完整 inline 已通过评审账号一次提交，review `6128705626`，事件为 APPROVE；它批准首审锁定 head，并不自动批准后续工作树修复。
- 2026-12-01 / 修复 owner 与权限边界：父任务按本会话用户授权明确指定本 agent 为 #699 分支的本轮修复 owner，授权 R699-01 最小根因修复、判别性回归、R699-02 合并前归档及本记录更新。工作区限定 `.worktrees/symlink-canonical-checkout`。本轮禁止 commit/push/外部回复或其他工作树写入；父任务负责安排另一上下文独立复评和最终提交，merge 只覆盖用户明确授权的 #699，方法限定 rebase，并须重新核实当前版本/checks/线程与验收，不由本修复 owner 执行。

## Idempotence and Recovery

只读检查可重复；路径矩阵使用工作树忽略目录并在 finally 清理，Provider 反例复用现有测试夹具自动清理。首审变异只经 `review-mutate.mjs`，首审结束时生产/测试均还原，只剩本评审文件未跟踪。修复轮恢复只撤销该轮两条出口移动、新增回归与文档收尾，不整文件还原，不动既有修复。若 head/base 或实现树改变，旧实现结论不得当作新树的独立验收。

## Interfaces and Dependencies

依赖 Git、Node、pnpm 与 GitHub 只读接口；评审对象是 Local Git 路径层及其 Provider 调用边界。

## Outcomes & Retrospective

锁定 head 的独立首审已完成：无 P0/P1/P2，2 项 P3。工程闭环符合 #340 的主目标；循环根诊断和归档时点需 owner 明确处置。六变异、98 Provider 集成和 20 Core 集成均独立重跑通过；九种路径矩阵没有发现安全放行。未重跑全量 verify、未运行本机 Windows 原生环境，也未代替安装人验/R1；没有 GitHub 写入、commit、push 或合并。

首审后本地修复轮已落实两项 P3，并完成 RED→GREEN 与 119 条相关集成验证、3 条文档契约验证；归档路径为 `docs/exec-plan/completed/2026-11-27-canonical-checkout-symlink-root.md`。后续独立复评和发布门由父任务继续，本轮未提交或发布。首审的六变异表仅适用于首审 head，没有冒充修复后最终树的变异结论。

## Bottom Change Note

- 2026-12-01：先建立矩阵与审查边界，准备对锁定 head 作独立评审。
- 2026-12-01：完成全矩阵、循环根反例、九种路径判定、六变异和 Core 接线核查；补齐结论与证据，保持仅审查边界。
- 2026-12-01：按父任务指派接手本地修复；记录首审 review、owner/merge 边界、判别性回归 RED→GREEN、相关集成与归档结果，等待独立复评。

- 2026-12-01 SGT 独立复评：另一上下文确认 R1→R2→规范化失败出口顺序、循环诊断和四项相关回归4/4，文档契约3/3；遗漏回滚条款已原处标 Superseded。两P3关闭，最终当前head托管门仍独立。

- 2026-12-01 SGT 整合：在 #690 合入后的真实 `main@c6e258af` 重放单一交付提交；仅 Completed 索引插入冲突，两条计划行均保留，Provider源码与回归实现不变。当前head验证按正文命令重算，不继承原head的批准。
