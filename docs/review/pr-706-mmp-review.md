# PR #706 MMP 独立审查

> 阶段：完整矩阵、测试迁移、Linux/Browser/Windows 原生与聚合门禁均已审；本独立评审者未写外部 review，父任务已用评审账号提交 APPROVE `6130932992`。控制计划已按授权归档，最终文档整理后仍需新 head 回读。
> 执行上下文：`fix/host-data-root-owner` 工作树。2026-12-01 SGT 锁定 PR head `f6b7875b7d961b80abbc108b13b29f9e0e7d196a`，base `main@33ea5e268eefc915e2b97f674a31772876cf3f04`；产品源码与已独立审查的 `28c6ef3f4fa1750bcbeba649cc1ce70adad2bb29` 逐字一致。
> 范围：同 canonical 根单可写 Host、真实 raw 写退休、Host→Core 可撤销证明；#701 的 pending 消费策略另审。

## 锁定事实与边界

已读取 `AGENTS.md`、`PLANS.md`、`docs/review/mvp-review.md`、本 PR ExecPlan 和 ADR-0017，采用 Superpowers verification、Qian analysis/synthesis 和 first-principles audit。人类已选择方案 1：同 canonical 数据根单可写 Host，租约覆盖真实 raw 写退休，同 Host 多项目与多 peer 保留；先交付前置能力，再由 #701 消费 proof。

在本检出只读执行 `gh pr view 706 -R SingularityKChen/harness-projects --json baseRefName,baseRefOid,headRefOid,isDraft,mergeable,mergeStateStatus,commits,closingIssuesReferences,labels,statusCheckRollup,reviews`，远端 head 与上述候选提交一致，base 为 main；PR 为 Draft、MERGEABLE。提交序列为方案文档、Core 可选合同、Host 实现和必要夹具迁移，均 Refs #682。PR body 原先含否定关闭表述，GitHub parser 仍将其列入 closingIssuesReferences；父任务已改成 `Issues #682, #191 and #683 remain open; R1 acceptance is separate.`。同 head 再读实际 body 与 closingIssuesReferences 后确认其为空；issue #682 仍 OPEN，authority 评论明确本前置保持 #682/#191/#683 开放，也不更改 Planning Status 或 R1。kind:fix 恰一项，apps/core/tests area 标签齐备。

同 head 已回读 REST reviews/comments 和 GraphQL reviewThreads（first:100，hasNextPage=false）：三者均空，线程为 0。本记录只由独立评审者修改，不替实现者改产品/测试，也不向 GitHub 写 review。产品后续保持相同 blob 时可复用因果审查，但最终仍须锁定新的 PR head 和真实 checks。

## P0 / P1 / P2 / P3 全矩阵

