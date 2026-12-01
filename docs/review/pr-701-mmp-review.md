# PR #701 MMP 交付评审

> 最终工程技术结论（2026-12-01）：`764129c9` 独立复评 296/296、P0–P3 无新增发现，父完整 verify 全绿；原 F1/F2 的消费缺陷均有通过证据。计划已归档，最终上层 head CI、远端回读、批准/resolve/合并仍由父执行；历史 REQUEST_CHANGES 记录不改写。

## Purpose / Big Picture

独立判断 issue #682 的同 key 崩溃残留 pending Git 意图恢复是否可交付；本轮只评审与记录，不修改实现、不提交外部 review。

## Context and Orientation

2026-12-01 初审观察：PR #701，检出 `fix/crash-left-pending-recovery`，head `f075a9978aa1ce83727fb8fd071b1d29e12fc7c6`，base `main` `f5b731a4b695cb6cf61070cfbd1746fc05f0639d`。执行目录为 `.worktrees/crash-left-pending-recovery`。归档计划为 [pending Git 恢复 ExecPlan](../exec-plan/completed/2026-11-27-crash-left-pending-git-recovery.md)，最终独立技术结论见 [F2 独立复评](pr-701-f2-independent-review.md)。

初审当时以 `gh pr view 701 -R SingularityKChen/harness-projects --json headRefOid,baseRefOid,isDraft,mergeable,mergeStateStatus,statusCheckRollup,commits,closingIssuesReferences` 回读：上述 head/base 未变；非 draft、MERGEABLE、UNSTABLE，五个 commits，closing issue 仅 #682。PR Fast Gate、Verify、Browser、Windows Native、CodeQL、规则/规模/泄漏检查均成功；唯一失败为可选 `Create review session`，按 MVP 工作流不阻塞。reviews/comments/reviewThreads 均为空。此段只保留初审时点，不能作为最终 head 的发布事实。

## Design / Spec

以只读对账证据、持久 mutation attempt、execution context 及 owner generation 的一致性为主线；使用 Qian Systems Router 的系统接口与反馈检查、First Principles Development 的事实/假设分离和最小判别实验。Superpowers 入口已读取，其子代理规则要求忽略入口编排；评审遵循仓库 MVP 工作流。

| 严重度 | 代码 | 产品闭环 | 架构 | 测试 | 工作项 |
|---|---|---|---|---|---|
| P0 | 崩溃恢复破坏主路径/数据库 | ack 前伪 Saved | 第二权威/凭据泄露 | 主路径证据失效 | 不可回滚交付 |
| P1 | 幂等、owner、TOCTOU、重发错误 | 重复对象/永久 pending | 绑定或请求身份失守 | 故障反例无法判别 | acceptance 实质缺失 |
| P2 | 局部错误传播/恢复提示 | 可恢复操作困惑 | 不必要耦合 | 断言缺口 | 计划/证据失实 |
| P3 | 可维护性 | 文案细节 | 命名一致性 | 测试冗余 | 文档索引 |

初审锁定 head 的矩阵：P0 未发现；P1 两项（F1 精确输入在二次崩溃中丢失，F2 活 owner 在另一正式 Host 中被取代）；P2/P3 未发现独立新增项。依赖方向、规划轴、凭据句柄、ack 前 Saved、既有 unknown 四态、事务采样变化拒绝和同 Core 在途 owner veto 均未发现新的独立缺陷。范围处理存在 F2 所述验收缺口，不能用计划内自行声明残余替代原 issue 的人类裁决。F1 后续修复证据见本文件 `Outcomes & Retrospective`，不将初审结论复制到未提交的新树。

## Global Constraints

初审唯一写入文件为本评审文档；不修改产品、不 commit/push、不向 GitHub 写入。审查全部七个变更文件，保持用户及其他任务改动。**Superseded by 2026-12-01 父会话后续授权（仅 F1 修复）**：本执行者成为单一修复 owner，可修改原 ExecPlan 声明的 F1 实现/测试/证据；仍禁止 commit/push/外部回复。F2 决策文件由父会话独占，未取得具体权威裁定前不实现。

## Plan of Work

1. 锁定 PR/issue/线程/checks 与全部 diff；检查恢复状态机及风险矩阵。
2. 在锁定 head 的工作树根运行最窄相关测试，并以 `scripts/review-mutate.mjs` 验证关键断言判别力；变异必须由脚本还原。
3. 将实证缺陷、未验证边界和交付结论一次性回传父评审。

## Validation and Acceptance

