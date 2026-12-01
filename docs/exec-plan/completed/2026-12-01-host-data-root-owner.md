# 同数据根 Host owner 与真实写生命周期 ExecPlan

> 状态：Completed（#706 前置能力在冻结产品 f6b7875b 上完成独立验收与平台证据；归档不表示已合并，#701 消费另审）
> 创建：2026-12-01，Asia/Singapore
> 范围：独立前置 PR 提供同 canonical 数据根单可写 Host、真实 raw 写退休屏障和 Host→Core 可撤销证明接口；#701 另行消费证明，不在本 PR 开启 pending 接管。
> 依据：`AGENTS.md`、`PLANS.md`、issue #682 AC1/AC3/AC5、[ADR-0017](../../adr/ADR-0017-host-data-root-owner.md)。本文件是前置能力的唯一控制计划，只有计划 owner 更新进度。

## Purpose / Big Picture

同一实际插件数据根只能有一个可写 Host。第二个 Host 在业务 SQLite、Core、scheduler 和 remote 发布前明确被拒；同一 Host 的多个客户端、多个项目及 A→B→A 切换继续工作。关闭操作仍可按已有期限返回，但原生会话、Git 或 HTTP 的真实写尚未结束时，根租约继续保留，不能让另一个 Host 进来发起重叠外部写。

Host 向当前 Core assembly 提供可撤销票据，证明根租约有效、旧 assembly 已退休、同根 raw 写已静止，且票据采样后没有写任务开始/结束造成 ABA。该证明不表示外部对象已存在；外部结果仍须按持久 intent 对账。前置 PR 自身以真实双 Host 拒绝、关闭期间保锁、raw settle 后可重开为闭环；#701 再把证明用于同 key pending 恢复。没有证明的直接 Core 默认不接管 pending。

## Context and Orientation

2026-12-01 方案编写时，检出 `fix/host-data-root-owner` 位于 `.worktrees/host-data-root-owner`，初始 `origin/main` 与 HEAD 都为 `df55029211cfe1dfa7774f0a2ce8503ae1509fe5`，工作树干净。实施前以 V0 回读，不把此观察值当永久基线。

“canonical 数据根”指真实文件系统中的插件目录身份，不是输入路径字符串、workspaceId 或当前页面。同一根的符号链接/大小写别名不得得到第二个 owner；现有路径规则拒绝的写法继续拒绝，不为别名增加安全豁免。“assembly”是 `createHostComposition` 为某个 workspace 构造的一代 Core/controller/provider；它的 generation 是 Host 内部请求围栏，与持久 `provisioningGeneration` 分工不同。“raw 写”指真正交给外部 Provider、宿主原生 session 服务或网络传输的调用 Promise；包装 Promise 因 stop/timeout 拒绝，不代表 raw 写结束。“退休”要求旧 assembly 不能再发起写，且已发出的 raw 写真实 settle；不是等待 31 秒。

当前机制与缺口：

- `apps/harness-plugin/src/host-composition.ts` 的 `serialize` 等待当前 assembly 的 leases；`dispose` 在有界 drain 后关业务 Storage，并释放 private lease。它只协调同一 composition，没有跨 Host owner 仲裁。
- `apps/harness-plugin/src/host-planning-lifetime.ts` 的 `wait` 可先拒绝 wrapper，真实 `run()` Promise 仍活；仅数 `pending` 或 `assembly.leases` 会过早释放权威。
- `apps/harness-plugin/src/host-session-adapter.ts` 的 `call` 又通过 lifetime.wait 包装原生 create/prompt；只追踪最外层 `startRun` 不足。composition 的 fetch 与 response.json 也经 io.wait，需追到真实叶子。
- `apps/harness-plugin/src/host-private-data.ts` 只隔离其它 uid，不排斥同 uid 受信 Host；Windows helper 的目录防替换句柄不是单 Host owner 锁。
- `packages/core/src/context.ts` 的 CoreDeps/CoreContext 尚无退休证明；`packages/capabilities/src/storage.ts` 只有 intent、generation 和短事务，没有“旧进程死亡”事实。业务库 transaction 不得跨 Provider I/O。
- #701 首审真实双 Host/同文件 SQLite 屏障已证明：活 gen1 的 createWorktree 未返回，新 CoreContext 的空 WeakMap 加租约年龄可让同 key 升到 gen2。一个外部对象不等于合法取代活 owner。#683 只拥有后继/跨 key，不豁免此例。

调查结果由本计划自包含记录，不要求实现者读取被忽略状态：Darwin / Node 26.13.1 / SQLite 3.54.1 的独立空锁库 `BEGIN EXCLUSIVE` 可排斥同进程第二 SQLite 连接、跨进程和同根别名；正常 close 或 SIGKILL 后可重取，业务库独立写不受阻。反例同样成立：持锁进程普通 open/close 同 inode 可释放 POSIX 锁，而 isTransaction 仍 true；rename 换 inode 可绕过路径名锁。该调查只证明 Darwin 候选，不是 Linux/Windows 或 Node 24 资格。原调查上下文在 `.worktrees/mmp-review-690-701-state/a701-sqlite-lock-feasibility.md`；仓库长期结论只以本计划与 ADR 为准。

## Design / Spec

### 已获裁定的方向与取舍

人类在本会话直接回复：**“采用你优化后的方案1”**。该裁定覆盖同 canonical 数据根单可写 Host、租约覆盖真实 raw 写生命周期、多项目/多客户端保留，以及前置独立 PR 先交付、#701 后消费。它不是产品人验、R1、Planning Status、关闭 #682/#191/#683 或删除数据的授权。本轮任务进一步限定只写计划/ADR，不执行产品实现、commit、push 或外部写入。

采纳的方案以 Host 为组合根，OS 协调只裁决本机根的写 owner；既有数据库 intent/generation 仍是唯一业务事实。按 execution context 的跨 Host 操作锁更灵活，但会扩散锁键、Storage/能力接口与所有消费者，非本次选择。更大的 WeakMap、PID/heartbeat、锁文件存在或租约年龄不能证明旧 owner 已退；对业务库持长期 SQLite 事务会阻塞本来正常的事务；增加“如何获知”业务状态列也被 #682 拒绝。

### A. 固定锁库与 fd 顺序

当前采用受信 canonical 根下唯一固定叶子 `host-owner.sqlite`，独立 SQLite 连接执行 `PRAGMA journal_mode=MEMORY` 并核对返回 `memory`，再保持 `BEGIN EXCLUSIVE`；MEMORY 仅是 rollback journal 的介质选择，DatabaseSync 必须打开真实磁盘固定路径，禁止用 `:memory:` 数据库或 JS flag 代替 OS 锁。不提交、不建表、不写业务页，锁库保持 0 字节且没有磁盘 journal/wal/shm。MEMORY 的 Darwin 对照、实际 Node 24.18.1 packed named case 与冻结产品 f6b7875b 的真实 Windows 普通用户 CI 均已有通过证据；资格只覆盖记录的 runtime/平台与用例，不外推。busy 立即结构化拒绝第二 Host，不无限同步等待；同进程第二连接由 SQLite 自己仲裁，不能在争用前用普通 fd 打开再关闭同一叶子。