| 层 | P0 / P1 判据与结果 | P2 / P3 判据与结果 | 关键证据 |
|---|---|---|---|
| 物理互斥 | 未见可同时获得两个合作 owner 的支持路径；owner 在业务准备前取得，争用者不先 raw open/close owner 或业务 inode | 竞争是 data_root_in_use、recoverable=true 的固定提示；timeout=0，release 幂等 | owner suite 的同进程/真实双进程/首次竞争/祖先别名/不同根/业务事务保护通过；M4 杀死业务 fd 提前关闭 |
| 文件身份与失败清理 | 固定 0 字节锁库先 lstat/sidecar 拒绝，再 SQLite BEGIN EXCLUSIVE、持有身份 fd；不 unlink/recreate；身份异常永久 latch 停止 | 显式核对 MEMORY 返回；先关 SQLite 再关身份 fd，owner 清理异常仍以 finally 释放 Windows helper | owner 危险文件与身份变化用例通过；Windows Native 普通用户门已通过 |
| raw 生命周期 | 外层 Provider 与真正 run 叶子共用根 hook；ALS 只传播写归属，abort wrapper 不退真实叶子；raw>0 时 owner/helper 继续保留 | 普通 getRun/reconcile 不扣根；未知方法保守按写；retention Set 仅防 GC | native create/prompt、HTTP fetch/body、wrapper abort、强制 GC 和只读 watch 均通过；M1/M2 有保护结果归因 |
| 本地 Storage 退休 | dispose 先停准入，再有界 drain，随后同步 close Storage；共享 closed 标记先于驱动关闭，根队列与 tx 提交前检查，迟到 checkpoint 不能提交 | 未以纯模拟 close 抛错推导支持路径缺陷；原 intent/unknown 语义保持 | SQLite create/checkpoint/checkpoint-deadline/prompt 四个真实 Host 屏障通过，deadline 后无 run 的原断言保留 |
| proof / ABA | capture 同时检查根 owner、当前未 retired assembly、全根 raw idle；BigInt epoch 每次 raw 开始/结束推进，stop/release/身份异常不可逆撤销；候选代不能签票 | Core 仅可选 interface 与条件透传，未主动 capture；本 PR 未修改 start-work 接管策略 | 当前 assembly 闭包及 retire/activate 顺序逐行读回；ticket ABA/写在途/stop 用例通过；M3 杀死 epoch 丢失 |
| 产品闭环 | 第二 Host 在业务 SQLite/Core/remote 前明确拒绝；正常/失败启动/raw settle/硬退出可恢复；单 Host 继续多项目与多 peer | 提示可行动、无路径泄漏；原拒绝/脱敏/late reply 断言保留 | 独立 owner+晚值 23/23，迁移的 3 个 runtime-access 安全场景 3/3；后继完整 verify 与原生 CI 全绿 |
| 架构与信任边界 | Host 唯一拥有 OS/root/raw authority；Core 无 apps/SQLite 依赖；未改 Provider/Storage ABI、SQL、Planning 状态、外部 ack/reconcile | 97 行 owner 模块与原组合/lifetime 接线职责明确，没有新框架或为 LOC 拆碎连续算法 | 冻结 diff：Core 只有 context 13 行；raw/锁实现全部在 apps，既有 boundary 契约在父任务完整契约层通过 |
| 测试与反例 | 四项负控全部 KILLED，killedBy 与对应保护结果一致；源码恢复为冻结 blob | 原同根双 Host 场景按批准合同迁移为同 Host 多 peer 或独立 SQLite writer，安全断言未删除 | 三个迁移用例独立实测 3/3；原旧协议/清单与异步 dispose 夹具已修复，独立迁移反例 12/12 |
| 运行资格 | 本地 Darwin 不冒充 Linux/Windows；实际 packed Node 24.18.1 已独立执行；真实 Windows 普通用户门已执行 | 每项证据区分源码 runtime、编译产物 runtime 和 skip；不把旧 plan-only CI 当实现资格 | Node 24.18.1 named case 1/1、Windows Native private-data marker 93/0 skip、required CI 全绿 |
| Issue / 范围与规模 | #682 AC1/AC3/AC5 的 authority 前置闭环对应；不把本 PR 当 #701 恢复、广义跨 key 或发布验收 | 当前候选 497 technical / 370 documentation，低于硬帽；最终文档与提交整理后还需重算 | Issue 仍 OPEN、commits 为 Refs，修订 PR body 后实际 closingIssuesReferences=[]；最终 push 后回读门保留 |

## 独立验证与因果证据

以下命令在检出 `fix/host-data-root-owner`、产品 head `28c6ef3f` 的工作树根执行，2026-12-01 SGT；source runtime 为 Darwin / Node 26.13.1 / SQLite 3.54.1，第三项另由 Node 24.18.1 子进程加载编译产物：

1. `pnpm test:file --test-name-pattern='Host owner:|SQLite (create|checkpoint|checkpoint-deadline|prompt) stop' tests/integration/harness-plugin-host-owner.test.js tests/integration/harness-plugin-host-lifetime.test.js`：23/23，零 fail/skip。覆盖真实进程与硬退出、同进程业务锁、危险文件、GC、普通只读、叶子身份撤销、native/checkpoint 和 HTTP fetch/body 迟到。
2. `pnpm test:file --test-name-pattern='same Host peer actual denial|real Host return fence|real Host peers share operation' tests/integration/harness-plugin-runtime-access.test.js`：3/3，零 fail/skip。原拒绝、脱敏、最终 scope guard、同源恢复及零资源创建断言保留。
3. 将 `npx --yes --package=node@24.18.1 node -p process.execPath` 返回值仅赋给 HP_HOST_NODE，先运行该 executable 的 `--version`，再执行 `HP_HOST_NODE=<resolved executable> pnpm test:file --test-name-pattern='packed Host owner lease' tests/integration/harness-plugin-artifact.test.js`：真实 runtime=v24.18.1，1/1、零 fail/skip。子进程加载构建后安装目录中的 JS，实际同根拒绝及释放重开成立。
4. 后继 head `f6b7875b` 执行 `pnpm test:file --test-name-pattern='^C1 |^C12 |^synthetic ' tests/integration/harness-plugin-host-github-catalog.test.js tests/integration/harness-plugin-windows-private-data.test.js`：12/12、零 fail/skip。两测试 diff 只补固定 owner 文件、await dispose 和两阶段 helper 协议，原凭据全字节扫描、权限、脱敏、晚值、撤销与有界关闭断言全部保留。