全部命令在上述锁定 head 的工作树根运行：

- `pnpm test:file tests/integration/start-work-pending-recovery.test.js tests/integration/start-work-external-intent.test.js tests/integration/start-work-request-binding.test.js tests/integration/start-work-step-recording.test.js tests/integration/start-work-owner-fencing.test.js`：171 tests / 171 pass / 0 fail。
- `pnpm run typecheck`：变异完成并还原后重跑 exit 0。
- `node scripts/review-mutate.mjs /dev/stdin`：spec 经 stdin 提供，以 `node --test tests/integration/start-work-pending-recovery.test.js` 为命令；三项全部 KILLED，脚本完成还原后基线检查且 exit 0。
- `git diff --check f5b731a4...HEAD`：exit 0。`node scripts/rule-checks.mjs size f5b731a4b695cb6cf61070cfbd1746fc05f0639d`：代码 592 / 1000，文档 381 / 1500（只含已提交 PR 树）；`disclosure` 同 base：机械扫描通过。
- F1/F2 额外反例均以 `node --input-type=module` stdin 运行，使用仓库正式 API、真实 local-git/临时 SQLite，未保存产品或测试代码，输出见下节。父评审授权保留运行态后，统一复现脚本放在 `.worktrees/mmp-review-690-701-state/pr-701-repro.mjs`；在本 PR 工作树根运行 `node --input-type=module < ../mmp-review-690-701-state/pr-701-repro.mjs`，三种场景全部复现且 exit 0。只创建临时夹具，结尾关库/清理，脚本不提交。

| 变异 | 修改 | killedBy | 结果 |
|---|---|---|---|
| R701-M1 | `recoverableGitIntent` 的 pending 分支直接返回 undefined | `pending createBranch 目标不存在`（C1） | KILLED |
| R701-M2 | 删除 sampled 的 `isDeepStrictEqual(existing, resuming.record)` | `采样后记录被别的写者改`（C10） | KILLED |
| R701-M3 | 删除 `activeOwners.get(context)?.has(contextId)` 的前置 veto | `进程内 owner 越过租约`（C9） | KILLED |

未独立重跑全量 `pnpm verify`、真实安装 Host、Windows 原生或真实模型会话；本轮没有改变相关公共 API/数据库/依赖边，不重复扩张验证。Hosted checks 是当前 head 的远端证据，不能替代 F1/F2 的缺失反例。

## Progress

- [x] 2026-12-01：读取根约定、PLANS、MVP 工作流与相关技能；建立风险矩阵。
- [x] 2026-12-01：完成全部七个变更文件、#682/#683/#191/#304 与当前远端事实审查；搜索相关 open/closed owner recovery issue，未将跨 key 或执行域旧 issue 冒认为本次 same-key 缺陷的已接受豁免。
- [x] 2026-12-01：完成相关测试、真实 Git/SQLite 二次崩溃和正式双 Host 反例，以及三项变异判别检查。
- [x] 2026-12-01：形成两项 P1 和完整矩阵；初审建议 REQUEST_CHANGES，由父评审一次性提交全部意见。

## Surprises & Discoveries

### F1 / P1：absent 重发的精确目标在认领后再次崩溃时丢失

新增行锚点：`packages/core/src/start-work.ts:535`（531–535 的持久化与返回路径）。认领中的 `createWriteLedger(tx).record`（500–501）覆盖原 attempt 并清空 `externalIntent`；531–534 只耐久保存 adopted 句柄，absent 的 `resendPath` 仅通过内存返回。若在认领提交后、下一次 `beforeExternal` 前再次崩溃，重启看到的是 pending 无意图槽位，`safeResume` 将直接恢复，无法再次对账原路径。

最小反例使用 `makeFixture`、`providerFor`、`coreContextFor`、`registerWorkItem`、`controllableClock` 和真实 `createSqliteStorage`：

1. 为同一正式 provider 的 `preflightWorktree` 包装默认目标 A；请求不显式给 `worktreePath`。
2. 在 `createWorktree` 的持久 pending 意图提交后抛错，确认 intent.path=A、磁盘上 A 不存在；关库重开并推进 31s。
3. 同 key 重放，A 的读回为 absent；在认领事务的第一个 `putExecutionContext` 提交后再次抛错。读回 `attempt.externalIntent=null`、`record.worktreeExternalId=null`。
4. 关库重开并推进 31s，把 provider 默认目标变成 B；同 key 最终返回 `saved`/B，真实 Git 登记仅 `[repo, B]`。这违反 #682 AC2/AC4 的相同意图目标与耐久身份要求。
5. 更强的反例：第 3 步后用原持久 intent 执行一次真实 `createWorktree(A)`，模拟原调用迟到落地，然后重开/漂移 B。最终 `failed/failed/invalid_input`，同 key 再重放仍 failed；原 A 在磁盘上而 context 工作树句柄为空，attempt 已终结为 failed，不能再采纳原唯一对象。

