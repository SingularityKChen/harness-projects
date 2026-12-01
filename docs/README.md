# docs 文档地图

本目录保存**持久文档**：删掉之后，接手的人会缺失决策依据的内容。运行态内容（`.superpowers/`、`.worktrees/`）不进这里。

## 1. 目录职责

| 路径 | 放什么 | 不放什么 |
|---|---|---|
| `docs/exec-plan/active/` | 进行中的 ExecPlan（spec + plan 合一的活文档） | 已完成的历史计划 |
| `docs/exec-plan/completed/` | 已验收完成的 ExecPlan，按原文件名保留 | 需要继续修订的计划 |
| `docs/exec-plan/tech-debt-tracker.md` | 实施时明确接受延期的技术债及其解决/取代记录 | 未裁决的设计候选与功能路线图 |
| `docs/architecture/` | 长期有效的架构说明：模块边界、依赖方向、数据流、集成方式 | 一次性的实施计划 |
| `docs/adr/` | 不可回退的技术决策（ADR），一条决策一份文件 | 可以随时改的偏好设置 |
| `docs/product/` | 产品范围、术语表、目标形态、非目标 | 工程实现细节 |

约定来源见 `AGENTS.md` §3；计划格式见 `PLANS.md`。

## 1.1 Agent 工作流入口

开发、CI 和发布面细则在 [docs/development/workflow.md](development/workflow.md)、[docs/development/ci.md](development/ci.md)、[docs/development/repository-rules.md](development/repository-rules.md) 和 [docs/development/publication.md](development/publication.md)；一段流程知识该住在 `docs/`、`.agents/skills/` 还是脚本里，见 [docs/development/content-placement.md](development/content-placement.md)。MVP 交付评审与回复评审分别见 [docs/review/mvp-review.md](review/mvp-review.md) 和 [docs/review/responding.md](review/responding.md)；评审标准总览仍在 [docs/review/README.md](review/README.md)。

## 2. ExecPlan 索引

### Active

| 计划 | 用途 |
|---|---|
| [2026-09-29-prelaunch-system-architecture-renewal](exec-plan/active/2026-09-29-prelaunch-system-architecture-renewal.md) | 发布前系统与架构收敛 |

### Completed