原实现候选是在上述固定叶子保持空库、DELETE journal，不放业务表、PID、heartbeat 或 owner 行。 **Superseded by 本节当前 MEMORY 方案及 Decision Log 的媒介订正（2026-12-01）**：DELETE 与 exclusive locking_mode/ROLLBACK 都留下活动 journal，与原 sidecar 预检冲突；换成 MEMORY 不改变单根 authority、无业务状态或不提交的合同。

POSIX 顺序必须是：校验 private 根与锁叶子的 lstat 元数据 → SQLite 自己打开/创建固定锁库并取得 EXCLUSIVE → 打开身份 fd、fstat/ACL/owner/nlink=1/regular-file 校验并收紧 mode → 整个 lease 期间保留该 fd → 释放时先关 SQLite，再关身份 fd。锁叶子不存在时也不要先 raw open/create/close 再交 SQLite：同进程两个首次打开者之间存在“另一个已取锁、创建者随后 close”的掉锁窗口。锁文件不能进入通用 private-data file() 的 open/fstat/close 循环，不 unlink、不 rename、不 truncate/recreate；任何自动清理或备份扫描也不得打开关闭该叶子。

预检拒绝锁叶子的 symlink、hardlink、FIFO/device、异 owner 和不可接受权限；已有叶子必须 size=0，精确的 `host-owner.sqlite-journal`、`host-owner.sqlite-wal`、`host-owner.sqlite-shm` 必须不存在，否则在 SQLite 打开前拒绝，避免打开未知非空库或触发遗留锁库恢复。原“DELETE 合法持锁期间无 journal”的假设 **Superseded by 本节 MEMORY 方案及 Surprises & Discoveries 的 Batch 1 实测（2026-12-01）**；严格 sidecar 拒绝保留给当前无磁盘 journal 媒介，不按 512 字节猜合法 journal，不打开未知 sidecar。固定文件锁前只做不打开叶子的 lstat 元数据检查，取得后再用持有 fd 复核空文件身份。SQLite 不公开其内部 fd，不能把外部 fstat 说成对 SQLite fd 的原子绑定。保证依赖受信 private 根和所有合作代码不替换锁库；主动同 uid rename/close/tamper 不是本 PR 安全隔离承诺。合作代码检测到根或叶子身份异常时撤销证明、停止准入并保守留锁至安全清理，不能重建锁库后继续写。

Windows 复用 `prepareWindowsProjectData` 的固定文件 Ensure、NTFS/owner/DACL/nlink/reparse 和目录句柄，新增锁叶子的准备规则；这些句柄与 SQLite owner lease 分工不同。SQLite 的真实锁冲突、关闭及 TerminateProcess 后重取须在真实 Windows 执行。新增 helper 源文须继续满足现有长度/编码预算。预期竞争使用内部 `HostAuthorityError` 子类，安全 code 为 `data_root_in_use`、recoverable=true，固定文案要求关闭另一 Host 后重试；其它身份/存储拒绝沿用 `Host project data is unavailable`，不把驱动路径、SID 或原异常带到 wire，不新增业务 ProjectError 枚举或公开 wire 字段。

租约在业务 `createSqliteStorage`/migrate、Core、scheduler、业务诊断发布和 remote 注册之前有效。private 根的只读/元数据准入可先做；第二 Host 拒绝后不得初始化业务库、发起 Provider 写或发布 remote。POSIX 必须把“private 根准备”与现有“业务固定文件 open/fstat/close”拆开：完整 preparePrivateProjectData 不能先于 owner 争用，否则同进程失败的第二 Host 可先普通 close `workspace.sqlite`，影响第一个 Host 的业务 SQLite 锁。先做根级校验/创建并取得 owner lease，再做业务 DB/selection/log 的通用准备；不重复实现 ACL 判据，复用原 helper。

唯一准备接线为：`preparePrivateProjectData` 增加 Host 内部可选 acquireOwner(directory, signal) 回调；POSIX 在 privateDirectory 返回后、任何 file(dataPath) 前调用，owner 资源随 prepared 返回。Host composition 必须提供回调，没有它不能发布可写 Host。旧的低层元数据准备调用不传回调时仅保留准备用途与返回兼容，不被视为可写 Host 准入。Windows 使用同一个 helper 的两阶段握手：校验根并 Ensure 固定 owner 文件后发 root-ready；JS 取得 SQLite owner 后再发 prepare-data，helper 才 Ensure 业务 DB/log/selection。旧低层调用自动顺序完成两阶段，不开第二 helper、不重复一套 ACL 判据。原有 catch 必须保留安全的 HostAuthorityError/data_root_in_use 分类，而不是洗成驱动异常或吞掉竞争理由。启动失败按反序回收：owner 先按 SQLite→身份 fd 释放，再释放 helper/根；没有 raw 写时立即回收，有 raw 写时沿 B 的延后释放规则处理。

### B. 根范围真实写退休屏障

每个 owner 有一个根范围 raw tracker，跨所有 assembly 共用。使用 Host 局部 `AsyncLocalStorage` 给“当前由明确写方法发起的调用链”标记归属；这是调用调度元数据，不是 owner 活性或数据库业务状态。Provider wrap 在明确只读方法之外进入写 scope，未识别方法保守按写。raw 只读分类集中在 Host 一处并按现有 port 表面审查，不为 HTTP 或每个 Provider 再造第二套业务能力权威；现有 Planning READS 的 deadline 集合独立保持原范围，不能因扩充 raw 只读分类而顺带改变哪些读取受 30 秒超时。

所有 `createPlanningLifetime`（包括根 io 和每代 lifetime）共享同一个 raw run hook。`wait` 真正执行 `run()` 时，在写 scope 中先登记任务/推进 write epoch，再直接保留 run 返回的真实 Promise；只有它真实 fulfilled/rejected 才退登记。同步 throw 也恰好退一次。外层 wait、超时或 signal 的早拒绝只能结束 wrapper，不能退叶子任务。这样 session adapter 已有 wait(method.apply)、composition fetch 与 response.json 的 io.wait 都被覆盖；若调查发现任一写叶子绕过 wait，必须在原 Host 适配点补同根 hook，不改外部 Provider ABI。

普通只读 watch 和现有 reconcile 的 iterator.next/return 不扣住 owner；现有 reconcile 按能力契约是只读，不给其长生命周期加永久写 lease。未来带潜在副作用的 iterator 才需追踪真实 next/return Promise，而不是把 IteratorClose 的 best-effort 误写为已完成。迭代器与动态服务若缺少可证明的只读分类，宁可让恢复暂不可用，也不释放仍可能发生写的任务。

