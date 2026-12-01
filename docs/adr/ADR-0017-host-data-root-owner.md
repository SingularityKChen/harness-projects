# ADR-0017：同 canonical 数据根只允许一个可写 Host owner

> 状态：Accepted（人类采纳 authority 方向；实现与平台资格仍受 ExecPlan 验证门约束）
> 日期：2026-12-01，Asia/Singapore
> 来源：[Host owner ExecPlan](../exec-plan/completed/2026-12-01-host-data-root-owner.md)、issue #682 AC1/AC3/AC5；人类本会话原话“采用你优化后的方案1”。

## Decision

同一实际 canonical 插件数据根在任意时刻只允许一个可写 Host。Host 在业务库初始化、Core、scheduler 与 remote 发布前取得跨进程排他租约，第二个 Host 明确拒绝启动；同一 Host 的多客户端、多项目与切换不受此限制。租约不依赖时间、PID、heartbeat 或文件存在，合作代码不按时间抢占活 owner。

根租约覆盖真正发给 Provider、原生 session 和网络传输的 raw 写生命周期。stop 可以撤准入，dispose 继续有界；包装 Promise 已拒绝、关闭期限到达都不证明 raw 已结束。存活进程的 raw 写尚未 settle 时继续保留根租约及必要文件/目录句柄；raw 真正结束后幂等释放。进程硬退出释放 OS 锁不表示其外部子进程或远端副作用已终止，后续仍按原 intent 对账。

Host 为每代 Core 注入可选 `PendingGitRecovery` 组合接口：capture 返回带同步 isCurrent 的可撤销票据，只有根 lease 有效、该 assembly 当前且未停止、旧 assembly 已撤销写准入、全根 raw 写静止时可签发；write epoch、换代、stop 与 release 使旧票失效。根锁独自不证明同 Host 的旧 raw owner 退休。Core 缺省无证明时 pending fail closed；#701 再消费票据并保留事务内请求/记录/generation/binding 复核，activeOwners 只作额外 veto。

独立前置能力 PR 先交付可观察的第二 Host 拒绝及 raw 退休保护，#701 后消费；不能把前置接口透传当 pending 恢复已完成。CoreDeps/CoreContext 的可选类型增量是组合契约变化，Provider/Storage ABI、SQL、public wire 和业务事实源不变。

## Why

真实同根双 Host/SQLite/Git 屏障已证明：CoreContext 局部 WeakMap 看不到仍活的另一个 owner；租约过期和新一代本地 fencing 只能拒绝迟到结算，不能授权取代活 owner。#682 明确要求活性证据，并要求不同 authority 合同先经具体裁定；人类现已采纳上述方向。Host 本身是受控组合根，提供根生命周期证明比扩散每个 context 的跨 Host 操作锁更小。

原 ADR-0016 的 durable generation 仍处理短事务内谁能提交；本 ADR 补充谁可声明旧 pending owner 已退休，不把 OS锁写成第二业务状态轴，也不以 Host锁替代外部 ack/reconcile。

## Rejected

- 大 WeakMap、时间阈值、PID/heartbeat或“锁文件存在”：不能证明另一个 Core/进程已退。
- 业务 SQLite 长事务跨 Provider I/O：阻塞正常事务并违反当前层间协议。
- 每 execution context 的跨 Host 操作锁：并行更细，但会增加锁键、能力接口与消费者，非本次人类所选。
- 关闭期限到达即释放根锁：原生/网络 raw Promise 可在 wrapper结束后继续运行，可能再发写或与新 Host交错。
- 通过删除/重建锁库来恢复：不同 inode 可同时有 owner，破坏同根互斥。

## Consequences

实现候选为受信 private 根下固定空 `host-owner.sqlite`，由独立 SQLite连接保持 DELETE journal 的 BEGIN EXCLUSIVE，不放业务表、不改项目数据库世代。 **DELETE 实现候选 Superseded by 控制计划 Batch 1 的媒介订正（2026-12-01）**：其活动 journal 与原 sidecar 预检冲突，现采用 MEMORY journal 空锁库保持 BEGIN EXCLUSIVE、不提交/不写业务页。Darwin 对照、实际 Node24 packed 与真实 Windows 的限定资格现已完成，见控制计划最终证据；单根 authority 裁定、严格文件身份/sidecar拒绝不变，不从 Accepted 状态推导任意平台或产品发布通过。

POSIX 普通同 inode fd close 能释放进程锁；因此先 SQLite 取得锁，再打开并保留身份 fd，最后先关SQLite再关fd；争用失败者不得先跑通用 raw open/close 准备流程。锁文件不 unlink/recreate。元数据/ACL/regular-file/nlink/owner检查和合作代码不替换叶子共同构成身份边界；SQLite不公开内部fd，不能宣称抵抗同uid主动rename/close篡改。若要求该威胁面，必须另立原生身份设计并重估。

Host可用局部 AsyncLocalStorage 传播显式写调用归属，所有 lifetime.wait 统一追踪真正 run Promise，包括内层 session.create/prompt与fetch/body；ALS只是调用归属，不授予owner权威。普通只读watch不永久持锁，未识别方法保守按写处理。raw不合作可使该存活进程持续占根；这牺牲恢复可用性以保持安全，不以更长等待替代证据。

2026-12-01 实施期证据边界（历史）：在 `fix/host-data-root-owner` 的未提交实现树，Host owner 已用底层 session/HTTP 屏障证明旧 wrapper 提前结束会放锁的 RED，并在统一 raw hook、epoch 和资源保留后得到本地 GREEN；只读 watch、GC 与锁身份保护也已覆盖。当时 Windows CI、最终冻结和独立复评仍待。 **待验证状态 Superseded by 控制计划最终工程证据（2026-12-01）**：冻结产品 f6b7875b 的真实 Windows 普通用户 named/零 skip marker、完整 CI/verify、独立 Node24 packed 和无发现全矩阵评审均已成立，计划按授权归档；#706 最终整理 push/readback/merge 与 #701 消费仍独立，不预写成功。

现有同根双可写 Host测试迁移为单Host多peer或底层SQLite并发writer，但原拒绝/脱敏/返回围栏断言必须保留；不同根并行、多项目和正常重开继续成立。Node 24 packed与真实Windows证据不可由Darwin/Node26模拟替代。前置能力不关闭#682/#191/#683、不更改Planning Status、R1或真实用户数据。