| 计划 | 用途 |
|---|---|
| [2026-12-01-host-data-root-owner](exec-plan/completed/2026-12-01-host-data-root-owner.md) | #706 单根 Host owner/raw 写退休与可撤销证明，独立评审及真实 Windows/Node24 工程资格完成；#706 已以 rebase 合入 91909be9；#701 消费另审 |
| [2026-11-27-crash-left-pending-git-recovery](exec-plan/completed/2026-11-27-crash-left-pending-git-recovery.md) | #682 同 key pending Git 恢复：原意图耐久、Host 退休票据、事务撤销和孤儿 Git 收敛技术验收完成；最终发布门、#191/#683/#71 与安装态/R1 独立 |
| [2026-11-27-multiproject-installed-acceptance](exec-plan/completed/2026-11-27-multiproject-installed-acceptance.md) | 多项目验收包及 Desktop 部分走查记录交付；完整人类复验/接受仍归 #694，#636 保持 OPEN |
| [2026-11-27-canonical-checkout-symlink-root](exec-plan/completed/2026-11-27-canonical-checkout-symlink-root.md) | #340：canonical 检出默认根与根链接点名拒绝，含循环根诊断及回归；#338 保持独立 |
| [2026-11-24-windows-worktree-removal](exec-plan/completed/2026-11-24-windows-worktree-removal.md) | Windows 原生工作树移除资格：`native-git` lane 内 9 条判别用例、真实 Windows 清理/拒绝/恢复证据与失败诊断修复（#681；Refs #138；test-only） |
| [2026-11-25-multi-project-workspaces](exec-plan/completed/2026-11-25-multi-project-workspaces.md) | 多项目目录、创建切换、重开恢复与自动化资格完成；#694/#636 安装态人验仍 OPEN，R1/#647 独立 |
| [2026-11-24-native-volume-refusal](exec-plan/completed/2026-11-24-native-volume-refusal.md) | Windows 原生真实卷/映射盘拒绝证据（#679；exFAT+ReFS+mapped 三类真实设备，rev-689 复评可 ready） |
| [2026-11-24-adr-pointer-reconcile](exec-plan/completed/2026-11-24-adr-pointer-reconcile.md) | 单资产基线后历史 ADR 失效指针订正与冻结策略（#666；docs-only，rev-688 独立验收闭环） |
| [2026-11-24-node-runtime-contract](exec-plan/completed/2026-11-24-node-runtime-contract.md) | Node 支持契约：source workspace / compiled Host 两种执行模式的声明、编译期守卫与最小运行时证据（#313；rev-687 复评 PASS） |
| [2026-11-24-local-git-provider-boundary-tests](exec-plan/completed/2026-11-24-local-git-provider-boundary-tests.md) | Local Git provider 分页下界与 stat 错误分类的判别性测试（#174；test-only） |
| [2026-11-24-scheduler-diagnostics-evidence](exec-plan/completed/2026-11-24-scheduler-diagnostics-evidence.md) | 定时刷新诊断吸收与 stop/dispose 后拒绝的 test-only 证据收口（#336） |
| [2026-11-24-provider-unbind](exec-plan/completed/2026-11-24-provider-unbind.md) | 工作区挂载解绑：Development/Delivery 停用与同目标 revive（#368；2026-11-24 独立对抗验收与处置收敛） |
| [2026-11-24-storage-assembly-contract](exec-plan/completed/2026-11-24-storage-assembly-contract.md) | Storage 装配收敛为 provider 表唯一入口，删除 CoreDeps.storage（#632；Batch 2–5 本地实现与验证完成，push/PR/ready 由 Lead 执行） |
| [2026-11-21-worktree-clean-removal](exec-plan/completed/2026-11-21-worktree-clean-removal.md) | 显式请求且干净的 Local Git worktree 移除（#138；2026-11-22 评审修复轮收敛，R671-01..05 关闭） |
| [2026-11-21-list-visibility-decisions](exec-plan/completed/2026-11-21-list-visibility-decisions.md) | 列表可见性决策显式化：单文件私有决策 + 矩阵/变异判别测试（#314） |
| [2026-11-21-restart-reconciliation](exec-plan/completed/2026-11-21-restart-reconciliation.md) | 同 key 重放未决 Git 写前先跑只读对账（#191；2026-11-22 评审四轮修复轮收敛，含 F1 残余修复轮 2、读侧观察面门修复轮 3 与写事务内锚点复核修复轮 4；Refs #191 保持 OPEN） |
| [2026-11-21-shared-source-walker](exec-plan/completed/2026-11-21-shared-source-walker.md) | 包边界两处扫描改走共享源码树 helper，删除本地跳过名单（#396） |
| [2026-11-20-planning-source-projection-filter](exec-plan/completed/2026-11-20-planning-source-projection-filter.md) | 规划来源切换后只读服务启用挂载的投影，Fake 与 SQLite 同义（#202） |
| [2026-11-20-default-branch-restriction-explanation](exec-plan/completed/2026-11-20-default-branch-restriction-explanation.md) | 合并仅在默认分支关闭 Issue 的提交前说明（#580，Refs #556） |
| [2026-11-20-delivery-lineage-hop-fields](exec-plan/completed/2026-11-20-delivery-lineage-hop-fields.md) | 常量交付跳字段 `observed`/`detail` 的生产者、解码器与夹具退役（#633） |
| [2026-11-18-pr656-pr659-review-followup](exec-plan/completed/2026-11-18-pr656-pr659-review-followup.md) | PR #656–#659 复审后续修复：reparse/架构门、lane marker、storage 夹具与文档（#663） |
| [2026-11-17-storage-single-asset](exec-plan/completed/2026-11-17-storage-single-asset.md) | 单一自包含 SQL 基线资产与安装件字节一致性（#596） |
| [2026-11-17-storage-logical-baseline](exec-plan/completed/2026-11-17-storage-logical-baseline.md) | 单 baseline 版本、唯一 SQL inventory 与迁移准入收敛（#595） |
| [2026-11-17-windows-private-provision](exec-plan/completed/2026-11-17-windows-private-provision.md) | Windows 首次私有 plugin 数据创建、重开与拒绝策略（#644） |
| [2026-11-17-windows-native-lane](exec-plan/completed/2026-11-17-windows-native-lane.md) | GitHub-hosted Windows 原生安全与平台契约 lane（#646） |
| [2026-11-16-primary-identity-contract](exec-plan/completed/2026-11-16-primary-identity-contract.md) | 源实体恰好一个 primary、内部锚点与双适配器原子契约（#190） |
| [2026-11-16-windows-root-admission](exec-plan/completed/2026-11-16-windows-root-admission.md) | 已安全预置 Windows 私有根的原生准入、目录租约与 Host 生命周期（#643） |
| [2026-11-16-windows-git-paths](exec-plan/completed/2026-11-16-windows-git-paths.md) | 原生 Windows LocalGit 路径、身份复用与持久恢复（#645） |
| [2026-11-16-parked-watch-disposal](exec-plan/completed/2026-11-16-parked-watch-disposal.md) | 停拉迭代器主动关闭、一次结算与有界 Host 退出（#649） |
| [2026-11-12-actionable-setup-recovery](exec-plan/completed/2026-11-12-actionable-setup-recovery.md) | 启动/设置恢复引导与明确授权的旧库迁移（#626） |
| [2026-11-11-code-scanning-hardening](exec-plan/completed/2026-11-11-code-scanning-hardening.md) | 正则回溯修复、HTML 安全断言与告警用途核查（#617） |
| [2026-11-11-private-host-data](exec-plan/completed/2026-11-11-private-host-data.md) | 私有 Host 数据目录、文件与有界诊断描述符（#597） |
| [2026-11-16-private-worktree-roots](exec-plan/completed/2026-11-16-private-worktree-roots.md) | 两层私有工作树目录、默认 catalog 所有权与第五布局拒绝（#648） |
| [2026-11-11-planning-timeline](exec-plan/completed/2026-11-11-planning-timeline.md) | 只读七日来源日期轴与统一详情 |
| [2026-11-11-source-schedule](exec-plan/completed/2026-11-11-source-schedule.md) | 来源日期原子持久化、纯公历窗口与统一安全详情（#606） |
| [2026-11-10-planning-board](exec-plan/completed/2026-11-10-planning-board.md) | 真实授权数据的只读规划 Board（#605） |
| [2026-11-10-release-workspace-polish](exec-plan/completed/2026-11-10-release-workspace-polish.md) | 唯一详情、四任务设置与完整共享工作台累计验收（#604） |
| [2026-11-10-release-list-delivery](exec-plan/completed/2026-11-10-release-list-delivery.md) | 获批 v3 的共享工作区、List 与 Delivery 基础（#614，Refs #604） |
| [2026-11-10-release-visual-target](exec-plan/completed/2026-11-10-release-visual-target.md) | 首发界面固定视觉参考、工程交接与具名人类设计确认（#603） |
| [2026-11-10-pr586-pr592-review-followup](exec-plan/completed/2026-11-10-pr586-pr592-review-followup.md) | 四项 MMP 交付独立评审、非阻塞修复与条件 rebase 收尾 |
| [2026-11-09-ci-read-probes](exec-plan/completed/2026-11-09-ci-read-probes.md) | 独立 CI 读取观察、Host 生命周期接合与表单重验（#435） |
| [2026-11-09-draft-promotion](exec-plan/completed/2026-11-09-draft-promotion.md) | Draft 转 Issue 保留工作项与执行谱系，含已知身份遮罩恢复（#283） |
| [2026-11-09-host-lifetime](exec-plan/completed/2026-11-09-host-lifetime.md) | Host 失败 remote 撤回、有界卸载及安全清理诊断（#422） |
| [2026-11-09-configuration-own-properties](exec-plan/completed/2026-11-09-configuration-own-properties.md) | 声明配置自有属性保真、双适配器重开与判别验收（#309） |
| [2026-11-09-pr568-pr581-review-followup](exec-plan/completed/2026-11-09-pr568-pr581-review-followup.md) | 三项 MMP 交付独立评审、P2 修复复评与条件 rebase 整合 |
| [2026-11-07-pr-assignee-creation](exec-plan/completed/2026-11-07-pr-assignee-creation.md) | 创建 PR 预选原生负责人与原意图恢复（#557） |
| [2026-11-07-pr-assignee-management](exec-plan/completed/2026-11-07-pr-assignee-management.md) | 已确认 PR 的原生负责人添加与只读恢复（#567，Refs #557） |
| [2026-11-07-code-simplification](exec-plan/completed/2026-11-07-code-simplification.md) | 单一诊断实现、冗余测试与验收负担精简（#570） |
| [2026-11-13-behavioral-policy-contracts](exec-plan/completed/2026-11-13-behavioral-policy-contracts.md) | 去除散文措辞锁，保留路径与真实写入行为守卫（#419） |
| [2026-11-07-e1-record-retirement](exec-plan/completed/2026-11-07-e1-record-retirement.md) | E1 历史散文校验退役（#572） |
| [2026-11-07-test-execution](exec-plan/completed/2026-11-07-test-execution.md) | 单次分层执行与已完成进度轨道退役（#573） |
| [2026-11-07-client-push-only](exec-plan/completed/2026-11-07-client-push-only.md) | Client 单一推流帧接受点与旧 pull 生命周期退役（#575） |
| [2026-11-07-read-model-retirement](exec-plan/completed/2026-11-07-read-model-retirement.md) | 退役无运行时消费者的展示投影（#574） |
| [2026-11-11-ui-binding-retirement](exec-plan/completed/2026-11-11-ui-binding-retirement.md) | 无消费者工作项包装退役，保留活跃设置浏览器证据（#453） |
| [2026-11-07-delivery-overview](exec-plan/completed/2026-11-07-delivery-overview.md) | 跨工作项 PR/CI 工程交付总览（#281） |
| [2026-11-07-source-work-item-numbers](exec-plan/completed/2026-11-07-source-work-item-numbers.md) | 来源工作项编号展示与搜索（#558） |
| [2026-11-09-native-authority-receipts](exec-plan/completed/2026-11-09-native-authority-receipts.md) | 原生权限否定因果票据、旧响应围栏与粒度回归（#591） |
| [2026-11-09-native-issue-dependencies](exec-plan/completed/2026-11-09-native-issue-dependencies.md) | 来源原生双向阻塞读取、权限因果围栏与生产详情（#589，Refs #543） |
| [2026-11-10-native-issue-hierarchy](exec-plan/completed/2026-11-10-native-issue-hierarchy.md) | 来源原生父/子 Issue 读取、独立状态与安全详情导航（#594，Refs #543） |
| [2026-11-07-source-pr-native-relations](exec-plan/completed/2026-11-07-source-pr-native-relations.md) | 原生来源 PR 引用与关闭关系观察（#562，Refs #556） |
| [2026-11-07-execution-start-identity](exec-plan/completed/2026-11-07-execution-start-identity.md) | 发送任务前的持久身份（#554） |
| [2026-11-07-execution-setup-feedback](exec-plan/completed/2026-11-07-execution-setup-feedback.md) | 执行设置原位恢复（#553） |
| [2026-11-07-pull-request-issue-choice](exec-plan/completed/2026-11-07-pull-request-issue-choice.md) | 创建 PR 的来源 Issue 关系选择（#563，Refs #556） |
| [2026-11-06-pr549-pr551-review-followup](exec-plan/completed/2026-11-06-pr549-pr551-review-followup.md) | 三项能力 MMP 评审、非阻塞修复与条件收尾 |
| [2026-11-06-start-work-task-handoff](exec-plan/completed/2026-11-06-start-work-task-handoff.md) | 明确任务交接、原请求安全恢复与同一回执原子拒绝（#547） |
| [2026-11-06-draft-pull-request](exec-plan/completed/2026-11-06-draft-pull-request.md) | 原生 Draft 创建、严格首次确认与已确认身份恢复（#548） |
| [2026-11-09-markdown-source-references](exec-plan/completed/2026-11-09-markdown-source-references.md) | 授权来源 Markdown 引用、语法矩阵与性能/惰性边界验收（#587，Refs #539） |
| [2026-11-06-markdown-readability](exec-plan/completed/2026-11-06-markdown-readability.md) | 任务列表单一标记、空首段行盒与正文注释隐藏（#538/#542） |
| [2026-11-04-installed-delivery-acceptance](exec-plan/completed/2026-11-04-installed-delivery-acceptance.md) | 已安装候选指南、逐项人类验收与一次有界交付链路（#236/#449/#427/#143，Refs #545/#72） |
| [2026-11-04-pr534-pr541-review-delivery](exec-plan/completed/2026-11-04-pr534-pr541-review-delivery.md) | 四项 MMP 风险矩阵、独立复评与条件授权交付 |
| [2026-11-04-core-release-evidence](exec-plan/completed/2026-11-04-core-release-evidence.md) | 当前 Core 操作、准入、风险与发布证据审计（#533） |
| [2026-11-04-backup-rollback-rehearsal](exec-plan/completed/2026-11-04-backup-rollback-rehearsal.md) | 停机备份、匹配产物回滚与同 profile 恢复工程演练（#532） |
| [2026-11-04-browser-execution-recovery](exec-plan/completed/2026-11-04-browser-execution-recovery.md) | 真实浏览器执行、人工备用、PR恢复与交付事实（#451） |
| [2026-11-04-host-policy-admission](exec-plan/completed/2026-11-04-host-policy-admission.md) | Core Host 持久策略早期拒绝、原库保留与安全停止（#540） |
| [2026-11-03-core-namespaces](exec-plan/completed/2026-11-03-core-namespaces.md) | 普通 Core 命名空间、唯一对象交付作用域与无副作用非法输入拒绝（#418） |
| [2026-11-03-safe-markdown](exec-plan/completed/2026-11-03-safe-markdown.md) | 安全GFM正文、无自动媒体与深层输入保护（#505） |
| [2026-11-03-detail-expand](exec-plan/completed/2026-11-03-detail-expand.md) | 同实例详情展开、还原与当前阅读进度（#506） |
| [2026-11-03-table-query](exec-plan/completed/2026-11-03-table-query.md) | 安全局部查询/排序/显示；实际Host光暗五宽与reset独立性接受，native200%边界明确保留（#516） |
| [2026-11-03-table-resize](exec-plan/completed/2026-11-03-table-resize.md) | 可恢复列宽调整；实际安装键盘/刷新保持配置接受，pointer与矩阵保留工程证据（#515） |
| [2026-11-03-table-geometry](exec-plan/completed/2026-11-03-table-geometry.md) | 稳定列几何与局部双轴滚动；实际安装五宽/标题focus接受，主题缩放保留工程证据边界（#514） |
| [2026-11-03-native-link-detail](exec-plan/completed/2026-11-03-native-link-detail.md) | 原生关闭关联安全详情、准入失效消费与三历史例安装接受（#519） |
| [2026-11-03-native-link-host](exec-plan/completed/2026-11-03-native-link-host.md) | Host当前Issue原生关闭关联、权限epoch及已安装只读接受（#518） |
| [2026-11-03-native-link-provider](exec-plan/completed/2026-11-03-native-link-provider.md) | 原生关闭关联来源读取、仓库身份与PR原生查找桥（#517） |
| [2026-11-02-setup-node-v7-contracts](exec-plan/completed/2026-11-02-setup-node-v7-contracts.md) | setup-node v7升级、精确安全契约与新Browser调用点对齐（#400） |
| [2026-11-02-composed-browser-ci](exec-plan/completed/2026-11-02-composed-browser-ci.md) | 生产组合浏览器持续准入、失败闭合与托管正负控（#450） |
| [2026-11-02-composed-workspace-browser](exec-plan/completed/2026-11-02-composed-workspace-browser.md) | 单一生产载体的真实浏览器创建、读取、导航与恢复回归（#498） |
| [2026-11-02-storage-committed-read-fence](exec-plan/completed/2026-11-02-storage-committed-read-fence.md) | Storage 同步已提交读取围栏与两连接合同 |
| [2026-10-30-planning-runtime-access](exec-plan/completed/2026-10-30-planning-runtime-access.md) | Planning 当前只读准入与恢复（#465 / #457） |
| [2026-10-30-operation-runtime-browser](exec-plan/completed/2026-10-30-operation-runtime-browser.md) | 共享读拒绝与只读恢复的跨表面闭环（#457） |
| [2026-10-30-ui-detail-text-reflow](exec-plan/completed/2026-10-30-ui-detail-text-reflow.md) | 实际App样式归属、放大文字标题重排（#479） |
| [2026-11-02-core-release-criteria](exec-plan/completed/2026-11-02-core-release-criteria.md) | Core分期范围、Host声明与保留的12+10证据责任（#500） |
| [2026-11-02-start-work-execution-recovery](exec-plan/completed/2026-11-02-start-work-execution-recovery.md) | 执行回执先持久化、原操作恢复与完整 Ready 校验（#193） |
| [2026-11-10-durable-start-work](exec-plan/completed/2026-11-10-durable-start-work.md) | 真实 Git＋文件 SQLite 的四项 Start Work 补偿、唯一性与关库重开证据（#141） |
| [2026-11-02-start-work-execution-uniqueness](exec-plan/completed/2026-11-02-start-work-execution-uniqueness.md) | 公开命令的外部执行唯一性、重启与接管证明（#421） |
| [2026-11-02-pull-request-detail-creation](exec-plan/completed/2026-11-02-pull-request-detail-creation.md) | 详情创建、真实重载与新连接原操作恢复（#437） |
| [2026-11-02-pull-request-command-recovery](exec-plan/completed/2026-11-02-pull-request-command-recovery.md) | 持久 PR 创建、操作发现与原操作只读恢复（#494） |
| [2026-10-30-delivery-runtime-access](exec-plan/completed/2026-10-30-delivery-runtime-access.md) | Delivery 读健康、scope 恢复与共享返回栅栏（#468 / #457） |
| [2026-10-30-ui-workspace-shell](exec-plan/completed/2026-10-30-ui-workspace-shell.md) | 有界 Host 滚动、设置返回、草稿与未决请求保留（#482/#483） |
| [2026-10-30-github-pr-creation](exec-plan/completed/2026-10-30-github-pr-creation.md) | 原生 GitHub PR 创建、独立写权限与不确定回执（#436） |
| [2026-10-30-durable-write-intent](exec-plan/completed/2026-10-30-durable-write-intent.md) | Start Work 写前意图与不确定结果结算（#204） |
| [2026-10-29-mmp-ui-frame](exec-plan/completed/2026-10-29-mmp-ui-frame.md) | Host主题工作区视觉框架（#446） |
| [2026-10-30-ui-workspace-status](exec-plan/completed/2026-10-30-ui-workspace-status.md) | 持续状态摘要、来源作用域与单一公告责任（#484） |
| [2026-11-03-workspace-header](exec-plan/completed/2026-11-03-workspace-header.md) | 唯一工作区身份/工具栏、安全状态披露与时区时间、完整组合创建回归（#528） |
| [2026-10-29-membership-duplicate-content](exec-plan/completed/2026-10-29-membership-duplicate-content.md) | 成员替换重复内容契约（#337） |
| [2026-10-29-demo-user-guide](exec-plan/completed/2026-10-29-demo-user-guide.md) | Demo 用户路径、限制与人工走查准备（#444） |
| [2026-11-02-demo-guide-refresh](exec-plan/completed/2026-11-02-demo-guide-refresh.md) | 当前PR创建、原操作读回与未完人类验收的指南事实修订（#499） |
| [2026-10-29-worktree-conflict-contract](exec-plan/completed/2026-10-29-worktree-conflict-contract.md) | 可复用工作树冲突契约（#200） |
| [2026-10-29-truthful-readable-list](exec-plan/completed/2026-10-29-truthful-readable-list.md) | 可见行新鲜度与主题列表闭环（#366/#429） |
| [2026-10-30-ui-planning-readonly-scope](exec-plan/completed/2026-10-30-ui-planning-readonly-scope.md) | 规划只读说明与独立工程能力（#475） |
| [2026-10-29-mmp-ui-detail](exec-plan/completed/2026-10-29-mmp-ui-detail.md) | 响应式详情闭环（#430） |
| [2026-10-28-pr438-pr440-review-followup](exec-plan/completed/2026-10-28-pr438-pr440-review-followup.md) | PR #438–#440 MMP 评审、非阻塞修复与授权收尾 |
| [2026-10-28-execution-run-refresh](exec-plan/completed/2026-10-28-execution-run-refresh.md) | 签发者运行刷新、变化式健康度与详情读回（#365） |
| [2026-10-30-ui-execution-feedback](exec-plan/completed/2026-10-30-ui-execution-feedback.md) | 执行/交付反馈、技术披露与局部焦点恢复（#448） |
| [2026-10-27-pr406-pr409-review-followup](exec-plan/completed/2026-10-27-pr406-pr409-review-followup.md) | PR #406–#409 MMP 评审、非阻塞修复、独立复评与授权合并 |
| [2026-10-26-plugin-demo-artifact](exec-plan/completed/2026-10-26-plugin-demo-artifact.md) | 版本化 tarball 与干净 Web profile 安装、打开、卸载验收（#230）；[安装指南](product/demo-install.md) |
| [2026-10-26-repository-binding-ui](exec-plan/completed/2026-10-26-repository-binding-ui.md) | 仓库选择、只读预检与三引用绑定（#356） |
| [2026-10-29-mmp-ui-forms](exec-plan/completed/2026-10-29-mmp-ui-forms.md) | 连接表单闭环（#447） |
| [2026-10-30-ui-settings-tasks](exec-plan/completed/2026-10-30-ui-settings-tasks.md) | 聚焦设置任务、共享恢复与窄屏任务定位（#485） |
| [2026-10-30-ui-connect-diagnostics](exec-plan/completed/2026-10-30-ui-connect-diagnostics.md) | 连接失败原因、安全拒绝与草稿恢复（#434） |
| [2026-10-26-start-work-drawer](exec-plan/completed/2026-10-26-start-work-drawer.md) | 详情显式开始工作、默认分支与人工降级恢复（#142） |
| [2026-10-26-delivery-lineage-drawer](exec-plan/completed/2026-10-26-delivery-lineage-drawer.md) | 交付谱系抽屉、缺口与时间核对（#234） |
| [2026-10-26-harness-execution](exec-plan/completed/2026-10-26-harness-execution.md) | Harness 会话启动与读取、取消安全拒绝及工作树目录通路（#140） |
| [2026-10-27-session-execution-binding](exec-plan/completed/2026-10-27-session-execution-binding.md) | 显式执行绑定、会话适配、稳定人工回退与安装重试（#359） |
| [2026-09-17-disclosure-audit-and-license](exec-plan/completed/2026-09-17-disclosure-audit-and-license.md) | 上游输入包下架与许可证落地 |
| [2026-09-17-issue-convention](exec-plan/completed/2026-09-17-issue-convention.md) | Issue 约定：模板、标签与 PR 关联 |
| [2026-09-17-repo-bootstrap](exec-plan/completed/2026-09-17-repo-bootstrap.md) | 仓库引导：治理约定 + 工作区骨架 + 远端保护 |
| [2026-09-17-repo-collaboration-setup](exec-plan/completed/2026-09-17-repo-collaboration-setup.md) | 协作与记忆建设：参考致谢 + 项目管理 + 评审体系 + Engram |
| [2026-09-18-delivery-planning-and-board](exec-plan/completed/2026-09-18-delivery-planning-and-board.md) | 交付规划与工作看板重整 |
| [2026-09-18-review-feedback-convergence](exec-plan/completed/2026-09-18-review-feedback-convergence.md) | 评审反馈根因收敛 |
| [2026-09-18-rule-semantics-and-checker-convergence](exec-plan/completed/2026-09-18-rule-semantics-and-checker-convergence.md) | 规则语义收敛与检查器加固 |
| [2026-09-20-contract-plane](exec-plan/completed/2026-09-20-contract-plane.md) | 契约栈（A） |
| [2026-09-20-mvp0-parallel-stacks](exec-plan/completed/2026-09-20-mvp0-parallel-stacks.md) | MVP-0 并行堆叠 PR 交付（控制计划） |
| [2026-09-20-mvp0-slice](exec-plan/completed/2026-09-20-mvp0-slice.md) | 切片栈（C） |
| [2026-09-20-persistence-plane](exec-plan/completed/2026-09-20-persistence-plane.md) | 持久化栈（B） |
| [2026-09-20-repository-guidance](exec-plan/completed/2026-09-20-repository-guidance.md) | 仓库指令与协作流程迁移 |
| [2026-09-20-rule-checks-pr-base](exec-plan/completed/2026-09-20-rule-checks-pr-base.md) | PR 体量检查的基线解耦 |
| [2026-09-20-vertical-path-and-gates](exec-plan/completed/2026-09-20-vertical-path-and-gates.md) | 纵向链路与 R1 门禁重述 |
| [2026-09-21-engineering-state-trust-boundary](exec-plan/completed/2026-09-21-engineering-state-trust-boundary.md) | 工程状态信任边界 |
| [2026-09-21-gate-e1-content-identities](exec-plan/completed/2026-09-21-gate-e1-content-identities.md) | Gate E1 · 三类内容身份 |
| [2026-10-28-pull-request-identity-convergence](exec-plan/completed/2026-10-28-pull-request-identity-convergence.md) | PR 原生身份声明、成员与谱系双入口收敛（#367） |
| [2026-09-21-gate-e1-membership-and-draft](exec-plan/completed/2026-09-21-gate-e1-membership-and-draft.md) | Gate E1 · 多项目成员关系与 Draft 转换 |
| [2026-09-21-gate-e1-ruling](exec-plan/completed/2026-09-21-gate-e1-ruling.md) | Gate E1 · 裁决与 v1 冻结建议 |
| [2026-09-21-gate-e1-write-and-events](exec-plan/completed/2026-09-21-gate-e1-write-and-events.md) | Gate E1 · 写确认与事件可靠性 |
| [2026-09-21-memory-storage-transaction](exec-plan/completed/2026-09-21-memory-storage-transaction.md) | 内存存储事务串行化 |
| [2026-11-10-storage-isolation](exec-plan/completed/2026-11-10-storage-isolation.md) | 两适配器输入捕获、Fake 快照/事务失效与独立 suite 正控制（#311/#426） |
| [2026-09-21-merge-gate-layers](exec-plan/completed/2026-09-21-merge-gate-layers.md) | Merge Gate 车道 |
| [2026-09-21-policy-check-pr-number](exec-plan/completed/2026-09-21-policy-check-pr-number.md) | policy-check 拒绝把 PR 编号当 issue |
| [2026-09-21-review-blockers-core-invariants](exec-plan/completed/2026-09-21-review-blockers-core-invariants.md) | 核心不变量执行缺口 |
| [2026-09-21-review-session-reliability](exec-plan/completed/2026-09-21-review-session-reliability.md) | 评审会话可靠性 |
| [2026-09-21-rule-checks-api-base](exec-plan/completed/2026-09-21-rule-checks-api-base.md) | Rule checks 判定基线改用 PR API |
| [2026-09-21-stack-invariant-gaps](exec-plan/completed/2026-09-21-stack-invariant-gaps.md) | 栈内五个不变量缺口 |
| [2026-09-22-content-placement](exec-plan/completed/2026-09-22-content-placement.md) | 2026-09-22-content-placement —— 流程知识住在哪里：四个桶与一条判定规则 |
| [2026-09-22-engineering-merged-state](exec-plan/completed/2026-09-22-engineering-merged-state.md) | 2026-09-22-engineering-merged-state —— 让合并事件真正写进 `Engineering`，并让漂移可见 |
| [2026-09-22-status-field-writer](exec-plan/completed/2026-09-22-status-field-writer.md) | 2026-09-22-status-field-writer —— 给 `Status` 一个定义、一个写入口、一个防漂移的检查 |
| [2026-09-23-e1-uncertain-create](exec-plan/completed/2026-09-23-e1-uncertain-create.md) | 不确定外部创建的裁决证据 |
| [2026-09-23-sqlite-v1-stack](exec-plan/completed/2026-09-23-sqlite-v1-stack.md) | SQLite v1 数据模型栈 |
| [2026-09-23-storage-control-facts](exec-plan/completed/2026-09-23-storage-control-facts.md) | Storage 控制事实 |
| [2026-11-13-storage-atomic-rejection](exec-plan/completed/2026-11-13-storage-atomic-rejection.md) | 身份／成员约束与拒绝替换保留完整状态（#424） |
| [2026-09-23-storage-identity-membership](exec-plan/completed/2026-09-23-storage-identity-membership.md) | SQLite 身份与成员表（Batch L2） |
| [2026-09-23-storage-sqlite-port](exec-plan/completed/2026-09-23-storage-sqlite-port.md) | Storage 端口落地（L4 地基面 + L5 同步面 + L6 执行面） |
| [2026-10-28-storage-baseline-admission](exec-plan/completed/2026-10-28-storage-baseline-admission.md) | 当前世代准入、结构化备份重建拒绝与整体原子初始化（#414） |
| [2026-10-29-start-work-owner-fencing](exec-plan/completed/2026-10-29-start-work-owner-fencing.md) | 持久 owner 代际、原子 run 回读与旧库拒绝（#420） |
| [2026-11-03-run-result-consistency](exec-plan/completed/2026-11-03-run-result-consistency.md) | Start Work 返回与持久运行同源、恢复失败与准入竞态保护、两种存储运行快照（#458） |
| [2026-09-24-engineering-writer-terminal](exec-plan/completed/2026-09-24-engineering-writer-terminal.md) | 2026-09-24-engineering-writer-terminal —— 让 `Engineering` 写入口与观察者共用一份终态选择策略 |
| [2026-09-24-harness-host-spike](exec-plan/completed/2026-09-24-harness-host-spike.md) | 宿主承载能力探针 |
| [2026-09-24-human-execution-provider](exec-plan/completed/2026-09-24-human-execution-provider.md) | 2026-09-24-human-execution-provider —— 可绑定的人工执行 provider、降级承接与运行身份 |
| [2026-09-24-local-git-worktree](exec-plan/completed/2026-09-24-local-git-worktree.md) | 本地 Git 工作树与分支 provider |
| [2026-09-24-merge-queue-closing-refs](exec-plan/completed/2026-09-24-merge-queue-closing-refs.md) | 2026-09-24-merge-queue-closing-refs —— 订正关闭引用的普适断言，并回读本批次合并结果 |
| [2026-09-24-review-root-cause-convergence](exec-plan/completed/2026-09-24-review-root-cause-convergence.md) | 评审根因收敛（第三轮响应 + 第四轮收敛） |
| [2026-09-24-stack-review-response](exec-plan/completed/2026-09-24-stack-review-response.md) | 栈评审响应（PR #121 / #122） |
| [2026-09-24-start-work-recovery](exec-plan/completed/2026-09-24-start-work-recovery.md) | 2026-09-24-start-work-recovery —— 让 Start Work 的补偿序列真正可恢复 |
| [2026-09-24-ui-model-presentation](exec-plan/completed/2026-09-24-ui-model-presentation.md) | 2026-09-24-ui-model-presentation —— 从客户端模型派生首页、列表与详情 |
| [2026-09-26-development-suite-capability-driven](exec-plan/completed/2026-09-26-development-suite-capability-driven.md) | Development 契约套件按能力快照驱动 |
| [2026-09-29-e1-uncertain-create-wallclock](exec-plan/completed/2026-09-29-e1-uncertain-create-wallclock.md) | 119 验收 1 按字面补齐：不确定创建记录的逐条墙钟与确切命令 |
| [2026-09-29-github-projects-read](exec-plan/completed/2026-09-29-github-projects-read.md) | GitHub Projects 读取投影 |
| [2026-09-29-harness-plugin-package](exec-plan/completed/2026-09-29-harness-plugin-package.md) | Harness 插件打包（issue #227） |
| [2026-10-28-plugin-bundle-evidence](exec-plan/completed/2026-10-28-plugin-bundle-evidence.md) | Host 公开组件与同配置 bundle/pack 证据（#428） |
| [2026-09-29-harness-plugin-reprobe](exec-plan/completed/2026-09-29-harness-plugin-reprobe.md) | 宿主嵌入复探（issue #225） |
| [2026-09-29-source-version-order](exec-plan/completed/2026-09-29-source-version-order.md) | 观察版本载体收窄与定序 |
| [2026-11-13-storage-observation-constraints](exec-plan/completed/2026-11-13-storage-observation-constraints.md) | 观察三维定序、当前控制事实与关系约束判别证据（#425） |
| [2026-11-16-projection-replacement](exec-plan/completed/2026-11-16-projection-replacement.md) | 共享存储同键替换的完整状态、内容与唯一行回归（#634） |
| [2026-11-11-source-version-contract](exec-plan/completed/2026-11-11-source-version-contract.md) | 当前观察版本派生、历史修复退役与订阅身份守卫（#415/#416） |
| [2026-09-29-start-work-resume-evidence](exec-plan/completed/2026-09-29-start-work-resume-evidence.md) | 2026-09-29-start-work-resume-evidence —— 补齐 Start Work 恢复的剩余闭环（#183） |
| [2026-10-28-start-work-request-binding](exec-plan/completed/2026-10-28-start-work-request-binding.md) | 开始工作首请求耐久绑定、无副作用冲突与真实重启/并发验证（#194） |
| [2026-10-29-start-work-visibility](exec-plan/completed/2026-10-29-start-work-visibility.md) | 不可见目标的事务准入与 Controller 重放守卫（#349） |
| [2026-10-01-board-auto-add-ruling](exec-plan/completed/2026-10-01-board-auto-add-ruling.md) | 2026-10-01-board-auto-add-ruling —— 裁决 `Auto-add to project` 并让看板工作流检查恢复 |
| [2026-10-01-engineering-reconcile-coverage](exec-plan/completed/2026-10-01-engineering-reconcile-coverage.md) | Engineering 全候选重算与独立唤醒 |
| [2026-10-01-provider-binding-registration](exec-plan/completed/2026-10-01-provider-binding-registration.md) | Provider 连接实现身份与原子注册 |
| [2026-10-01-repository-identity-contract](exec-plan/completed/2026-10-01-repository-identity-contract.md) | 仓库外部身份契约 |
| [2026-10-01-start-work-sqlite-prerequisites](exec-plan/completed/2026-10-01-start-work-sqlite-prerequisites.md) | SQLite Start Work 前置与谱系闭环 |
| [2026-10-01-work-item-list-states](exec-plan/completed/2026-10-01-work-item-list-states.md) | 工作项列表读取状态 |
| [2026-10-03-storage-work-item-rejection](exec-plan/completed/2026-10-03-storage-work-item-rejection.md) | 未登记工作项的 Storage 结构化拒绝 |
| [2026-10-03-workspace-read-assembly](exec-plan/completed/2026-10-03-workspace-read-assembly.md) | Client 工作区读取生产链 |
| [2026-10-03-workspace-sync-scope](exec-plan/completed/2026-10-03-workspace-sync-scope.md) | 工作区同步游标作用域 |
| [2026-10-05-connector-account-storage](exec-plan/completed/2026-10-05-connector-account-storage.md) | 连接账号与工作区配置存储 |
| [2026-10-05-project-field-read](exec-plan/completed/2026-10-05-project-field-read.md) | GitHub Project 字段读取与列表展示 |
| [2026-10-05-work-item-detail](exec-plan/completed/2026-10-05-work-item-detail.md) | 统一只读工作项详情 |
| [2026-10-07-detail-planning-fields](exec-plan/completed/2026-10-07-detail-planning-fields.md) | 工作项详情规划字段一致性 |
| [2026-10-07-development-change-request-facts](exec-plan/completed/2026-10-07-development-change-request-facts.md) | Development 变更请求读取事实 |
| [2026-10-07-development-subset-contract](exec-plan/completed/2026-10-07-development-subset-contract.md) | Development 真实能力子集契约 |
| [2026-10-07-github-actions-read](exec-plan/completed/2026-10-07-github-actions-read.md) | GitHub Actions 精确提交只读事实 |
| [2026-10-07-iteration-5-6-planning](exec-plan/completed/2026-10-07-iteration-5-6-planning.md) | 迭代 5–6 规划与 demo 条目规模收敛 |
| [2026-10-08-delivery-fact-writer](exec-plan/completed/2026-10-08-delivery-fact-writer.md) | 交付事实的唯一写者与最后确认快照 |
| [2026-10-08-delivery-query-pure-read](exec-plan/completed/2026-10-08-delivery-query-pure-read.md) | 交付查询只读已提交事实 |
| [2026-10-08-development-repository-routing](exec-plan/completed/2026-10-08-development-repository-routing.md) | Development 按仓库路由 |
| [2026-10-08-sync-revision-freshness](exec-plan/completed/2026-10-08-sync-revision-freshness.md) | 同步修订号与结构化同步失败 |
| [2026-10-09-review-technique-absorb](exec-plan/completed/2026-10-09-review-technique-absorb.md) | 评审变异夹具、评审约定与评审记录的吸收 |
| [2026-10-12-client-browser-wire](exec-plan/completed/2026-10-12-client-browser-wire.md) | Client 浏览器安全依赖图 |
| [2026-10-12-client-frame-validation](exec-plan/completed/2026-10-12-client-frame-validation.md) | Client Frame Ordering 与 Capability Identity |
| [2026-10-28-client-snapshot-ordering](exec-plan/completed/2026-10-28-client-snapshot-ordering.md) | 异步快照隔离、真实 Host 代际与 descriptor/引用一致读（#218） |
| [2026-10-12-controller-live-replay](exec-plan/completed/2026-10-12-controller-live-replay.md) | Controller in-flight 重放与 Pending 收敛 |
| [2026-10-12-controller-request-identity](exec-plan/completed/2026-10-12-controller-request-identity.md) | Controller 请求身份与重放冲突 |
| [2026-10-12-identity-conflict](exec-plan/completed/2026-10-12-identity-conflict.md) | Identity 双键冲突一致性 |
| [2026-10-12-planning-round-order](exec-plan/completed/2026-10-12-planning-round-order.md) | Planning 全量同步轮次顺序 |
| [2026-10-12-review-mutate-crash](exec-plan/completed/2026-10-12-review-mutate-crash.md) | Review Mutation Harness 崩溃清理 |
| [2026-10-13-harness-host-composition](exec-plan/completed/2026-10-13-harness-host-composition.md) | Harness Host Composition |
| [2026-10-29-host-command-authority](exec-plan/completed/2026-10-29-host-command-authority.md) | Host 调用身份与 profile 数据根（#423） |
| [2026-10-13-planning-membership-reconcile](exec-plan/completed/2026-10-13-planning-membership-reconcile.md) | Planning Membership Reconcile |
| [2026-10-13-planning-refresh-scheduler](exec-plan/completed/2026-10-13-planning-refresh-scheduler.md) | Planning Refresh Scheduler |
| [2026-10-13-status-projection-race](exec-plan/completed/2026-10-13-status-projection-race.md) | Status Projection Race Repair |
| [2026-10-13-worktree-root-outside-checkout](exec-plan/completed/2026-10-13-worktree-root-outside-checkout.md) | Worktree Root Outside Checkout |
| [2026-10-15-github-development-read](exec-plan/completed/2026-10-15-github-development-read.md) | GitHub Development 只读 Provider |
| [2026-10-15-harness-pid-flag-race](exec-plan/completed/2026-10-15-harness-pid-flag-race.md) | 变异夹具测试的 pid 标记竞态 |
| [2026-10-15-harness-session-api-probe](exec-plan/completed/2026-10-15-harness-session-api-probe.md) | Harness Session API Probe |
| [2026-10-15-host-provider-composition](exec-plan/completed/2026-10-15-host-provider-composition.md) | Host Provider Composition |
| [2026-10-15-host-watch-stream](exec-plan/completed/2026-10-15-host-watch-stream.md) | Host Watch Stream |
| [2026-10-21-delivery-lineage-strip](exec-plan/completed/2026-10-21-delivery-lineage-strip.md) | 交付谱系条与共享新鲜度年龄规则 |
| [2026-10-21-host-github-delivery-catalog](exec-plan/completed/2026-10-21-host-github-delivery-catalog.md) | Host 目录收录 GitHub 研发与 Actions provider |
| [2026-10-21-host-operation-registry](exec-plan/completed/2026-10-21-host-operation-registry.md) | Host 远程操作单一声明 |
| [2026-10-21-plugin-work-item-pages](exec-plan/completed/2026-10-21-plugin-work-item-pages.md) | Harness 插件挂载工作项列表与详情抽屉 |
| [2026-10-21-repository-binding](exec-plan/completed/2026-10-21-repository-binding.md) | Repository Binding |
| [2026-10-21-scans-skip-build-output](exec-plan/completed/2026-10-21-scans-skip-build-output.md) | 源码扫描不计被忽略的构建产物 |
| [2026-10-21-workspace-binding-commands](exec-plan/completed/2026-10-21-workspace-binding-commands.md) | Workspace Binding Commands |
| [2026-10-21-worktree-resolution-guard](exec-plan/completed/2026-10-21-worktree-resolution-guard.md) | 裸包名解析不逃出当前检出的守卫 |
| [2026-10-22-archive-finished-plans](exec-plan/completed/2026-10-22-archive-finished-plans.md) | 历史计划归档与短索引 |
| [2026-10-22-delivery-repository-routing](exec-plan/completed/2026-10-22-delivery-repository-routing.md) | 交付谱系按仓库与操作路由 |
| [2026-10-22-drawer-execution-state](exec-plan/completed/2026-10-22-drawer-execution-state.md) | 工作项抽屉执行上下文与运行状态 |
| [2026-10-22-host-planning-refresh](exec-plan/completed/2026-10-22-host-planning-refresh.md) | Host 拥有 Planning 定时刷新生命周期 |
| [2026-10-27-planning-refresh-confirmation](exec-plan/completed/2026-10-27-planning-refresh-confirmation.md) | 一致规划快照、来源确认时间与可取消的单飞刷新（#361、#360） |
| [2026-10-22-lineage-refresh](exec-plan/completed/2026-10-22-lineage-refresh.md) | 显式交付刷新与有界谱系分页 |
| [2026-10-22-test-layer-single-pass](exec-plan/completed/2026-10-22-test-layer-single-pass.md) | 契约套件去除真实层重复执行 |
| [2026-10-22-worktree-module-isolation](exec-plan/completed/2026-10-22-worktree-module-isolation.md) | 原生 Node 测试的工作树解析隔离 |
| [2026-10-26-planning-field-mapping](exec-plan/completed/2026-10-26-planning-field-mapping.md) | 规划字段映射持久化、有限默认与来源展示（#277） |
| [2026-10-27-planning-mapping-chooser](exec-plan/completed/2026-10-27-planning-mapping-chooser.md) | 字段定义选择、本地映射确认、同 Host 激活与失败意图保留（#358） |