影响：同一 idempotency key 可静默写到另一个路径，或遗忘已落地的原对象并永久失败。不是只少一个测试断言；这是恢复事务中丢失唯一的精确输入。C3 只覆盖单次 absent 续跑，C11 只覆盖 adopted 再崩溃，两者均绿。

修复方向：在认领新 generation 的同一事务中保留/转移已认领的精确外部输入，使二次重启仍对原意图对账；可在既有 intent 合同内收敛同 owner、同输入的续写资格。未 ack 的 absent 路径不能直接写成 `worktreeExternalId` 冒充已存在。还需按 operation 结算：`provisionGit` 会先重新回填分支，不能让该分支的 `writeReceipt(pending,saved)` 把尚未重发的 worktree intent 提前结成 saved。补 C3×C11 交叉故障及迟到 A 反例。

### F2 / P1：正式第二 Host 把仍活的 pending owner 当成已崩溃并接管

新增行锚点：`packages/core/src/start-work.ts:218`（218–222）。`activeOwners` 以 CoreContext 为 WeakMap key；另一个 Core/Host 对同一数据库永远读不到原 owner。超时与“本实例没有记录 owner”在这里成为接管资格；一次 absent 探测也不能证明原写不再在途。

两层反例都已实测：

- 真实 Git + 同文件 SQLite 双 handle：第一个 `startWork` 的 `createWorktree` 在实际副作用前屏障等待；重组第二 context，推进 31s，用同一 key 再发。generation 1→2，第二调用 saved/ready；释放旧调用后旧调用 unknown/result_unknown，真实 `createWorktree` 调用两次、磁盘对象一份。
- **正式 Host 支持面复核**：在 `PROVIDER_CATALOG` 中仅包装 `development.local-git` 条目的 `create` 结果，为第一次 `createWorktree` 加相同屏障；用正式 `seedWorkspace`、`createWorkspaceSetup.bindRepository` 和 work-item 夹具初始化临时库。两个 `createHostComposition` 使用相同 dataPath，第二 Host 成功打开，无绕过 Host 准入。通过受控 Date 推进 31s（不改库），第二 Host 同 key 回答 `confirmed/authoritative=true`，generation 1→2；释放第一 Host 后回答 `unknown/authoritative=false`，调用两次，Git 登记为主检出加一份工作树。

这里确认的是活 owner 被取代及外部调用并发，不声称已产生两份 Git 对象或两个 run。Provider conflict 复用与代际围栏限制了后果，但不满足 #682 AC3 的“live old owner ... cannot be superseded”。本 PR 之前同 key 未决 pending 无条件重放为 pending，故是新启用路径的回归。

普通单 Host 配置重组不构成此反例：`apps/harness-plugin/src/host-composition.ts:385` 的 serialize 等待 old.leases。但正式第二 Host 没有对应独占准入；POSIX `host-private-data.ts` 还明确只隔离其它 uid，不隔离同 uid 进程。不能以单 Host 的 drain 解释上述已放行的双 Host。

工作项核对：#682 AC1 要求持久 owner/活性证据，AC3 要求活旧 owner 不被 supersede；#683 的 Scope 是 later-request/跨 key，不承接本例同 key。#682/#683 当前均无评论中的人类范围豁免。ExecPlan D1/D4 自行接受并推给 #683 的残余不能代替具体权威裁决，也不能据此勾完 #682。

修复方向：先建立支持 Host/DB 作用域的活 owner 退休依据，例如贯穿外部调用生命周期的 Host 独占准入；不能仅扩大进程内 WeakMap 就宣称跨进程闭环。缺少退休证明时保持 pending/unknown。若需要改变现有 authority 合同，按 #682 AC5 取得具体裁决后实施；补正式双 Host/SQLite 屏障反例。

## Decision Log