对 `packages/storage/sqlite/src/storage-sync.ts` 的因果审查确认：共享 closed 先于 db.close，根出队与 COMMIT 前复核，scoped transaction 共享状态；支持路径内部使用 run/get/all，无活 iterate/扩展回调证据。原 checkpoint-deadline 反例还断言晚值未写 run，不能把关闭期限本身当 raw 退休证据。

### 最终负控表审计

审计 `.superpowers/owner-mutants.json` 与 `.superpowers/owner-mutants.log`，使用仓库 `scripts/review-mutate.mjs` 的基线/逐字还原/还原后绿基线规则；未在源码无变化时重复同表。五个产品 blob 的 SHA256 与实施者冻结回报全部吻合。表的完整执行退出 0，四项均 KILLED，没有 SURVIVED/KILLED_OTHER/NOT_APPLIED。

| 变异 | 因果破坏 | killedBy 的真实失败 |
|---|---|---|
| OWNER-M1 | raw 未清空也 finish/release | Host owner ticket wrapper-abort 保锁；同时 native/HTTP 保护结果失败 |
| OWNER-M2 | write=false 的内层 wait 绕过 rawRun，仅保留外层写跟踪 | SQLite create stop，另 HTTP fetch/body 保锁失败，证明只数外层不够 |
| OWNER-M3 | 票据不比较 captured epoch | Host owner ticket 的开始又结束 ABA 断言失败 |
| OWNER-M4 | owner 争用前普通打开关闭业务库 fd | second Host 拒绝后业务事务的跨进程锁保护断言失败 |

## 当前 CI 与未完成门

旧产品候选 `28c6ef3f` 的 CI run `46639876316` 上，Browser success；Linux Verify 在契约通过后因旧测试预期 failure。本地完整验证有 9 项旧清单/协议失败，Linux 另暴露 C12 的未等待 dispose 竞态（实际 data_root_in_use）。Windows Native job `142615922411` 的普通用户证据为 admin=false/adminMember=false、win32/Node 26.14.0；新增 Host owner fixed-file/privacy/cross-process/TerminateProcess named case 真实 PASS，8 个失败全部为旧 synthetic 协议。该失败 run 只能证明对应 named case，不能当完整平台资格。

后继 `f6b7875b` 已迁移两测试，五个产品模块 blob 全部一致，独立迁移窄集 12/12。父任务在同 head 的完整 `pnpm verify` 日志已回读：contract 1677/1677；integration 2498 total、2454 pass/44 平台 skip/0 fail；e2e 226/226。平台 skip 是 source 全套的已知平台隔离，不记作 Windows 原生通过。

当前实际 CI run 为 `46640927801`，head 为 `f6b7875b7d961b80abbc108b13b29f9e0e7d196a`；Verify、Browser、Windows Native、PR Fast Gate、CodeQL、Disclosure、PR size、Issue policy、Resolve PR base 与 Reconcile engineering state 均 SUCCESS。Windows job `142619563707` 记录普通用户 `admin=false/adminMember=false`、Node `v26.14.0`，新增 `Host owner: native Windows fixed-file privacy, cross-process exclusion and TerminateProcess release` PASS；private-data 为 `tests=56 pass=56 fail=0 skipped=0 todo=0`、packed artifact `tests=1 pass=1`、Windows fixture `tests=31 pass=31`、volume `tests=5 pass=5`，最终 marker `windows-native-checks: set=private-data files=4 tests=93 skipped=0 todo=0`；native-git marker 为 `files=3 tests=31 skipped=0 todo=0`。同 head 所有 required checks 通过，PR 仍 Draft、mergeable CLEAN，review 与 thread 数均为 0，#682 保持 OPEN；PR 文案修订后的 closingIssuesReferences 实际为空。

## 最终结论

最终矩阵结论：没有发现可确认的 P0、P1、P2 或 P3。物理互斥、真实 raw 退休、Storage 关闭顺序、proof/epoch 撤销、架构边界、原安全回归、Node 24 packed、真实 Windows 普通用户 native 与发布门禁均有对应证据；未把 #701 的 proof 消费/F2、#682 的剩余验收或 R1 当作本前置能力已完成。当前 head 的 required checks 全部成功，PR 仍保持 Draft；原否定关闭文案导致的 parser 误关联已由父任务改正并回读为空。无遗留 P0/P1/P2/P3，不提交外部 review，也不替人类决定合并。

2026-12-01 SGT 机械归档补记（不改变上述风险结论）：父任务已对本记录锁定的 f6b7875b 提交初始 APPROVE `6130932992`，授权将 [Host owner 控制计划](../exec-plan/completed/2026-12-01-host-data-root-owner.md) 在最终整合与合并前归档。归档后的文档提交会产生新 head，最终批准/checks/closingIssuesReferences/threads 由父任务重新回读；本记录不宣称 #706 已合并或 #682/#191/#683 已关闭。