## 3. 上游设计输入

本项目的上游设计输入（产品范围、界面规范、工程设计、数据模型、接口契约、身份验证计划、实施计划、测试与发布门禁、决策记录初稿）**不随本仓库分发**：出于发布资格与品牌承诺的考虑，它已从仓库历史中移除，仅作为所有者本地的只读参考存在。审计结论与决策依据见 [2026-09-17-disclosure-audit-and-license](exec-plan/completed/2026-09-17-disclosure-audit-and-license.md)。

因此本目录下的文档是**唯一可分发表述**：对外可读的结论必须能在这里独立成立，不能依赖那份外部输入才说得通（`AGENTS.md` §3）。

后续可能出现的独立批次：

- 把上游决策记录中仍然有效的部分逐条重述为 `docs/adr/ADR-XXXX-<slug>.md`；
- 把工程设计中仍然有效的部分重述为 `docs/architecture/` 下的主题文档；
- 把产品结论中仍然有效的部分重述为 `docs/product/` 下的范围与术语文档。

在这些批次完成之前，本目录下凡涉及长期架构或产品结论的地方，都必须自包含地写明结论本身，而不是指向外部文件。

## 4. docs/product 主题文档索引

`docs/product/` 的目录职责见 §1；随着主题文档陆续落地，实际文档在这里登记（不进 §2 的 ExecPlan 索引——这些是产品结论的权威定义，不是计划）。