- 2026-12-01 / 独立评审：将认领事务前后的采样一致性与持久恢复资格作为最高风险；原因是只读探测不能单独授予外部写权限。
- 2026-12-01 / 独立评审：确认 F2 的正式 Host 可达性后按 P1 记录；原因是本地 Core 反例本身不足以证明产品支持面，现有单 Host drain 也不能抵消正式第二 Host 已成功准入的事实。
- 2026-12-01 / 二次独立只读核对：两项 P1 的 base→head 增量、正式 Host 支持面及最小修复方向均获另一评审确认；F1 同时记录跨步骤回填提前结清 worktree intent 的实现陷阱，F2 权威决策不由评审擅自替代。

## Idempotence and Recovery

审查命令只读。变异只通过仓库脚本执行并检查还原结果；本文件可重复更新，不改变交付实现。

## Interfaces and Dependencies

依赖本地 Node/pnpm、Git、只读 GitHub 事实、SQLite 集成夹具；不需要外部 Provider 写入凭据。

## Outcomes & Retrospective

### 最终技术验收与发布边界（2026-12-01）

`764129c9` 原 F1/F2 独立消费复评通过，296/296（47 恢复、123 守卫、126 registration），无 P0–P3 新 finding；父同 head 完整 verify 为 contract 1677/1677、integration 2545 total / 2501 pass / 44 平台条件 skip / 0 fail、e2e 226/226。完整日志 `.worktrees/mmp-review-690-701-state/pr-701-verify-764129c9.log`；两条后继 registration 夹具真实两红后迁移为退休模型、126/126，全数保留原完整性/唯一性断言。

#682 AC1–AC5 技术映射以归档计划 Validation and Acceptance 为唯一详细表；此记录不据测试替代最终外部验收。#706 独立 Bot review `6130932992` 和此前 CI `46640927801` 已通过；父已按 expected-head 原生 rebase 合并前置到真实 main `91909be9a37dc147e94f0a18afac51c28b6f7450`，完整 tree 与 lower `8d75bf73` 相同，#682 保持 OPEN。父后续需重放 upper 到该 main、整理单一可回滚 fix commit、最终 push 并回读当前 checks/threads/关联/批准，再决定 resolve 与合并；本归档不预写 upper 成功。

#191 原广义关闭、#683 跨 key、#71 Planning 恢复、#694/#636 安装态接受、#138 移除、#647 Windows Desktop 人验和 R1 全部独立，未改 Planning 字段或用户数据。八项变异只据实际执行 transcript 记录 KILLED，普通 suite log 没有被改称自动变异日志。

### 以下为历史阶段证据

初审完整结论为 REQUEST_CHANGES：两项 P1，未发现 P0/P2/P3 独立新增项。全部常规窄集与三项变异证明已有守卫有效，但不能覆盖多次崩溃和跨正式 Host 的存活 owner。实现总体保持局部复用、未增加通用恢复平台；缺口是恢复控制事实不足，继续压缩实现或增加无判别断言不能修复。待修复后重新锁定 head/base，复跑 F1/F2 与相关原测试，再独立复评。

### 2026-12-01 F1 修复批次（未提交，待独立复评）

父会话已通过评审账号一次性提交 review `6128800661`（两项 inline，REQUEST_CHANGES），随后明确指定本会话为修复 owner，先修 F1；F2 继续等待人类对 `docs/review/pr-701-owner-authority-decision.md` 的具体裁定。本批保留 Active，不归档、不宣称 #682 完成，不改 F2 决策文件或权威实现。

根因修复保持一个持久 intent 槽位：认领事务保留原 typed input 并与 context 一起转入新 generation；供应读取原 input 重发；写前仅接受同代、同 binding/context/operation/input 的 pending 幂等续写。分步回填携带内部 operation 标签，分支成功只结清分支意图，不提前结清尚未发生的后继工作树意图。未 ack 的 absent 路径没有写入 `worktreeExternalId`，没有新 schema/公共 API/第二权威。

