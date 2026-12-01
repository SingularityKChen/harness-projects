# PR #701 活 owner 恢复授权裁定与实施

2026-12-01 SGT，原始观察 `fix/crash-left-pending-recovery@f075a9978aa1ce83727fb8fd071b1d29e12fc7c6`；完整风险矩阵与实际联合证据见 [MMP 评审](pr-701-mmp-review.md)。人类已选择优化后的方案 1；`764129c9` 的消费实现已通过独立技术复评与完整 verify，工程计划已[归档](../exec-plan/completed/2026-11-27-crash-left-pending-git-recovery.md)。最终发布回读/批准/合并仍待父执行，下述候选/待验收措辞保留历史时点。

## 已证实的问题

正式两个 Host 使用同一数据根时，第二 Host 能在第一 Host 的 Git 调用仍存活时，把同 key 的 pending owner 从 generation 1 换成 2。当前 WeakMap 只属于 CoreContext；短 SQLite 事务和 generation 围栏能拒绝迟到结算，不能证明旧 owner 已退。原 #682 AC1/AC3 要求不得用进程内标志或时间阈值充当权威，且活旧 owner 不得被取代；#683 的跨 key 范围不豁免本例。

## 方案 A：同一数据根单个可写 Host（推荐）

同一 canonical Project 数据根只允许一个可写 Host owner。Host 从准入到卸载持有不可按时间抢占、进程退出自动释放的跨进程排他租约；第二 Host 明确拒绝或只读，不能同时发起 Start Work。取得该租约后，才能给 Core 提供恢复旧 pending 所需的生命周期证明。同 Host 换代仍先 drain；没有有效证明的直接 Core 调用保守保留 pending。

可优先调查现有 SQLite/原生锁能力能否承担 OS 租约，不新增业务事实表或按 PID/heartbeat 猜测死亡。具体锁媒介必须经跨进程排斥、硬退出释放、同根别名、迟到回复和受支持平台验证后才能成立；未证明前不得落成“锁文件存在即 owner 活着”之类协议。

代价：改变目前同数据根双 Host 的写入支持行为，并增加 Host→Core 的恢复授权契约；实现范围涉及 Host 生命周期、Core 准入及跨进程/平台测试，不再是原两个 Core 文件的谓词扩展。须重估原 500–800 技术行预算与仓库 1000 行上限，必要时按独立交付拆分，不删安全证据凑限额。

## 方案 B：按执行上下文的跨 Host 操作租约

保留多个 Host 同时使用同一数据根，Storage/Host 提供跨进程、按 execution context 持有的操作租约。旧外部调用生命周期内持锁；恢复者取得同一锁并在事务复核持久 intent 后才可接管。

代价：锁键、取得/释放、崩溃、连接生命周期与 Storage/能力接口的变化更大，需要独立设计与平台验证；跨 context 并行更灵活，但对本次闭环的维护成本更高。

## 裁定前的安全边界

两方案都不以 lease 年龄、PID 文件、heartbeat 或更大的 WeakMap 证明退休。未获具体裁定前，F2 保持 P1，#701 不合并，#682 不关闭。F1 的原 intent 持久性修复可以独立进行；不能把尚未确认存在的路径写成权威工作树句柄。

裁定依据为 #682 AC5 原文："if that requires a different authority contract, obtain its specific decision before implementing it." 本会话一般修复/合并授权覆盖机械修复；该选择会改变多 Host 的支持行为，故在实施这部分之前请求具体方向。

## 调查补充与当前裁定状态（2026-12-01 SGT）

人类询问两方案优劣及实践后，直接回复“采用你优化后的方案 1”。具体裁定为同canonical数据根单可写Host，OS排他租约覆盖真实raw写任务退休；同Host多项目/多客户端继续支持。Host租约前置能力独立交付，#701随后消费恢复proof。F2在实现和验证完成前仍P1。

本地实验：独立空 SQLite 锁库的 `BEGIN EXCLUSIVE` 在 macOS 能排斥同根跨进程、别名和同进程第二连接，正常关闭或 SIGKILL 后可重取；业务库可独立写入。但同进程普通 open/close 会使 POSIX 锁丢失，锁库被 rename 后新 inode 可另取。不能只看 `isTransaction` 宣称 lease 有效，也不能将锁文件交给会独立开关 fd 的通用准备流程。

接线风险：当前 Host 有界 dispose/包装 Promise 结束不等于 raw 外部写已终止。租约必须覆盖真实写任务，超时不能证明退休；同根双 Host 写入及迟到回复前重开的既有测试需要明确调整并保留安全断言。调查估计 Host 方案涉及约 11–12 个文件、490–800 技术行；这是预估，叠加本 PR 后很可能超过 1000 行上限，推荐独立前置交付而不压缩安全证据。

官方实现样本支持“桌面 profile 单 owner”作为当前选择：Electron `app.requestSingleInstanceLock` 按 userData 隔离，Chromium `ProcessSingleton` 按数据目录命名；PostgreSQL advisory locks / SKIP LOCKED 则展示按资源的多消费者模式。这不是全行业频率统计。具体资料：Electron 官方 `app` API，Chromium `chrome/browser/process_singleton.h`，PostgreSQL 官方 Explicit Locking / SELECT，SQLite 官方 How To Corrupt An SQLite Database File 的 POSIX 锁章节。

