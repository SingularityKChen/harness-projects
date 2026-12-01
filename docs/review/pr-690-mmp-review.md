# PR #690 MMP 交付评审

> 状态：两项 P3 已修复并独立复读；等待最终 head 的托管门禁（2026-12-01 SGT）
> 范围：Windows 原生工作树移除资格化的 MMP 评审、非阻塞修复和授权收尾。

## Purpose / Big Picture

判断 #690 是否为 #681 提供可独立验收、合并和回滚的 Windows 原生资格证据；父项 #138 与 R1 不随测试资格关闭。

## Context and Orientation

评审检出为 `test/windows-worktree-removal-20261124`，工作树 `.worktrees/iteration12-windows-worktree-removal`。2026-12-01 初始锁定 head `a79d6ba2e1120431192d656107105ff9e415c2a6`、base `main@f5b731a4b695cb6cf61070cfbd1746fc05f0639d`。本地工作树起始干净。实现计划为 `docs/exec-plan/completed/2026-11-24-windows-worktree-removal.md`。

## Design / Spec

以系统交付结果为准：成功删除、拒绝时不损坏、部分失败诚实且可恢复。先建立全矩阵，再逐文件审查、核对 hosted Windows 日志和最窄本地验证；不把 macOS skip 当 Windows 证明。

| 严重度 | 层 | 风险 / 反例 | 判定依据 | 结果 |
|---|---|---|---|---|
| P0 | 架构 / 发布 | 引入第二权威源、跨层依赖或使 required lane 失效 | 产品 diff、SETS/workflow、七条不变量 | 无。无产品、workflow、SETS、ABI、依赖或 schema 改动；required gate 保持 |
| P1 | 代码 / 数据安全 | 拒绝路径删除内容；部分失败误报成功；越界执行 Git | 新用例与 provider 因果路径、真实故障与恢复配对 | 无。T2/T4/T5/T6/T7 有字节、登记、argv 或分支不变断言；T8 真实清理失败后恢复并再次成功 |
| P1 | 测试判别力 / 产品闭环 | Windows 用例未执行或断言空心，资格结论失真 | 当前 head named tests、native marker、scratch 负控与产品敏感变异 | 无。9 条 named tests 真实通过；NC-1/NC-2 分别钉红 T1/T4，且技术树与最终 head 等价 |
| P2 | issue acceptance / 恢复 | AC 未覆盖、恢复不完整、残余风险未跟踪 | #681 / #138、ExecPlan、开放和关闭问题 | 无新增缺陷。AC1–AC4 证据成立；#138 timeline 已有 #690 回链，PR 链接计划 RN1–RN7，父项保持 OPEN |
| P2 | 设计适当性 | 机制探针错误或平台假设使测试不稳定；共享 helper 改坏 POSIX 语义 | helper 抽取 diff、平台机制、窄测试 | 无。T7 自探针、T8 实际 Git 失败与恢复成立；helper 机械迁移，POSIX 96/96 通过 |
| P3 | 文档 / 证据 | 归档位置与旧设计事实互相冲突 | 文档逐行、PR 描述与真实日志对照 | 两项：R690-01 completed 索引误列 Active；R690-02 已推翻的 T8 设计未就地标注 |

### 锁定事实与外部回读

观察时点为 2026-12-01 17:38 SGT，head/base 与初始锁定一致；`mergeable=MERGEABLE`、`mergeStateStatus=UNSTABLE`、非 draft。标签为 `kind:test`、`area:providers`、`area:tests`，`closingIssuesReferences` 只有 #681。PR 有九个提交，依次为 `9d8bf9ce`、`56400023`、`4dd55a7b`、`3a5cb6e5`、`107c498f`、`1abc3e88`、`787a7c82`、`8b87432d`、`a79d6ba2`。无 review、inline comment 或 review thread，GraphQL `hasNextPage=false`。原始快照保留在 `.worktrees/mmp-review-690-701-state/`；本记录以本轮实时查询校验快照。