- 新增三项真实 Git/SQLite 回归：认领提交后再次崩溃、分支回填提交后再次崩溃、原 A 迟到落地。先运行 `pnpm test:file --test-name-pattern='absent 工作树' tests/integration/start-work-pending-recovery.test.js`，三项均以 `externalIntent.state` 为 undefined 而非 pending 失败；修复后 3/3 通过，磁盘只保留 A，late A 被采纳而非重发。
- V2/V3/V4 合并的八个集成文件：248 tests / 248 pass / 0 fail；typecheck exit 0；boundaries 10/10。
- 使用 `scripts/review-mutate.mjs` 在最终 F1 树重跑整表：清掉重绑 intent → 三项 F1 红；允许分支结清后继 intent → 分支回填场景独有红；拒绝同代精确续写 → absent 续跑红；丢弃供应的 retry input → 原目标恢复场景红。四项均 KILLED，均指定对应 `killedBy`；脚本已逐字还原并重跑绿基线。
- 原运行态复现脚本回读：F1 absent A 与 late A 两种场景均收敛到 A；F2 正式双 Host 仍可取代活 owner（本批没有声称处理）。
- `pnpm verify` exit 0：contract 1677/1677，integration 2497 total / 2463 pass / 34 平台条件 skip / 0 fail，e2e 226/226；日志 `.superpowers/review-701-f1-verify.log`。workflow-check、diff-check 通过。工作树对锁定 base 的实际代码增删 705 行，低于 800；原 size 命令默认统计已提交 HEAD，不能拿初审 592 代替工作树。文档含本记录与父独占决策文件仍远低于预算。
- 本批停在独立复评门，未 commit/push/回复外部线程。F1 仅标记“实现修复、待复评”；F2 保持 P1，不能宣称 PR 可合并。

### F2 Core 消费候选（2026-12-01 SGT，正式 Host 接合前）

人类已直接裁定“采用你优化后的方案 1”；父随后先提交 #706 的可选 Core 合同并在本检出重放，明确放行本 PR 消费。当前仅做 Core 票据检查和原意图恢复，不修改前置 Host 实现；F2 仍待完整 Host/原生/硬退出联合证据，不能据本节 resolve 或 approve。

- `pendingGitRecovery.capture()` 只用于 pending；缺失、capture 拒绝/抛错、ticket 撤销/抛错均保留 pending、零外部探测和写入。探测后复核，公共认领处同时覆盖真实可达的无 intent 与已 saved intent 的 `safeResume` 入口；提交前失效以 throw 回滚整笔 intent/generation，零新代际。旧 unknown 不 capture、不因缺票停用。
- 新增 13 个场景：证明五种拒绝形态、两个真实命令提交后中断的 `safeResume` 绕过、三个探测/认领读/认领写后撤销、unknown 兼容、认领后权限撤销、真实 Git 引用锁。最初证明组 10 红/1 绿；权限撤销和真实引用锁均以 failed≠unknown 先红。引用锁第一修复后连续 unknown 再试又红，因而收敛为所有原意图重发失败保留 unknown/input，没有第二来源列。
- 真实 Git `reference-transaction` prepared hook 持引用锁且分支不可见，absent 重发由真实 Git 错误拒绝；两次同 key 拒绝后仍保留 unknown/原 input，释放原 Git 后采纳同分支且只供应一份工作树。该测试只模型化 Host 已退，不是正式 Host SIGKILL 联合验证。
- 既有纯 Core 恢复夹具显式注入“已退休”单元模型；活旧 Core 的并发测试改为无证明公开拒绝，仍保留显式后继 generation 的迟到结算 fence、原不可变收据/句柄/单 run 安全断言。不能把始终为真的单元票当实际 Host 证据。
- V2/V3/V4 八文件当前 261/261；typecheck、boundaries 10/10、workflow/diff-check 通过。期间一次 typecheck 发现 `StartOutcome` 缺 fallback/run 字段，已改用既有 `outcomeOf` 构造后重新通过，没有放宽类型或断言。
- 不重复跑完整 `pnpm verify` 来替代 Host 联合证据；完整下层接合后再执行最终验证。运行日志为 `.superpowers/review-701-f2-core.log`。父按当前规则重估 Core 850–900、预计完整 upper 955–980、硬帽 1000；不是人类单独批准过该数字，不改 Project 字段。

最终 F2 变异整表（以 `node scripts/review-mutate.mjs /dev/stdin` 运行 `node --test --test-name-pattern=（F2） tests/integration/start-work-pending-recovery.test.js`；逐字还原且还原后绿基线通过）：

| 变异 | killedBy | 结果 |
|---|---|---|
| F2-M1 无票视作授权 | `proof missing` | KILLED |
| F2-M2 删除 probe 后票据复核 | `revoked at probe` | KILLED |
| F2-M3 删除公共认领 proof 门 | `no external intent`，saved intent 亦红 | KILLED |
| F2-M4 删除提交前 throw | `revoked at claim write` | KILLED |
| F2-M5 重发拒绝永久 failed | `真实 Git 引用锁` | KILLED |
| F2-M6 权限撤销永久 failed | `permission revoked after` | KILLED |
| F2-H1 忽略实际 Host 票据 | `正式 Host` / ref-lock | KILLED |
| F2-H2 绕过实际 raw 退休 | `正式 Host` / safeResume | KILLED |