`stop` 立即撤销票据、拒绝新命令和新的 raw 写，保留原 remote 撤回与有界 dispose SLA。`dispose` 可在现有绝对期限内返回并关闭安全可关闭的业务 Storage，但不得因此 close owner DB、身份 fd 或 Windows 根目录 helper。它们由保留强引用的最终清理 continuation 和进程级 resource-retention Set 持有，直到所有已登记 raw 写真实 settle；完成安全释放后才从 Set 删除。该 Set 只防止 DatabaseSync 的 GC 清理提前 close，不参与 owner/死亡判断。晚值不能再次 checkpoint、prompt、回写已关闭 Storage 或新发请求。若 raw 永不合作，该存活进程持续持锁，第二 Host 继续拒绝；不加新超时强制“证明死亡”。release 幂等，只发生一次，晚拒绝始终被消费。正常 idle 的 dispose 等待实际清理完成，只有原有 deadline 到达时才先返回。

硬进程退出时 OS 会释放本进程锁，但不证明其 Git 子进程/远端副作用已终止。前置能力不承诺外部 exactly-once，也不自动恢复 pending。真实 held Git 子进程 + 主 Host 硬退出须保留未决 intent；后续 #701 必须使用原精确目标对账/冲突复用，不能因新 Host 取锁就把外部结果报 Saved。

### C. Host→Core 最小接口与撤销语义

在 `packages/core/src/context.ts` 导出并透传以下组合接口，不进 Provider/Storage ABI 或 wire：

    export interface PendingGitRecoveryTicket { isCurrent(): boolean }
    export interface PendingGitRecovery { capture(): PendingGitRecoveryTicket | undefined }
    // CoreDeps 与 CoreContext 各增加：
    readonly pendingGitRecovery?: PendingGitRecovery

Host 给每个 assembly 注入不同闭包，闭包持有同一根 owner。capture 只有在 OS lease 仍受控、Host 未 stop、该 assembly 是当前已激活代、旧 assembly 已失去写准入且同根所有 raw 写为零时才返回票据。候选 assembly 构造期间不能提前签票。票据捕获 owner/assembly 与 write epoch；isCurrent 同步重新检查上述条件和 epoch 相等，任何 raw 写的开始/结束、换代、stop、身份异常或 release 都撤销旧票，防止“采样后写开始又结束”的 ABA。检查不得做网络/Provider I/O 或开关锁叶子的 fd。

同一 Host 取得 profile 根锁，不代表新 Core 已证明旧 raw owner 退休。普通重组仍使用已有 drain/lifetime 栅栏；即使 wrapper 已排空，raw tracker 仍有任务就不能签票。保守采用全根 veto，另一项目的在途写也可暂时阻止 pending 恢复，不新增 context 级活性表。

前置 PR 只增加可选接口和 Host 正确 issuer，保持基线 pending 恢复行为；不修改 start-work 的接管谓词，不把任何 boolean 注入夹具当批准。context 的可选字段按 exactOptionalPropertyTypes 省略 undefined，现有 index 的 export * 已可转出类型，不新增第二类型入口。#701 的计划负责消费：pending 恢复无票/票失效一律 fail closed；探测后、认领事务内、提交前复核同一票据，并继续复核 attempt/context/generation/请求/binding，activeOwners 仅额外否决。capture/isCurrent 抛错或返回不合法结构都按无证明处理；若认领已经改写行而在提交前发现失效，必须在 transaction callback 内抛出私有失效信号触发整笔 rollback，再在事务外保守回放，不能 return replay 却提交已写 generation/intent。已结算 unknown 的原有行为不得被无关证明接口误改。此处承认 CoreDeps 的导出类型增量，不宣称零接口变化。

### 可观察不变量

I1：同 canonical 根不会同时发布两个可写 Host；不同根可并行。I2：根锁先于业务准入，且不靠时间/PID/文件存在。I3：raw 写未结束时 wrapper/dispose 完成不释放锁。I4：proof 同时约束当前 assembly、退休、raw idle、epoch；profile 锁单独不授权。I5：前置 PR 不启用 pending 接管、不改业务 schema/收据或发起模型。I6：Host 多 peer、多项目仍成立，普通读/watch 不成为永久 lease。I7：不弱化原拒绝/回包围栏/生命周期安全断言。I8：平台证据按真实 OS/Node 记录，macOS 不替代 Windows。

## Global Constraints

初始计划阶段的唯一写集合：本文件、`docs/adr/ADR-0017-host-data-root-owner.md`、`docs/adr/README.md`、`docs/README.md` 的必要索引。原“禁止产品实现、测试文件新增与依赖安装”约束 **Superseded by Decision Log 的 #706 实施 Gate（2026-12-01）**：Host/Core owner 可按下述各自文件边界实施；文档 owner 仍不写产品、不执行 Git mutation 或外部写入。跨批历史事实的维护另允许 `docs/review/2026-12-01-pr690-pr701-mmp-review.md`，不在该文件复制完整测试账本。

前置 PR 当前允许集合：新增 `apps/harness-plugin/src/host-owner-lease.ts`；修改 `apps/harness-plugin/src/{host-private-data,host-private-windows,host-composition,host-planning-lifetime}.ts`；仅在统一 hook 仍漏真实叶子时修改 `apps/harness-plugin/src/host-session-adapter.ts`；`packages/core/src/context.ts`；新增 `tests/integration/harness-plugin-host-owner.test.js`；修改 `tests/integration/{harness-plugin-host-lifetime,harness-plugin-runtime-access,harness-plugin-private-data,harness-plugin-windows-private-data,harness-plugin-artifact,harness-plugin-host-github-catalog}.test.js` 与 `tests/integration/harness-plugin-windows-fixture.js`；必要的 `tests/contract/host-node-types.test.js` 或包边界现有断言；本轮文档集合及本 PR 自己的 `docs/review/pr-706-mmp-review.md`；归档同步允许 `docs/review/README.md` 的必要跨批索引摘要与 `docs/project-management/merge-queue.md` 的 #706→#701 队列项。其中 harness-plugin-private-data 的许可只覆盖既有 fake Windows helper 两阶段握手迁移，不放宽原安全/清理断言。不改 `packages/core/src/start-work.ts`、Git provisioning、SQL/Storage schema、能力域 port、public wire、SETS/workflow、依赖/锁文件或 Host peer 支持线。新增路径在本计划明确后才能实施，不能静默扩写。

职责：本 agent 是计划/ADR 唯一写 owner；Host owner 只修改 apps 与其 Host 测试，Core owner 只修改 context 类型透传与该接口的窄契约。两者回报本计划 owner 更新 Progress/Decision，不能并行编辑本计划。#701 另有自己的工作树和控制计划，负责原 intent 的 F1 以及 proof 消费的 F2。

预算是设计估计而非测量：锁模块 100–135、private/Windows 45–75、raw/生命周期接线 140–210、Core 接口 15–25、新反例测试 210–290、既有安全测试迁移 40–60，合计约 550–795 技术增删。目标 ≤800，仓库硬帽 1000；文档目标 ≤1300、硬帽 1500。实际 size 输出超过目标即重估/裁剪重复夹具或按独立闭环拆分；不能删除锁/raw/native 反例凑数，也不把超额作为既有裁定默认授权。

