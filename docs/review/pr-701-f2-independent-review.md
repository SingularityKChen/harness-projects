# PR #701 F2 Core 消费独立评审

## Purpose / Big Picture

判断 Core 对可撤销 Host proof 的消费能否关闭原 F2，同时保持 F1 的精确意图、既有 unknown 恢复和事务原子性。本评审不评价下层 Host 实现，其独立评审由 #706 承担。

## Context and Orientation

2026-12-01 SGT 最终审查锁定检出 `fix/crash-left-pending-recovery`、最终 source/test 审查 head `764129c9a21f7bac5fd9480186e12ba383d9b4d5`（相对前一冻结 `738305768973153b0fa33165d414f6fa4fc90689` 仅增加 registration 六行测试迁移及证据）、base `f6b7875b7d961b80abbc108b13b29f9e0e7d196a`。远端 PR #701 回读时为前一冻结 `73830576`/同一 base、OPEN/Draft，CI 正在运行；父负责最终发布/再基底后的 head/checks 回读，旧 head 的绿 checks 不用于最终发布结论。全部 review threads/reviews 均已完整读取且无下一页：F1 已 resolved，F2 待父评审最终回复。原问题与修复历史见 `docs/review/pr-701-mmp-review.md`，控制计划已按技术验收归档为 `docs/exec-plan/completed/2026-11-27-crash-left-pending-git-recovery.md`（2026-12-01 机械链接更新，复评结论及 source/test 范围不变）。

## Design / Spec

先建立矩阵，再读取消费 diff。方法使用 First Principles Development 的交付审计和 Qian Systems Router 的 authority/事务接口分析；已声明的 WIP 验证缺口不直接列为 finding。

| 级别 | 代码 | 产品闭环 | 架构/不变量 | 测试 | 工作项 |
|---|---|---|---|---|---|
| P0 | 主路径/事务破坏 | ack 前 Saved | 第二权威、越界或凭据泄露 | 基线主路径被误测 | 不可回滚变更 |
| P1 | 无票绕过、ticket 失效后提交、原输入丢失 | 活 owner 被取代、重复写或永久失败 | Host→Core 证明越权、请求/代际漂移 | 正式 Host/硬退出/原 Git 引用锁反例 | #682 原验收实质未满足 |
| P2 | 错误分类与可恢复性 | unknown 误停或误 failed | 无关状态耦合 | rollback/连续 unknown/故障覆盖 | 证据与完成语义不一致 |
| P3 | 可维护性/过度设计 | 提示一致性 | 不必要抽象 | 归因、执行上下文与重复证据 | 文档/体量/跟踪闭环 |

## Global Constraints

唯一可写文件为本记录。禁止 source/test/Git/外部写入，不改 Core owner 正在维护的三份文档；本轮不运行源码变异；复用实现者冻结后提供的变异证据并独立验证相应行为。

## Plan of Work

已完整读取 upper 变更文件、原 F1/F2、#682/#191 原验收及具体 authority 决策，冻结后核对远端 head/base/threads/checks，执行恢复及三项相关守卫文件；完成所有级别与代码/产品/架构/测试/工作项矩阵。

## Validation and Acceptance

执行上下文为 `.worktrees/crash-left-pending-recovery`，Node `v26.13.1`。前两条在 `73830576` 独立执行，第三条在最终 `764129c9` 独立执行；产品与前两条测试文件 blob 未变，三条均 exit 0：

- `pnpm test:file tests/integration/start-work-pending-recovery.test.js`：**47/47 pass，0 fail/cancel/skip**，包括 proof 缺失/异常五项、两条 safeResume、probe/claim read/claim write 撤销三项、unknown 不 capture、权限撤销、真实 Git 引用锁连续 unknown、正式 Host 两项，以及 F1 二次崩溃三项。
- `pnpm test:file tests/integration/start-work-request-binding.test.js tests/integration/start-work-external-intent.test.js tests/integration/start-work-owner-fencing.test.js`：**123/123 pass，0 fail/cancel/skip**，覆盖 request/binding/不可变 intent、活 owner veto、迟到结算 generation fence、事务 rollback、run 及既有 unknown 恢复。
- `pnpm test:file tests/integration/start-work-sqlite-registration.test.js`：**126/126 pass，0 fail/cancel/skip**。审查仅六行 fixture 迁移：seed 命令已 await 返回、无活 raw，保留旧 Core 的 1000ms 在途/Query 完整性断言，过期阶段另组 retired Core，原 `delta=[1,1,1]` 断言不变。

`git diff --check f6b7875...HEAD` 通过。测试前后源码 SHA256 均与实现者冻结值相同：`start-work.ts` 为 `5c114b7fedacbca975daeeec4abad5277731ca1cc3dcf7de7bf2776a0132923a`，pending 测试为 `bda946ee8841d474b918b5ef765ea2fffcad3fe94a48f5f2e727ca0090682198`；评审未改源/测试。实现者八文件 263/263 作为补充 evidence，不冒充本轮独立执行。

实现者以 `node scripts/review-mutate.mjs /dev/stdin` 执行 F2-M1–M6、H1/H2，报告整表均 KILLED；结果来自执行工具输出，并无单独磁盘自动日志，上述普通 263-suite 日志不能替代它。本轮只复核八项守卫与判别用例的因果对应，未独立重跑源码变异：缺票→proof missing，post-probe→revoked at probe，公共认领门→safeResume 两形态，提交前 throw→claim write rollback，重发 failed→真实引用锁/硬退出，权限失败→permission revoked，忽略真实 issuer/绕过 raw→正式 Host。相应恢复测试在本轮独立绿测，源码 hash 未变；本记录不把实现者变异报告当作本轮独立变异结果。