实时 `gh pr checks 690 -R SingularityKChen/harness-projects`：Verify、Browser、Windows Native、PR Fast Gate、size、disclosure、issue policy、CodeQL 等通过；唯一红为 `Create review session`。已读该 job `140404035739` 日志：可选本地转发端点返回 404，步骤明确报 `local DSH endpoint answered 404`。保护规则 API 实际仅要求 `PR Fast Gate` 且 strict=true，因此不把此红判为产品或必需门失败。PR 描述所写“12 项 checks，0 fail”是旧观察，最终收尾应更新当前可选红原因。

### 逐文件审查

| 文件 | 核对结果 |
|---|---|
| `tests/integration/development-local-git-windows.test.js` | 新增 9 条均复用 `native` 门；T1 准确 argv、隔离身份、清理回读；T2 配置负控与字节快照；T3 真实 checkout 锁冲突和无不可达提交；T4 同 gitfile 替身；T5 八类路径零 Git；T6 能力、外来、主检出、独立仓库、detached；T7 真实 cwd 拒绝与释放正控；T8 真实句柄导致 Git 清理失败、诚实 ambiguous、恢复后再移除；T9 实际 files/reftable 事实。没有把 POSIX chmod 假设移入 Windows |
| `tests/integration/local-git-fixture.js` | 三个 helper 从 POSIX 套件机械迁移；排序、mode、内容 sha256、链接目标判据逐字相同；fixture 的既有生命周期未变 |
| `tests/integration/development-local-git.test.js` | 只删除本地三 helper、替换 import；96 个既有用例全部通过 |
| `tests/integration/README.md` | 准确说明当前原生覆盖；固定 marker 数是本次 head 的观察，未来计数变化时应一起刷新 |
| `docs/README.md` | 链接目标正确，但 completed 计划放在 Active 表内，见 R690-01 |
| `docs/exec-plan/completed/2026-11-24-windows-worktree-removal.md` | 强制章节齐全、范围/恢复/残余边界明确；后半部保留真实校准证据，但旧 T8 方案未标 Superseded，见 R690-02 |

### 初审意见（只记录，未提交 GitHub）

**R690-01 · P3 · 将已完成计划移到 Completed 索引。** 新增行 `docs/README.md:28` 把路径为 `exec-plan/completed/2026-11-24-windows-worktree-removal.md`、正文状态为 Completed 的计划放在 `### Active` 表中。读索引会把已归档任务当仍在执行，且违反 `PLANS.md` §2 的归档索引要求。修复方向：仅把该行移到紧邻的 Completed 表；不需改产品或重新执行 Windows 测试。

**R690-02 · P3 · 在旧 T8 方案处标注已被替代。** 新增行 `docs/exec-plan/completed/2026-11-24-windows-worktree-removal.md:75` 仍把 `FileShare.None` 与“已提交文件 ACL deny DELETE”写成当前主机制，`:69` 也要求 rename 前的句柄/ACL 探针。后面的 Surprises/Decision 已证明 None 阻断只读门、ACL 对 Git 删除无效，实际代码 `tests/integration/development-local-git-windows.test.js:350,619-623` 使用 `FileShare.Read` 并在隔离后、remove 前持有文件。按旧设计重做会复现已知错误，违反 `PLANS.md` §4“被推翻的结论就地标注”。修复方向：保留历史原文，在旧 T8 表项、主机制与相关旧 Decision 处加 `Superseded by` 指向 2026-11-27 的最终机制，并把 helper 注释 `:348` 的 None 改为 Read；不改变行为。

### 验收与已有跟踪

| #681 验收 | 当前证据与边界 |
|---|---|
| AC1 真实 Windows clean/dirty/身份/锁/隔离/恢复 | T1–T8 在最终 head 的 hosted Windows 原生全部执行通过 |
| AC2 文件身份、句柄/rename/cleanup、负拒绝与成功控制 | T1 `ino=true`；T7 `cwd-holder`；T8 `live-handle-in-quarantine`、`registration=none`、`restored=true`；NC-2 产品变异钉红 T4 |
| AC3 Git/backend 与未资格边界 | Git `2.56.1.windows.1`、Node `v26.13.1`、真实 files 与 reftable 拒绝；未宣称旧 Git、同用户非协作内容竞态支持 |
| AC4 required lane 接线与失败/skip | `SETS` 未改且文件已在唯一 native-git 清单；9 条追加抬高计数，零 skip；NC-1/NC-2 的 Windows 与聚合门真实失败 |
| AC5 链到 #138、残余与人类处置 | #138 timeline 2026-11-24 已 cross-reference #690；PR 引用含 RN1–RN7 的计划；#138 保持 OPEN；#647/R1/Desktop/standard-user 移除不在本轮资格内 |