不更改根数据库世代、备份数据、Planning Status/阻塞关系或 R1。OS 锁是 Host 本地仲裁，不写业务 owner 第二事实源；持久 intent 与 generation 仍由 Core/Storage 既有事务拥有。

## Plan of Work

### Batch 0 · 设计读回与接口锁定（当前批）

最小闭环是自包含计划、ADR 和独立 builder readback；先明确父任务给出的写边界与已获人类方向，不重复询问已裁定选项。主文件为本计划与 ADR。计划完成后立即通知父任务、Host owner 和 Core owner；他们只能在父任务明确放行后进入产品实施。回滚为撤销本轮未提交文档，不更改产品。

V0 在检出 `fix/host-data-root-owner` 的工作树根运行：

    git rev-parse HEAD origin/main
    git status --short --branch
    pnpm test:file tests/contract/plan-facts-consistency.test.js
    git diff --check

期望：记录实际 base/head；初稿阶段只有 Global Constraints 的计划文件变化，实施 gate 后则按当前允许集合检查；文档契约通过、无空白错误。初次无依赖时只执行可用文档/路径检查，记录失败；父任务随后已按授权执行 `pnpm install --frozen-lockfile` 并回到 V0 验证，避免工作区包误解析到其它检出。

### Batch 1 · 固定 OS lease 与真实进程门

实施放行后先写真实跨进程争用反例，再实现 owner 模块/private 接线；主文件为 owner-lease 与新 Host owner 集成套件。至少证明：同根进程二拒绝、同进程 SQLite 连接二失败不掉锁、同时首次创建不掉锁、别名不能双取、不同根独立、正常/失败启动释放、硬退出释放、锁文件身份拒绝、业务 SQLite 可独立提交。加一个“普通 fd close 会掉锁”的机制负控说明为何 fd 只能取锁后打开并保留；生产测试必须证明第二 Host 拒绝不会触碰该 raw fd 路径。另在第一个 Host 的业务 SQLite 事务持锁期间启动同进程第二 Host，验证拒绝没有先打开关闭业务 inode、业务事务锁与受保护写仍完整。

V1：

    pnpm test:file --test-name-pattern='Host owner:' tests/integration/harness-plugin-host-owner.test.js

期望新增 named cases 在实现前对第二 Host/释放顺序红，实现后全部通过，真实 child process 提供 entered/release 屏障；只比较失败类别、保护对象与可重取结果，不解析本地化错误文本。所有临时根、进程和 fd 有 finally 清理，失败也能定位持有者；不在测试失败时 unlink 正在使用的锁库。回滚本批代码，不清理真实 profile 的 owner 文件。

### Batch 2 · raw 叶子退休与 assembly 票据

主文件为 lifetime/composition 的共享根 tracker 和 context 接口。把 hook 接入真正 raw run，覆盖原生 create/prompt、HTTP 发送及 body；复用现有 stop 与有界退出，不新建通用任务平台。先用真实底层 barrier 证明 wrapper 已结束但 raw 仍活，第二 Host 仍拒绝，raw settle 后才重开；同时证明票据在写开始又结束后失效、retire/stop 后失效、旧 assembly 无票，而当前 idle assembly 能签票。

V2：

    pnpm test:file tests/integration/harness-plugin-host-lifetime.test.js tests/integration/harness-plugin-host-owner.test.js
    pnpm typecheck
    pnpm run boundaries

期望底层 create 被挂起时 dispose 在既有 SLA 内返回，native prompt 不因迟到 create 新发；独立 raw prompt/fetch/body 晚返回时也同样保锁，checkpoint 不写已关库。票据捕获前/后、事务等待期间的根写变化均被否决。Core 仅透传可选字段，不启用 pending 恢复；无 proof 的基线命令行为保持。回滚 context 与 Host 接线，不保留半实现的“锁有效即许可”兼容支路。

### Batch 3 · 既有安全场景迁移与真实平台/安装件

原 runtime-access 的三个双可写 Host case 不能直接删除：将同源拒绝/脱敏/返回围栏保留在一个 Host 多 peer 或底层 SQLite 并发 writer 层，另加正式双 Host 启动拒绝。保留多项目、双 peer、正常重开和业务 SQLite 多句柄的原有断言。把原 lifecycle 在 raw 返回前重开成功的预期改为重开拒绝，释放 raw 后再验证成功，不去掉原来的迟到 prompt/checkpoint 安全断言。

V3：

    pnpm test:file tests/integration/harness-plugin-runtime-access.test.js tests/integration/harness-plugin-host-recomposition.test.js tests/integration/harness-plugin-host-switch.test.js tests/integration/harness-plugin-multiproject-matrix.test.js tests/integration/harness-plugin-multiproject-execution.test.js

V4 在真实 Windows 的既有 CI `private-data` 标准用户阶段执行，参数与管理员预置沿用 `.github/workflows/ci.yml` 的唯一入口，在既有 suite 文件追加，不更改 SETS。发布当前提交后，在本检出根只读回该提交的真实 native job：

    HP_OWNER_SHA=$(git rev-parse HEAD)
    HP_WINDOWS_RUN=$(gh run list -R SingularityKChen/harness-projects --workflow CI --branch fix/host-data-root-owner --limit 10 --json databaseId,headSha --jq ".[] | select(.headSha == \"$HP_OWNER_SHA\") | .databaseId" | head -1)
    test -n "$HP_WINDOWS_RUN" || exit 1
    HP_WINDOWS_JOB=$(gh run view "$HP_WINDOWS_RUN" -R SingularityKChen/harness-projects --json jobs --jq '.jobs[] | select(.name | startswith("Windows Native")) | .databaseId')
    test -n "$HP_WINDOWS_JOB" || exit 1
    gh run view "$HP_WINDOWS_RUN" -R SingularityKChen/harness-projects --log --job "$HP_WINDOWS_JOB"

期望原生新 `Host owner:` 用例真实执行、零额外 skip，管理员预置与普通用户阶段不混写身份；NTFS/ACL/share、独立进程冲突、TerminateProcess 后重取及 Windows helper 释放顺序成立。日志须出现新 named tests 与真实 set marker；macOS 条件跳过不算通过。没有该 head 的 completed job 则记录未验证，不能拿其它 run 或省略外来 fixture 的命令补绿。

V5（source 模式 Node 26 构建并测试，另由实际 Node 24.18.1 启动 packed JS 子进程）：

    pnpm test:file tests/integration/harness-plugin-artifact.test.js tests/contract/host-node-types.test.js
    pnpm --filter @harness-projects/app-harness-plugin pack:plugin
    export HP_HOST_NODE="$(npx --yes --package=node@24.18.1 node -p 'process.execPath')"
    "$HP_HOST_NODE" --version
    pnpm test:file --test-name-pattern='packed Host owner lease' tests/integration/harness-plugin-artifact.test.js