| 文档 | 回答的问题 |
|---|---|
| [ui-workspace-frame.md](product/ui-workspace-frame.md) | 当前工作区的主题、层次、响应式与事实呈现约定 |
| [release-visual-target-v3](product/release-visual-target-v3/README.md) | 获具名批准的Host中性色六面参考、源码对照与工程交接；安装接受独立 |
| [release-list-delivery-evidence](product/release-list-delivery-evidence/README.md) | 共享工作区、List/Delivery实际源码同场景前后与批准参考对照（#614） |
| [release-detail-settings-evidence](product/release-detail-settings-evidence/README.md) | 唯一详情、四任务设置与反馈的实际源码前后、固定参考及版本等价说明（#604） |
| [planning-board-evidence](product/planning-board-evidence/README.md) | 只读Board真实源码、来源分组、44px触达及迟到响应拒绝的静态证据（#605） |
| [ui-workspace-status.md](product/ui-workspace-status.md) | 工作区摘要的作用域、来源确认、滚动与公告责任 |
| [board-semantics.md](product/board-semantics.md) | `Status` 与 `Engineering` 字段分别属于规划轴还是工程轴、谁写、不变量 3 在看板上如何被满足、全部内置工作流该开该关、`Size` 为什么是信号而不是控制 |
| [demo.md](product/demo.md) | Harness Projects 预发布 Demo 的用户路径、验收边界、已知限制与人工走查记录 |
| [installed-core-acceptance.md](product/installed-core-acceptance.md) | 已安装候选身份、逐项人类接受、历史证据复用及 #236/#449/#427/#143 剩余验收 |
| [ui-forms.md](product/ui-forms.md) | 连接表单的布局、状态与可访问交互约定 |
| [core-release-scope.md](product/core-release-scope.md) | Core首发与后续工作台范围、R1和不变量的当前候选证据责任 |
| [vertical-path.md](product/vertical-path.md) | 纵向链路的步骤枚举、MVP-0 / MVP-1 / 首发范围各自的判定方式、MVP-0 的非目标 |
| [ui-detail.md](product/ui-detail.md) | 响应式详情的布局、状态与可访问交互约定 |
| [2026-10-26-host-recomposition](exec-plan/completed/2026-10-26-host-recomposition.md) | 提交设置即时重组、同流连续读取与延迟权限探测（#354） |
| [2026-10-26-plugin-workspace-setup](exec-plan/completed/2026-10-26-plugin-workspace-setup.md) | 插件单工作区创建/连接与真实 Harness Web 沙箱验收（#131） |

2026-11-03：本轮八 PR 风险矩阵、组合接合与逐层授权收尾见 [MMP 评审记录](review/2026-11-03-pr512-pr525-mmp-review.md)。各 PR 评审位于 `docs/review/pr-<n>-mmp-review.md`。