### F2 正式 Host 联合验证（2026-12-01 SGT）

本检出 `d345a0d2` 接合实际 Host `28c6ef3f` 后新增两项集成：活 raw 时正式第二 Host 被拒且 intent/context/run 不变，切换等待旧 raw；A→B→A 新 assembly 中另一工作项 raw 未退休时，原 pending 仍不增代，根静止后才按原路径采纳。两个工作项的生产人工备用 Provider 分别只调用一次，重放不追加调用。

另一项启动真实 child Host，在 Git prepared 引用锁阶段 SIGKILL，验证 Git pid 仍活；fresh Host 取得 OS 租约但重发真实受锁拒绝，保持原 typed input、unknown、generation 2 且无 run。释放旧 Git 后采纳同分支和一份工作树，只启动一次生产人工备用运行；重放 context/intent/run 逐字不变。主模型会话强制失败，固定 synthetic issuer 仅供测试，没有真实模型调用，也没有注入 Core 退休模型。原始两项不绿来自夹具未提供人工签发密钥，补齐后再运行通过，不把它冒充产品 RED。

最终相关八文件 **263/263**，日志 `.superpowers/review-701-f2-host.log`；typecheck 及此前 boundaries/workflow/diff-check 通过。最终八项变异均被指定因果用例杀死并还原；F2-M5 同时杀死真实 Core 引用锁和正式 Host 硬退出，F2-H1/H2 分别证明实际 issuer 消费与 raw veto 对产品结果有判别力。未重跑完整 verify；父将整理 immutable head 并回读完整 CI/独立复评，不能把下层测试迁移失败或其它平台结果混作本次本地联合证据。

冻结时点为 `d345a0d2` 加本批未提交修改，已接合前置 Host `28c6ef3f` 后相对该基线的完整 upper 技术增删 **979 行**，文档 **676 行**；低于代码硬帽 1000，但仅余 21 行，不再添加非必要代码。Core/Host 联合用例、真实 child SIGKILL/仍活 Git 证据均已通过；等待父安排独立复评，不能直接由实现者自评 resolve/approve。

## Bottom Change Note

- 2026-12-01：技术验收完成后归档计划/更新机械链接，记录独立 296/296 与完整 verify、原始变异证据来源和最终发布门未完成边界。

2026-12-01 SGT 补充：父全量验证 `73830576` 暴露 registration 两个旧夹具未显式退休。因 seed 的最终事务故障调用已 await 返回，该场景没有仍活 raw；仅 expired 恢复阶段重组带 `retiredPendingGitRecovery` 的 Core，旧 Core 的 1000ms 在途/Query 完整性和无新增外部写断言保持，恢复后的对象/run `[1,1,1]` 断言原样。named RED 2/2 → GREEN 2/2，整文件 126/126；只改测试 +4/−2，产品代码未变，完整 upper 985 行。八变异证据来自已执行工具 transcript（session `95653` 的完整输出），没有将普通 suite log 伪称变异日志；独立评审可由父核对该原始执行记录。

- 2026-12-01：建立独立评审记录和 P0–P3 风险矩阵，开始锁定 head 上的证据审查。
- 2026-12-01：回填全部 diff/issue/checks 审查、171 项窄集、三项 KILLED 变异、两次关库崩溃与正式双 Host 反例；记录两项 P1 和复评门。
- 2026-12-01：父指定 owner 后完成 F1 的三项红绿真实回归、typed intent 事务内转交与 operation 对齐结算、四项因果变异和全量验证；F2 不实施，停待独立复评。
- 2026-12-01：依据具体方案 1 裁定完成 Core 票据消费候选、两个 safeResume 实证绕过、提交前 rollback、真实引用锁与连续重试保留原意图；正式 Host 接合仍未验收。

2026-12-01 SGT · F1独立复评已通过：另一上下文核对三个源码/测试文件哈希前后一致，真实二次崩溃3/3、既有intent/request-binding81/81通过；原absent A、late A与额外分支默认变化均仍使用原始精确输入。F1可关闭；F2仍P1，REQUEST_CHANGES/Active不变。协调者复读实际diff与全量verify日志后确认该范围。

2026-12-01 SGT · 人类原话“采用你优化后的方案 1”，具体合同裁定已取得。Host前置租约/生命周期proof独立交付，本PR继续消费；F2在实现与独立复评前仍为P1，不合并。F1重放到真实main后的55项窄集通过。