已查开放/关闭 issue：#679 CLOSED 是实际 volume 拒绝；#660 OPEN 保留 broader native scope；#680 OPEN 明确拥有 bounded behavioral evidence 和时间/输出边界，不能用本 PR 负控替它关闭。计划已经披露 `runFile` 无进程级 timeout/输出缓冲的既存诊断局限；搜索 `windows native timeout`、`windows-native-checks`、`runFile` 未找到专门的进程超时 issue，后续可在 #680 明确核销该条，不把既存问题扩大为本 PR 阻塞。

## Global Constraints

初审仅写本评审记录；后续按本会话用户点名授权修复本PR文档及helper注释、整理提交、rebase合并和相关清理。不改其他worktree。变异若需要，使用 `scripts/review-mutate.mjs` 并最终还原。正文中文、仓库内相对路径。

## Plan of Work

### Batch 1 · 锁定与审查

核对 PR 所有提交、线程、checks、issue 和实现文件，填写风险矩阵。验证命令均在上述检出执行：

- V1：`pnpm test:file tests/integration/development-local-git-windows.test.js tests/integration/development-local-git.test.js`。实际 120 tests、103 pass、17 skip、0 fail；POSIX 96/96，Windows 文件本机 24/7/17/0。33.17s，退出 0。macOS skip 不作原生证据。
- V2：`pnpm test:file tests/contract/windows-native-checks.test.js tests/contract/ci-windows-workflow.test.js`。实际 13/13、零 skip、0 fail；验证未改 SETS 下的 manifest、skip、entry、聚合契约。
- V3：`git diff --check main...HEAD` 无输出、退出 0；`node scripts/rule-checks.mjs disclosure main` 机械扫描通过。人工已核对新增代码、文档与 commit 中的凭据、本机路径/身份、个人信息、内部系统和保密字样，未发现新泄漏；PR body 未通过环境变量传入该扫描，已单独阅读。
- V4：`gh pr checks 690 -R SingularityKChen/harness-projects`，结果见锁定事实；`gh api repos/SingularityKChen/harness-projects/branches/main/protection/required_status_checks`，期望且实际仅 required `PR Fast Gate`。
- V5：`gh run view 45967349595 -R SingularityKChen/harness-projects --log --job 140399234256`。实际镜像 `win25-vs2026/20261123.321.1/AMD64`，阶段 1 admin=true；9 条新增 named tests 均通过；`set=native-git files=3 tests=31 skipped=0 todo=0`；另有 `private-data files=4 tests=88 skipped=0 todo=0` 与 `standard-user exit=0`，后者不证明移除在 standard-user 下运行。
- V6：`gh run view 45966072088 -R SingularityKChen/harness-projects --log --job 140394955268` 与 `gh run view 45966087462 -R SingularityKChen/harness-projects --log --job 140395005751`。真实负控归因见下表。两 scratch commit 的 parent 均为 `8b87432d`；`git diff 8b87432d a79d6ba2 -- tests packages scripts .github` 只有 integration README 文案差异，产品与被测技术树完全相同。

| 负控 | 变更 / killedBy | 实际结果 |
|---|---|---|
| NC-1 @ `1b907759` | T1 加 `assert.fail('windows-removal-executed')`；killedBy=T1 的该断言 | 原生 named test T1 失败，日志确有该 AssertionError；Windows Native 与 PR Fast Gate 红，Verify/Browser 绿 |
| NC-2 @ `2fb5c006` | 跳过隔离后 `(dev, ino)` 复核；killedBy=T4 `准入后被换成同 gitfile 替身时必须拒绝` | 原生 named test T4 失败且命中该 AssertionError；Windows Native、Verify、PR Fast Gate 红，Browser 绿 |