artifact 套件新增上述 named case，由 HP_HOST_NODE（缺省 process.execPath）只启动已构建安装件，不拿 Node 24 跑整个 source workspace；证明 packed apply 对同根二次启动拒绝、正常释放后重开，实际 Node 版本与现有 HOST_NODE_VERSION 一致。若无法取得该 runtime，记明确缺口而不是改用 Node 26 冒充。保持 node22 语法 target、24.18.1 API ceiling；新 SQLite/async_hooks 使用须通过类型与真实 packed 运行，不借升级 @types/peer 放行。

回滚保持“先停止两个新版本 Host、确认 raw settle，再恢复前一包”的顺序；保留固定锁文件，不用删锁让测试或旧包继续。先前支持多个可写 Host 的旧版本本身没有此合同，回滚时必须停止所有 Host，不能与新 owner 混跑。

### Batch 4 · 独立复评、交付与 #701 接合

主控仍是本文件。实施者回报实际 diff/预算、named tests、平台/runtime和失败清理证据；独立评审验证 I1–I8 与反例，不以“全绿”代替 raw 生命周期因果证明。使用现有 `scripts/review-mutate.mjs` 对关键归因做有界负控：提前 release、漏底层 run hook、忽略 epoch 各应被对应保护结果杀死；没有固定变异配额，任何变异完整还原。

V6：

    pnpm verify
    node scripts/workflow-check.mjs
    node scripts/rule-checks.mjs disclosure origin/main
    node scripts/rule-checks.mjs size origin/main
    git diff --check origin/main...HEAD

这些发布面/体量检查只对已整理提交有效，本轮文档阶段不运行 Git mutation 来凑证据。独立 PR 的同仓 issue 关联由父任务机械回读决定，以 Refs #682 保留父项；本前置能力不关闭 #682/#191/#683。最终 push 后由父任务回读实际 head/base/checks/threads，再按用户明确范围交付；本 agent 不执行外部写入。验收通过后按仓库顺序先归档计划/索引，再整合提交并准备合并。回滚必须连同 Host 与可选接口一起回退，不留下只发行 ticket 却不持 lease 的树。

前置 PR 合入或形成经独立复评的依赖 base 后，#701 才消费本计划接口。其计划继续拥有 pending 命令证明检查、真实 F2 同 key barrier、迟到 owner、硬退出加仍活 Git 子进程、原 intent 精确目标和 F1 二次崩溃矩阵；不得因前置 PR 通过而关闭这些验收。

## Validation and Acceptance

本前置能力完成须有 V1 的真实互斥/硬退出/安全文件反例，V2 的 raw 叶子与 wrapper 分离及票据撤销，V3 的多项目/多 peer 与原拒绝安全回归，V4 的原生 Windows资格，V5 的真实 packed Node 24，V6 的当前提交检查和独立复评。每个结果记录工作树分支/当前 head、OS/Node/SQLite、命令、named case 与 fail/pass/skip；不把旧探针或其它 PR 的绿移到新树。

前置验收不要求 #701 已恢复 pending；其本身必须在基线安全地拒绝第二 Host，并保留无 proof 的 pending 行。#701 的消费验证须另外证明：活旧 raw 写时无新 generation/无新写；退休证明有效后才按原 intent 读取；票据探测后失效时认领零写；直接 Core 无证明维持 pending。技术债务边界是同 uid 主动篡改、长期不合作 raw 导致拒绝、硬死后外部子进程/远端效果仍须对账；这些是明确边界，不得用它们掩盖合作 Host 的掉锁或重复接管。

### 最终工程证据与归档判定（2026-12-01 SGT）