## Progress

- [x] 2026-12-01：读取旧矩阵和修复记录，建立本次消费评审矩阵。
- [x] 2026-12-01：准备批静态审读消费实现、撤销/重复 unknown/真实引用锁与两项正式 Host WIP 夹具，读取 #682 当前 AC 与具体 authority 决策；尚无已证实新增 finding。
- [x] 2026-12-01：冻结 head/base 重锁、296/296 独立测试（原冻结 170 + 最终 registration 126）、远端线程完整回读、P0–P3 全矩阵完成。

## Surprises & Discoveries

准备阶段的 WIP 候选未用于最终结论；恢复/守卫在父冻结的 `73830576` 执行；后续仅 registration fixture 迁移已在 `764129c9` 独立复验。

静态因果核查：`safeResume` 自身不授予 proof；`claimContext` 的公共门覆盖无 intent 和已 saved intent 的过期 Provisioning。pending 对账前后复核同一票，认领过程中失效通过事务抛错回滚，而非提交新代际后补偿。原 unknown 不 capture，保持此前恢复契约。absent 原 typed input 在认领同事务内重新绑定 generation，原意图重发的拒绝及认领后权限撤销均保留 unknown；步骤回填按 operation 匹配，不能把 worktree intent 提前结清。

正式 Host 独立绿测确认因果链：真实 raw 屏障→第二 Host 拒绝且原快照不变→workspace switch 等 raw→回到原 workspace 后新 assembly 的另一 raw 仍拒绝 pending 恢复→raw 退休后同 key 采纳原路径。硬退出链使用实际 Host 子进程 SIGKILL，验证 Git PID 仍活且 prepared ref 锁未释放；新 Host 重发被锁拒绝后保留原 input/无 run，释放孤儿 Git 后采纳同分支并只起一份 run。这两项在本轮冻结 head 实际独立运行通过，夹具只使用临时 SQLite/Git 与强制失败的主 session，不启动真实模型。

#682 对应关系：AC1 由 #706 单根 OS lease/真实 raw 退休 proof 与本 PR generation/intent 守卫组合；AC2/AC3 已由最终真实 SQLite/Git、撤销 rollback、Host 与孤儿子进程测试确认；AC4 要求持久原身份、诚实 unknown 与一份产物/run；AC5 的具体 authority 决策已取得，但 #191/#683、跨 key/Planning、安装态/R1 边界仍须明确保留。

## Decision Log

- 2026-12-01 / 父任务：只审 #701 Core 消费闭环；下层 Host 由 #706 reviewer 审。本 agent 未编写该消费实现，只读测试冻结树；除本记录外无写入。
- 2026-12-01 / 独立复评：`764129c9` 的 Core 消费与 registration 迁移独立复验通过，原 F2 已有判别性修复证据；完整矩阵建议通过。GitHub approval、线程回复/resolve、CI/前置 #706 接受与 Ready 仍由父协调者完成。

## Idempotence and Recovery

只读检查可重复；本记录的撤销不影响产品。head 或实现树变化后重新取证，不沿用旧版本结论。

## Interfaces and Dependencies

消费接口仅为 `pendingGitRecovery.capture()` 和同步 `ticket.isCurrent()`；依赖现有 Core/Storage 事务、真实 SQLite/Git 与 Host 联合夹具。业务事实仍由持久 intent/generation/ack/reconcile 维护。

## Outcomes & Retrospective

**Core 消费侧复评建议：通过，无 P0/P1/P2/P3 新 finding。** 父完整 verify 揭示的两项旧 registration fixture 已按退休事实迁移，并在最终 `764129c9` 独立 126/126 通过；不将窄集或单个平台结果当作完整产品/R1 接受。原 F1 的精确 input 耐久与 operation 结算修复保持通过；原 F2 在实际 Host 票据消费、无票公共续跑门、事务撤销回滚与 orphan Git 原目标收敛方面均有独立证据，不再是该冻结消费树的阻塞项。

| 级别 | 全矩阵最终结论 |
|---|---|
| P0 | 未发现 ack 前 Saved、Planning 事实篡位、第二业务权威、凭据/边界新增破坏。 |
| P1 | 未发现无票绕过、撤销后认领、目标漂移、活 owner 被消费路径取代、迟到写覆盖或重复 run；原 F1/F2 消费缺陷已有对应通过证据。 |
| P2 | unknown 不依赖 pending proof；重发确定拒绝仍不否定原孤儿 Git，重复 unknown 可恢复；权限/读取/事务异常保持诚实结果和原 intent。 |
| P3 | 复用既有 intent/代际/事务，无新表/wire/schema；测试中的退休模型标明边界，正式 Host 使用真实实现；upper 技术 985 行、原文档 684 行，加本评审仍低于文档 1500 硬帽。 |

此建议只覆盖 #701 在已接合 #706 的消费闭环，不自评下层 Host 实现。最终 hosted CI、#706 独立评审、发布回读及 installed-Host/R1 仍由其 owning gate 决定；#191/#683 与一般 Planning 写入保持原范围，不由 296 项测试推导为完成。

## Bottom Change Note

- 2026-12-01：建立独立消费风险矩阵和只读边界，完成静态消费与 fixture 因果审读及 #682 AC 映射，完成冻结树 170/170 与最终 registration 126/126 独立验证和全矩阵复评；原 F1/F2 消费问题关闭证据充分，无新增 finding。