本轮复核已有原生负控，不新做本机产品变异、不写产品文件；未将旧 macOS ungated 变异摘要当作本轮实测。回滚仅撤销本记录的未提交修改。

## Validation and Acceptance

全部矩阵行完成判定。发现两项 P3，均具新增行、触发、影响、证据与修复方向；没有发现 P0/P1/P2。建议 review 事件为 APPROVE，待父任务统一提交；本轮没有外部写入。结论只覆盖锁定 head；远端变化须重新锁定。修复文档并整合提交后仍须按新 head 回读 checks、issue、线程与大小。

## Progress

- [x] 2026-12-01：读取仓库与方法约束，锁定初始工作树并先建风险矩阵。
- [x] 2026-12-01：完成六个改动文件、所有线程/评论/review（均空）、原生正控与负控日志、issue 验收和跟踪核对。
- [x] 2026-12-01：V1/V2/V3 通过；完成全矩阵初审，建议 APPROVE，两项 P3 留给统一处置。

## Surprises & Discoveries

- #138 的 body/comments 仍只有 #671 的人工处置，但 timeline 已有 #690 cross-reference；不能仅凭 comments 未更新误判 AC5 缺失。
- `Create review session` 失败的具体原因是端点返回 404；本轮没有把该失败概括为“全部 checks 绿”。
- T8 最终原生机制确实与设计前半部不同，技术证据成立，但旧设计未按仓库规则就地标注。

## Decision Log

- 2026-12-01 / 独立评审：初审只记录证据，review由协调者在完整矩阵后一次提交。后续本会话人类已点名授权#690、#699–#701由本会话修复、复评、归档、整合并rebase合并和清理；不覆盖Planning Status。
- 2026-12-01 / 独立评审：不新做产品变异。已有两次真实 hosted 负控有准确 killedBy，且最终技术树未变化，额外本机变异不能加强 Windows 特有结论。
- 2026-12-01 / 独立评审：按仓库严重度，R690-01/R690-02 为 P3 非阻塞；不把不属于本 PR 的既存 lane timeout 与 broader #680 验收扩大成 P1。

## Idempotence and Recovery

只读查询与测试可重复。测试 fixture 在临时目录自清理；不对现有用户工作树调用移除。若 head 改变，保留旧时点证据并重新评审当前 head。

## Interfaces and Dependencies

依赖本地 Node/pnpm/Git 与 GitHub 只读权限；开发账号 `SingularityKChen`、评审账号 `Singularity-AI-Bot`。本轮无外部写入。

## Outcomes & Retrospective

初审结论：APPROVE（两项 P3，未提交 review）。当前 Windows Server 2025 管理员、Git 2.56.1 files-backend 的显式移除及 reftable 拒绝证据完整；最窄本地回归与 lane 契约通过。用户工作树、规划状态、父项关闭和 R1 均未操作。

未验证项：本机无法独立执行 Windows OS 机制，证据来自已回读的 hosted immutable head；Windows 11 Desktop、安装版 Node、standard-user 移除、老 Git、非 NTFS 支持、同用户非协作内容竞态、Windows 崩溃残留演练依旧未资格。未重跑全量 verify/Browser，因为无产品改动、现有当前 head hosted 证据已通过，新增本地 focused 与契约足以判断本次 helper 迁移与接线。

## Bottom Change Note

- 2026-12-01：建立完整章节与 P0–P3 风险矩阵，作为逐文件评审前置记录。
- 2026-12-01 17:38 SGT：补全逐文件审查、原生正负控归因、当前 checks/线程/issue 读数、120+13 项本地验证与两项非阻塞 P3。

2026-12-01 SGT 修复批次：初审review `6128662721` 已用评审账号一次提交两项inline并APPROVE。两P3按原根因修正；源测试仅注释变化，产品与测试执行字节不变。独立复评和最终head回读尚待执行。

- 2026-12-01 SGT 独立复评：另一上下文复读父任务的修复，确认两P3消除、测试仅注释变化且无新增行为风险。最终发布仍取当前远端head/checks/threads与issue回读，不沿用初始head批准。