执行上下文为 `fix/host-data-root-owner`，冻结产品 head `f6b7875b7d961b80abbc108b13b29f9e0e7d196a`、base `main@33ea5e268eefc915e2b97f674a31772876cf3f04`；五个产品模块 blob 与已独立审读的 `28c6ef3f` 逐字相同，后继只迁移必要旧夹具。V1–V6 的完整命令与精确归因保存在 [PR #706 独立评审](../../review/pr-706-mmp-review.md)，本节保留本计划完成所需的最小证据，不复制整套测试台账。

旧候选本地完整验证暴露九个旧清单/协议预期失败：八个 synthetic Windows helper 首握手，以及一个固定文件扫描清单；Linux 另暴露 C12 未 await dispose 导致 data_root_in_use。旧 run `46639876316` 的 Windows 新 owner named case 已通过，但八个旧 synthetic 失败使完整 lane 失败。后继仅更新 owner 文件扫描、两阶段握手和 await dispose，原凭据全字节扫描、拒绝、脱敏、迟到响应及有界关闭断言保留；独立迁移窄集 12/12。旧失败不被删除或改记为通过，最终资格来自后继 head。

最终完整 `pnpm verify`（父任务实际回报并由独立评审回读）：契约 1677 通过、集成 2454 通过/44 平台条件 skip/0 fail、E2E 226 通过；source 平台 skip 不冒充 native 通过。独立实际 `v24.18.1` 子进程加载 packed JS 的 named case 1/1、零 skip；Core/Host 边界和现有 workflow 门保持。

同 head 真实 CI run `46640927801` 的 Verify、Browser、Windows Native、PR Fast Gate 及相关发布检查均 success。Windows job `142619563707` 自证普通用户 `admin=false/adminMember=false`、Node `v26.14.0`，`Host owner: native Windows fixed-file privacy, cross-process exclusion and TerminateProcess release` PASS；marker 为 `private-data files=4 tests=93 skipped=0 todo=0` 与 `native-git files=3 tests=31 skipped=0 todo=0`。这是当前 native Server 合同，不是 Win11 Desktop、任意 Node 或 R1 接受。

四项最终变异由 `scripts/review-mutate.mjs` 执行，退出 0、baseline/restoration 均绿：OWNER-M1 提前 release 被 wrapper-abort 保锁杀死；OWNER-M2 漏内层 wait 被真正 create/HTTP 叶子保锁杀死；OWNER-M3 忽略 epoch 被 ABA 断言杀死；OWNER-M4 owner 前开关业务 fd 被真实业务事务跨进程锁断言杀死。每项精确 killedBy 与 blob 还原已由独立评审审计，不把“失败任意测试”当因果证明。

完整 P0/P1/P2/P3 矩阵无已确认缺陷；评审账号对冻结 head 的初始 APPROVE 为 `6130932992`（父任务回报）。#706 保持 Refs #682；PR body 原否定关闭句被 GitHub parser 当成关闭引用，父任务已改成 remain open 文案并回读 `closingIssuesReferences=[]`，#682/#191/#683 保持 OPEN。归档后新增文档会改变 PR head，父任务必须在整理与最终 push 后重新锁定该 head/base、checks、reviews/threads、issue 关联和规模，不能把本段旧 head 的批准当作最终状态；本文件不预写 merge 成功。

## Progress

- [x] 2026-12-01 SGT：核对新工作树干净、基线与 ADR-0001–0016，读取 #701 authority 调查及 Host/raw 源码。
- [x] 2026-12-01 SGT：记录人类方案 1 裁定与前置/消费两 PR 边界；与 Host/Core owner 对齐 capture/isCurrent、raw epoch 和默认保守语义。
- [x] 2026-12-01 SGT / Batch 0：Host 与 Core builder 最终只读 readback 均 PASS，阻塞架构缺口为零；已吸收准备 phase、空锁库、raw/Planning 分类及事务撤销细节。V0 重跑文档契约 3/3、零 skip，diff-check 通过。首次依赖缺失是父 setup 前的历史失败，不移作产品证据。
- [x] 2026-12-01 SGT：父任务建立 Draft PR #706（Refs #682）并回读，原生栈编号 #707 连接 #706 前置→#701 消费；放行 Host 单元测试/实现与 foundation context 类型小批。原消费者等待条件已被后续 Core 消费 Gate 替代，实施顺序仍先前置能力、再消费与真实 Host 接合。
- [x] 2026-12-01 SGT / Batch 1：真实双 composition 先 RED 为旧实现未拒绝第二 Host；MEMORY 与准备两阶段落地后 OS/身份/进程/业务锁反例通过，冻结产品的独立评审再次确认对应保护结果。
- [x] 2026-12-01 SGT / Batch 2：raw 叶子晚于 wrapper 的 native create/checkpoint/prompt、HTTP fetch/body、票据 epoch/停止、GC 与只读 watch 保护先 RED 后 GREEN；四项因果变异全部 KILLED 且源码逐字还原。Core 仅透传接口，未在本 PR 启用 pending 策略。
- [x] 2026-12-01 SGT / Batch 3：旧双 Host 安全场景迁移、多项目/多 peer 回归、fake helper 两阶段清理通过；独立 packed Node 24.18.1 named case 通过；真实 Windows 普通用户 named case 和 private-data 零 skip marker 通过。
- [x] 2026-12-01 SGT / Core owner 与父任务回报：上层 #701 Core 消费候选 checkpoint 已准备，独立于本前置验收；实际 Host 接合及 F2 关闭仍由其自己的控制计划承担，不从 #706 通过推导。
- [x] 2026-12-01 SGT / Batch 4 的工程验收与归档：冻结产品 f6b7875b 全矩阵独立评审无 P0/P1/P2/P3，父任务已提交评审账号 APPROVE `6130932992`；当前产品 CI 与完整 verify 通过。依据本次明确归档 gate 将计划移至 completed，更新直接链接/索引/队列；最终文档整理提交、push 后的实际 head/checks/readback/rebase merge 由父任务继续，不预写成功。

## Surprises & Discoveries

- 2026-12-01：SQLite `isTransaction=true` 与实际 POSIX 锁存在可以分离；普通同 inode fd close 和 rename 新 inode 的两个实证反例使“通用 file() 准备后随手 close”不可用。生产流程采用先取锁、后持 fd、SQLite 先关的顺序；首次创建也不能存在 raw create/close 窗口。
- 2026-12-01：同进程第二 Host 完整执行现有 private-data 准备还会普通 open/close 业务库 inode；不能只把 owner 文件排除出该循环，owner 争用也必须前置到业务固定文件准备之前，否则业务 SQLite 锁仍可能被释放。Batch 1 增加实际业务事务持锁反例。
- 2026-12-01：最外层 Provider Promise 不足。session adapter 还有内层 wait，composition 的 io.wait 又包 fetch/body；已被取消的内层 wrapper 可以让外层先 settle。统一 raw run hook 必须覆盖真实叶子，ALS 只传写调用归属，不作为退休证据。
- 2026-12-01：现有三个 runtime-access case 使用同根双可写 Host；这不是删除拒绝/脱敏断言的理由，应移动竞争写者层级并保留原保护结果。
- 2026-12-01：ADR-0016 只处理 durable generation fencing，仍明确不保证外部唯一性；本合同补充 Host owner 与 pending 恢复证明，不把该旧 ADR 的 Proposed 状态或全体结论自动改为 Accepted。
- 2026-12-01：通用 ExecPlan lint 要求 Concrete Steps/Artifacts and Notes，和本仓库 PLANS.md 的固定 13 章节不一致；以仓库规范为准做完整章节/路径语义检查，不能为工具模板新增重复控制面。文档契约的实际尝试先被本检出依赖缺失拒绝，实施放行后的 V0 要重跑。
- 2026-12-01 / Batch 1 Host owner 实测回报：Node 26.13.1 / Darwin / SQLite 3.54.1 对全新 0 字节锁库执行 PRAGMA journal_mode=DELETE、BEGIN EXCLUSIVE 后出现 512 字节 owner-journal，DB 仍为 0 字节，close 后 journal 删除。connection locking_mode=EXCLUSIVE 加 BEGIN/ROLLBACK 虽保持 busy，journal 仍保留到 close，故该候选已否决。MEMORY journal + BEGIN EXCLUSIVE 的完整窄对照保持 DB=0/无 sidecar，同进程第二 SQLite 连接关闭后及跨进程/别名仍 busy；正常 close/SIGKILL 后重取、业务库独立、身份 fd 正确关闭顺序均成立，三轮争用结果一致。普通 raw fd close 掉锁及 rename 新 inode 绕过仍成立，故 fd/受信根边界不放宽。运行态结果在 `.superpowers/owner-memory-probe-results.json`；Node 24 仅按 packed JS 验证、Windows 仍待真实资格，不记 Batch 1 整体完成。 **本行当时未完成的平台状态 Superseded by Validation and Acceptance 的最终证据（2026-12-01）**：后继 Node24 packed 与真实 Windows 已通过，探针原值与失败反例保留。
- 2026-12-01 / Batch 2 Host owner 实测回报：先只改测试时，native create/checkpoint-deadline/prompt 与 HTTP fetch/body 的真实底层屏障均因旧 dispose 过早放锁而 Missing expected rejection；票据用例因缺 capture 断言 RED。接入根 ALS raw run hook、所有 assembly/io、真实 Promise 计数/epoch 与 retention Set 后相应保护结果 GREEN；adapter 原有 wait 已覆盖真实叶子，未修改 adapter。后续本地 GC、只读 watch/reconcile 与锁身份撤销保护也通过。现有 Planning READS 的期限集合未改，READ_ONLY 只分类 raw scope；这些是当前未提交实现树的本地证据，不代替 Node 24、原生 Windows、CI 或独立复评。 **当时未提交/未资格状态 Superseded by Validation and Acceptance 的冻结产品最终证据（2026-12-01）**，不改原 RED 的因果事实。

## Decision Log

- 2026-12-01 / 人类：原话 **“采用你优化后的方案1”**。Rationale：采用单 canonical 根单可写 Host、真实 raw 生命周期、保留多项目/多客户端，先独立前置能力 PR 再由 #701 消费；不再为该已裁定方向重复提问。
- 2026-12-01 / 计划 owner：ADR-0017 记录已采纳的 authority 合同；SQLite 空锁库是明确的实现候选，须经真实平台与 fd 反例门，不把 Darwin 探针当全面资格。Rationale：无需业务表或新 native 框架，且暴露并约束掉锁条件。
- 2026-12-01 / 计划 owner 与 Host/Core owner：选 `pendingGitRecovery.capture()` 与同步 `ticket.isCurrent()`；Host 局部 ALS+统一 raw hook、根范围 epoch。Rationale：最小可撤销组合契约可覆盖探测/事务等待 ABA，既不把 OS实现塞进 Core，也不把布尔 flag 当证明。
- 2026-12-01 / 父任务：当前阶段仅允许计划/必要 ADR；实施者必须等父任务明确放行。 **Superseded by 本节 #706 实施 Gate（2026-12-01）**：仅对应获准 Host/Core 合同小批开始实施，消费者另门。本计划 owner 唯一更新本文件，避免多人改写 Progress；代码职责见 Global Constraints。
- 2026-12-01 / 父任务：本前置与 #701 继续关联 #682，不重复创建广义 #304/#420/#421/#554 问题，不扩展为完整模型或 Planning 恢复；实际写方法分类必须避免把普通 Planning HTTP 读当写，不能重新制造 #702 的读阻塞。
- 2026-12-01 / 父任务与 builder readback：父任务已完成新检出的依赖 setup，允许重跑 V0；产品代码仍等 draft PR 建立后的明确 gate。 **Superseded by 本节 #706 实施 Gate（2026-12-01）**：Draft 已建立，指定单元获准实施。采纳根准备→内部 acquireOwner→业务文件的唯一 phase 接线，Windows 复用单 helper 的 root-ready/prepare-data 握手。Rationale：阻止同进程竞争者关闭业务 inode 掉锁，同时不复制 private ACL 机制。
- 2026-12-01 / Host builder 最终读回：Verdict=pass（phase 拆分后无阻塞缺口）；补固定锁库 size=0/无 sidecar 预检，以及 raw 分类不改变既有 Planning deadline/reconcile 只读语义。Rationale：避免无意恢复未知锁库或重新引入读阻塞。
- 2026-12-01 / Core builder 最终读回：Verdict=pass，零阻塞缺口；补票据异常按无证明、提交前撤销必须抛私有信号 rollback 的消费者要求。Rationale：不能用 replay 返回值提交已经改过的 owner 事实；接口只在 context 条件透传，现有 index 自动导出。
- 2026-12-01 / 父任务 #706 实施 Gate：Draft PR #706 已创建并回读，观察时 base `main@33ea5e268eefc915e2b97f674a31772876cf3f04`、head `38e2ce3860ac107ab4dc81204bdea71178778f25`，Refs #682，标签 kind:fix 与 apps/core/tests；#706→#701 通过服务端 link 接成原生栈编号 #707。Host owner 获准单元测试/实现，Core owner 获准 foundation context 类型/透传小批；原 #701 消费仍等父任务再放行。 **该消费等待条件 Superseded by 本节后续 Core 消费 Gate（2026-12-01）**。Rationale：两个可独立验收/回滚的闭环按依赖顺序交付，V0 与依赖 setup 已通过，不再询问已批准方案。
- 2026-12-01 / 父任务 Git 协调：当前 gh stack CLI 不能在两个 worktree 共享本地 catalog，已放弃该仅本地目录；实际 Git 操作在各自 owner 工作树，原生 link 用服务端 API 管理，不升级工具。文档 owner 不替父任务操作 Git，也不把原生工程栈写成 Planning blocked-by/blocking。
- 2026-12-01 / 计划 owner 依据 Host owner 实测订正媒介：采用 MEMORY journal 的固定 0 字节空锁库与 BEGIN EXCLUSIVE，替代 DELETE 及失败的 locking_mode/ROLLBACK 候选；严格 sidecar 拒绝、先锁后 fd、raw 生命周期与全部 authority 边界不变。Rationale：真实 Darwin 重复对照已证明无磁盘 journal 且互斥/释放成立，不通过容忍未知 journal 掩盖原假设错误；平台/runtime 门仍未完成。
- 2026-12-01 / 父任务后续 Core 消费 Gate：父任务已本地提交 context 合同 `ce7bcab2` 并使上层 rebase 到该合同（观察值 `a1c842fd`），允许 #701 先做 Core 消费窄批；实际 Host/原生证据等前置完整代码接合。#706/#701 均 Draft，原生栈 #707 保持；原 F1 线程已 resolve，F2 仍 REQUEST_CHANGES，不能从 gate 或本地提交推导已修复。父任务同时确认 MEMORY 是真实磁盘空协调库的 rollback 媒介订正，不变更已采纳单写 Host 合同，无需重复向人类提问。

- 2026-12-01 / 父任务必要夹具迁移：允许 Host owner 同步 `tests/integration/harness-plugin-private-data.test.js` 中既有 fake Windows helper 的两阶段握手，保留原拒绝与清理断言。Rationale：这是既有安全回归对新准备协议的必要适配，不增加产品范围；计划 owner 休止期间由父任务串行补充此文件清单，后续仍交还原文档 owner。
- 2026-12-01 / 文档 owner 恢复职责：已回读父任务串行补充的允许集合，后续计划/ADR/索引与跨批记录重新由同一 owner 维护。实际 Host 单元/类型检查进度只按实现者或父任务实测回报更新；Windows named、Node 24 packed、freeze、CI 和独立复评未齐备前不归档。
- 2026-12-01 / 后续实际回报：Node 24.18.1 packed named case、fake helper 协议和余下 Host 多项目回归已通过，替代此前 Node24/该回归“仍待”状态。当前最终 review-mutate 负控由实现者在其源文件上临时执行并自动还原；该窗口内文档 owner 不依赖产品源运行测试或提交，未收到还原/freeze、Windows CI 和独立复评前不归档。
- 2026-12-01 / 父任务 checkpoint 顺序：上层 Core 消费候选本地 checkpoint `75798e681aa5` 等下层整树提交后 rebase 联调；下层当前计划/ADR/产品将由父任务一起 checkpoint 并 push Draft 以运行 native CI，再开始 #706 独立评审。文档窄批到此冻结，V4/独立评审未完成，不提前归档。

- 2026-12-01 / 父任务全套验证反馈：冻结产品 `28c6ef3f` 的 contract 1677/1677 通过，integration 暴露八个旧 synthetic Windows 首握手夹具及一个固定文件扫描预期尚未迁移。允许 Host owner 仅适配既有 `harness-plugin-host-github-catalog.test.js` 的 owner 文件扫描清单，以及原有 Windows 两阶段夹具，保留凭据扫描与全部拒绝/清理断言；这不是产品通过记录。源码保持冻结，修正测试后重跑窄集与完整门禁。
- 2026-12-01 / 父任务归档 Gate：冻结产品 f6b7875b 的完整 verify/CI、真实 Windows 普通用户 named 与 marker、独立 Node24 packed、四变异和全矩阵独立评审均已完成，允许先归档再整理为独立交付提交。历史“平台待验证/不提前归档”的当时状态由 Validation and Acceptance 最终证据替代；保留九项旧夹具失败及修复因果。#706 保持 Refs #682、实际关闭关联为空，#682/#191/#683 OPEN；归档不等于最终 push/merge 成功。

## Idempotence and Recovery

所有实验只在 mkdtemp 受控临时根；真实人类 profile、旧库与 Git 工作树不参与。固定锁库可重复打开，但只允许依次拥有；遇 owner-in-use 直接退出，不删除残留文件。启动中止、正常释放、raw 晚拒绝与 dispose 重复调用都必须幂等。

本轮可仅撤销新增文档和索引。实施后回滚先撤 remote/停止准入，确认 raw settle 或停止进程，再回退该前置能力；若 #701 已消费，先回退消费层，否则缺 proof 只保持 pending，不降级成按时间接管。owner 文件保留且不参与业务迁移/备份恢复；restore 工具必须在全部 Host 已停机后工作，不能在活 owner 上复制/替换锁叶子。若文件身份或OS锁假设被实测推翻，停止下游消费，回到 Batch 1，不补一个宽松兼容分支。

技术债务不在本轮擅建 issue：父任务在交付时把确实新增、无法当作支持边界的缺口登记到 `docs/exec-plan/tech-debt-tracker.md` 并关联现有 #682/#683 或具体新 issue。本轮不承诺抗同 uid 主动破坏、跨主机网络文件系统、外部 exactly-once 或自动取消原生/远端副作用。

## Interfaces and Dependencies

OS 协调依赖已有 `node:sqlite`、`node:fs`、`node:async_hooks` 和 Windows private helper，不加 npm依赖。Source Node 26 与 compiled Host node22 语法/24.18.1 API ceiling 按 `docs/development/runtime-support.md`；DatabaseSync timeout、显式 MEMORY journal 与 BEGIN EXCLUSIVE 的实际行为须在目标 runtime 验证，不能使用只有 Node 26 类型里才有的选项。

Root lease、tracker 和 ticket issuer 都是 apps 组合根私有实现；Core 只接收上面声明的可选 interface，不依赖 apps/SQLite、canonical 路径或 raw tracker 类。Provider/Storage ABI 与 SQL 无变化。Host 本地 owner lease 不取代 Core generation、请求指纹、route binding、immutable receipt 或 ack/reconcile。引用 ADR-0017，原 #701 的控制计划只承接消费者，不复制本计划的全套 Host实现。

## Outcomes & Retrospective

本前置能力在冻结产品 f6b7875b 上完成本地因果反例、真实 Windows 普通用户、实际 packed Node24、完整 verify/CI 与无发现的独立全矩阵评审，按人类与父任务授权在最终整合/合并前归档。实现没有更改业务 schema、Provider/Storage ABI、public wire、Planning 状态或自动运行模型；Core 的可选证明合同已经透传，pending 恢复策略仍由 #701 单独交付。

实测推翻 DELETE 无 journal 假设，改用真实磁盘 MEMORY journal 空锁库；没有放宽 sidecar/身份边界。旧九项夹具失败与 Linux dispose 竞态通过必要协议迁移修复，旧失败记录保留。最终技术规模与整理后的文档规模由父任务对最终提交重算，初步预算不当作测量。

长期边界保持：不抵抗同 uid 主动篡改，不支持网络文件系统锁，不从进程死亡推导外部子进程/远端副作用不存在；长期不合作 raw 继续保锁而非超时抢占。#706 归档不关闭 #682/#191/#683，也不代替 #701 F2 的实际 Host 接合、安装人验或 R1。最终 push/readback/merge 尚待父任务完成。

## Bottom Change Note

- 2026-12-01 SGT：依据人类直接方案 1 裁定与真实掉锁/raw 生命周期调查建立唯一控制计划；纳入最底层 session/fetch/body、首次创建 fd 竞争、可撤销接口、独立 PR预算与 #701消费边界，保留未验证平台事实。
- 2026-12-01 SGT：接收 Host/Core owner 与父任务读回，补明确竞争错误、GC资源保留、普通读不阻塞、当前提交 Windows job 回读和新工作树依赖缺失的实际验证结果。
- 2026-12-01 SGT：吸收启动阶段 builder 反例，固定先 owner 后业务 fd 的单实现 phase 接口；依赖缺失记录改为父 setup 前的历史事实，待 V0 重跑与接口 builder 最终读回后冻结文档。
- 2026-12-01 SGT：Host/Core builder 均 PASS，补事务中撤销 rollback/异常保守和可选字段透传细节，记录 V0 通过；冻结本轮文档交父任务提交与 draft PR，产品仍等明确 gate。
- 2026-12-01 SGT：记录 #706 Draft、原生栈 #707、父任务指定实施 gate 与 Core 合同小批实测；同步跨批记录中三原 PR 已合并和 D19 已采纳事实，未预写 #700 清理或 #701 技术关闭。
- 2026-12-01 SGT：依据 Batch 1 实测就地推翻“BEGIN EXCLUSIVE 持锁期间无 journal”假设，保持文件身份边界，先验证连接保锁候选再修订具体媒介，不以计划原结论保护错误假设。
- 2026-12-01 SGT：MEMORY 空锁库的 Darwin 完整窄对照回报后订正当前媒介与 ADR，保留严格 sidecar 拒绝，不把它写成 Node 24/Windows 或整个 Batch 1 已完成。
- 2026-12-01 SGT：补父任务本地合同提交/上层rebase及 #701 Core 消费 gate、F1已resolve/F2仍RC；强调真实磁盘 MEMORY journal 与 `:memory:` 数据库的区别，按实际 RED 与窄探针记录，不复制完整测试账本。
- 2026-12-01 SGT：恢复唯一文档 owner，回读已授权的 fake Windows 两阶段夹具迁移范围；摘要记录本地 raw/GC/只读/身份保护及当前 typecheck 实测，Windows/Node24/独立验收未完成，不提前归档。
- 2026-12-01 SGT：接收实际 Node24 packed 与余下 Host 回归通过的后续回报，Windows仍待CI；负控临时变异窗口只更新文档，不运行依赖当前产品源的验证，待freeze及独立复评后再完成归档。
- 2026-12-01 SGT：记录上层 Core 消费候选 checkpoint 与父任务先提交下层、再 rebase 联调的顺序；本轮文档冻结交父任务启动 native CI/独立评审，控制计划保持 Active。

- 2026-12-01 SGT：按冻结产品 f6b7875b 的完整 CI/verify、Windows 普通用户、独立 Node24、四变异和全矩阵评审完成前置工程验收；保留旧夹具失败与媒介订正，合并前归档并同步链接/队列，未预写 merge 或父项关闭。