官方来源：[Electron app 单实例锁](https://www.electronjs.org/docs/latest/api/app#apprequestsingleinstancelockadditionaldata)、[Chromium ProcessSingleton 数据目录范围](https://chromium.googlesource.com/chromium/src/+/main/chrome/browser/process_singleton.h)、[PostgreSQL advisory locks](https://www.postgresql.org/docs/current/explicit-locking.html#ADVISORY-LOCKS)、[PostgreSQL SELECT / SKIP LOCKED](https://www.postgresql.org/docs/current/sql-select.html)、[SQLite POSIX 锁陷阱](https://sqlite.org/howtocorrupt.html)。

## 人类裁定与执行顺序

2026-12-01 SGT，本会话直接人类原话：“采用你优化后的方案 1”。该批准覆盖上文优化后的单写Host合同与独立前置交付，不授权弱化raw任务退休、平台验证或将时间阈值当退休依据。前置控制计划已归档为 `docs/exec-plan/completed/2026-12-01-host-data-root-owner.md`（已合并 PR #706，随父下一次重放真实 main 引入本检出）；本 PR 的消费技术验收亦已完成归档，最终发布门独立。

## Core 消费候选（2026-12-01 SGT，正式 Host 接合前）

前置 #706 的最小 Core 合同已进入本地依赖基线，本 PR 使用 `pendingGitRecovery.capture()` / `ticket.isCurrent()`；不复制 OS 锁、raw tracker 或第二活性状态。无票、capture/校验异常、已撤销票均不能按租约年龄接管。探测后与认领提交前复核；提交前撤销以事务内 throw 回滚 intent/generation 的整笔变更，回放原 pending，禁止事后补偿。

真实命令提交后中断还产生无 intent 或已 saved 步的 pending 根；它们会进入 `safeResume`，因此公共认领门也必须检查票据，不能仅检查 Git 未决谓词。原 unknown 对账不依赖票据；已有 immutable receipt、请求指纹、binding 和 generation 复核继续保持。恢复夹具明确注入“旧 Host 已退休”的单元模型，模型不是正式 Host 准入证据；活旧 Core 的原并发用例改为无票阻挡，迟到结算 fence 继续用显式后继 generation 反例验证。

额外真实 Git 反例：`reference-transaction` 的 prepared hook 让旧 Git 进程持引用锁而分支尚不可见；恢复读为 absent，重发会遭真实确定拒绝。第一次及继续点击同 key 的 unknown 重放都不能据此把原意图结成 failed，因为旧 Git 稍后仍会落地。当前候选保留 unknown 和完整原 input，释放旧 Git 后采纳原分支。认领后权限撤销也保留原意图，不新增来源列。

本阶段只有 Core/真实 Git/SQLite 层的证据。正式单写 Host、raw 退休、硬退出与仍活 Git 子进程的联合证据仍需接合完整前置实现后验证；F2 尚不能据单元绿测 resolve/approve。父按当前规则重估 Core 闭环约 850–900 行，完整 upper 接合约 955–980，硬帽 1000；此数值不是人类单独批准，也不改变 Project 字段。

## 正式 Host 联合候选（2026-12-01 SGT，待独立复评）

已在上层 `d345a0d2` 接合前置完整 Host `28c6ef3f` 后，使用实际 `createHostComposition`/生产 catalog/真实 Git/SQLite 验证。活 raw 时第二 Host 被 OS 租约拒绝且 context/intent/run 不变；同 Host 切换等待旧 raw。切回新 assembly 后，另一个工作项的 raw 未静止仍阻挡本 pending 认领；静止后实际 issuer 才支持原路径采纳。两个不同工作项各一次生产人工备用启动，同 key 重放不追加调用。

真实 child Host 在 Git prepared 引用锁阶段被 SIGKILL，Git pid 仍活且目标不可见；新 Host 取得 OS 租约后按原 typed intent 只读对账，重发受真实锁拒绝时保持 unknown/input、无 run。旧 Git 释放并落地后，新 Host 采纳原分支/一份工作树，只签发一个人工备用 run，重放保持同一收据/句柄。这没有把 OS 锁误当外部写未发生，也没有使用 Core 退休模型。主模型会话强制失败，人工 issuer 为固定 synthetic 测试值，零真实模型调用。

上述两项联合用例已通过，最终窄集和独立复评结果由本 PR 评审文档记录；此处不据实现者自测直接 resolve/approve，不改变 Planning Status 或 R1。

## 工程技术验收（2026-12-01）

独立复评已在 `764129c9` 以完整矩阵确认 F1/F2 消费修复，无 P0–P3 新 finding，296/296；父完整 verify 零失败。本裁定的实现与技术证据已完成，前述“待独立复评”阶段由本节取代。#682 AC1–AC5 的完成映射见归档计划；#191/#683/#71、#694/#636/#138/#647/R1 不由本方案代签。前置 #706 已按 expected-head 原生 rebase 合并，真实 main `91909be9a37dc147e94f0a18afac51c28b6f7450` 的完整 tree 与批准 lower `8d75bf73` 相同；上层最终 CI/批准/resolve/merge 仍需父回读，不预写 upper 发布成功。
