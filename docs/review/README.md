# docs/review

评审怎么进行：谁看什么、按什么标准判定、意见落在哪里。分支保护与 PR 规则在 `AGENTS.md` §8，这里只讲**评审本身**。

完整 MVP 风险矩阵流程见 [mvp-review.md](mvp-review.md)，评审意见回复、根因修复和 thread resolve 见 [responding.md](responding.md)。本文件保留证据选择、严重度和意见落点标准。

## 1. 评审前先核实事实

评审的第一步不是读描述，而是把可核对的事实拿到手：

```bash
gh pr view <n> --json baseRefName,headRefOid,mergeable,mergeStateStatus,isDraft,commits
gh pr diff <n>            # 读 diff，不读摘要
gh pr checks <n>          # 哪些检查真的跑过、结果是什么
```

- `mergeStateStatus: BEHIND` 说明分支不满足 `strict` 要求，需要先更新再评审；`DIRTY` 说明有冲突。
- 分支被 force-push 或 retarget 之后，之前基于旧 head 的结论**作废**，重新读一次 diff。
- 只报告**实际跑过**的命令与**实际观察到**的输出；不要用"应该没问题"补空白（`AGENTS.md` §6.2）。

## 2. 作者侧：按改动面选最小证据

不是每次都跑全量。按"改了什么"选能判定这一面的最小证据，并把结果写进 PR 的验证证据：

| 改动面 | 最小证据 |
|---|---|
| 包内行为（`packages/*/src`） | `pnpm test:file <相关测试文件>`；优先现有判别用例，仅为独有风险补测 |
| 跨包结构与依赖 | `pnpm run boundaries`（依赖边矩阵） |
| 门禁与 CI | 在 PR 上确认检查名出现且通过；改检查名要同时改保护配置与 `AGENTS.md` §9.2 |
| 工程配置（`package.json`、`tsconfig*`、`pnpm-lock.yaml`） | `pnpm install --frozen-lockfile` + `pnpm verify` |
| 文档 | 检查本次改动的链接和命令；不重跑历史记录 |
| 发布面（`README`、`LICENSE`、`.gitignore`） | 链接 / 许可证识别 / 忽略规则的回读结果 |
| 外部状态（GitHub 项目、保护配置、webhook） | 创建后**回读**一次，并说明 revert 不能回退这部分 |

验收只列本次闭环与独有风险，复用已有结果，不要求新增逐函数清单或重复矩阵。拿不到证据时写明未验证项与原因。

## 3. 评审者：必查项

按优先级从高到低。高优先级的问题即使只有一条，也足以阻塞合并：

**阻塞级（blocking）**

1. **正确性**：逻辑是否在正常路径与失败路径上都成立；错误是否被吞掉或伪装成成功。
2. **不变量**：是否破坏 `AGENTS.md` §1.3 的七条不变量，或 §2.2 的依赖方向（后者应有契约测试覆盖，测试缺失本身就是问题）。
3. **事实所有权**：是否让本地/缓存/派生值篡位成为权威状态；是否存在乐观的"已保存"。
4. **安全边界**：密钥、token、内网地址是否入库；外部写入是否可追踪；破坏性操作是否有显式确认。
5. **证据强度**：声称验证过的项是否真有输出；测试是否只是"跑通"而没有可失败的断言。
6. **范围与归属**：改动是否超出该 PR 声明的闭环；是否顺手改了批次外的代码。

**建议级（suggestion）**

7. 命名、结构与可读性；文档表述；重复实现；后续可做的简化。

一条有证据的阻塞问题胜过一堆风格提醒；已被绿色门禁覆盖的问题不再提。

## 4. 意见落在哪里

| 情形 | 形式 |
|---|---|
| 缺陷可定位到具体行 | **行级评论**（inline），贴在最小相关行范围 |
| 跨文件、范围判断、整体结论 | PR 级评论（避免在十处重复同一句话） |
| 阻塞与建议 | 分开写，标明 `[blocking]` / `[suggestion]` |

行级评论命令：

```bash
gh api repos/SingularityKChen/harness-projects/pulls/<n>/comments \
  -f body='[blocking] 这里让 ui 依赖 provider 实现，会破坏能力可替换性（AGENTS.md §2）。' \
  -f path='packages/ui/src/index.ts' -F line=12 -f side=RIGHT \
  -f commit_id="$(gh api repos/SingularityKChen/harness-projects/pulls/<n> --jq .head.sha)"
```

每条意见写清：**缺陷是什么、在哪、影响是什么、证据是什么**。收到评审的人逐条核实，用技术理由修复或反驳，不做表演式同意；不同意时在同一个 thread 里回复，不开新 thread。

## 5. 评审归属

本仓库按**领域**声明归属，不按人；当前所有领域由维护者负责。扩展点：出现第二位维护者时，把下表映射为 `.github/CODEOWNERS`，并重新评估是否启用"需要 code owner 批准"。

| 领域 | 关注点 | 对应文件 |
|---|---|---|
| 架构与依赖方向 | 七条不变量、依赖边矩阵 | `AGENTS.md` §2、`tests/contract/` |
| 领域与核心 | 身份模型、状态策略、投影语义 | `packages/domain/`、`packages/core/` |
| 提供方实现 | 能力契约一致、无跨 Provider 调用 | `packages/providers/`、`packages/capabilities/` |
| 前端 | React-free 边界、展示与事实分离 | `packages/{client,ui-model,ui}/` |
| 文档与发布面 | 可分发性、命名中性、许可与商标 | `docs/`、`README.md`、`LICENSE`、`.gitignore` |
| 门禁与 CI | 检查名与保护配置一致 | `.github/workflows/`、`package.json` scripts |

## 6. 安全姿态

- **必需检查只引用一个名字**（`PR Fast Gate`）。它由聚合 job 发布，该 job **不执行 PR 代码、不读 secrets**，只汇总其他 lane 的结果；增删 lane 不需要改分支保护。
- 运行 PR 代码的 lane 使用 `pull_request` 事件（fork 场景下 token 只读），不使用 `pull_request_target`。
- `github-review.yml` 是明确的特例：它响应 `pull_request_target`，只使用默认分支定义、过滤同仓 PR、转发事件 payload，不 checkout 或执行 PR 代码；它运行在 self-hosted runner 上，权限为空。不要把这个只读信号入口推广成普通 PR 执行入口。
- **改门禁或依赖边矩阵的 PR 单独提交**：`.github/workflows/`、`tests/contract/package-boundaries.test.js` 的改动不与其他改动混在一个 PR 里，便于把它当作一次"规则变更"单独评审。
- 评审者不 approve 自己参与的 PR；批准门禁与检查门禁是两道独立的门。

## 7. 可选增强：DSH 在 PR ready 时自动开只读评审会话

上游平台提供了一个可选 overlay：GitHub 的 `pull_request` → `ready_for_review` 事件会创建一个**只读**评审会话（不修改文件、分支、PR 或 GitHub 状态）。

**本仓库已选定自托管 runner 路径**（只出站、零入站暴露），落地细节见 `docs/review/github-runner.md`（由同期的 runner PR 引入）。如果你要用上游文档里的公网 webhook 路线，下面是它的前置条件：

- 需要公网 HTTPS 入口（TLS 反代或 tunnel）才能让 GitHub 投递；适配器自身不提供 TLS。
- 需要凭据 `DSH_GITHUB_WEBHOOK_SECRET`（写入 DSH 凭据引用后按请求解析，轮换立即生效）。
- 规则按仓库匹配，改配置即可指向本仓库，不需要改规则代码。
- 语义偏弱：HTTP 202 只表示"签名与 JSON 被接受、规则调用已入队"，不代表规则匹配或会话已创建；没有队列、重放与去重，进程崩溃会丢掉尚未接纳的调用。
- 它只在 draft → ready 时触发一次；后续推送不会重新触发。

因此它适合"有人值守时多一双眼睛"，不适合当作门禁。启用步骤见上游 `docs/user/guide/github-review.md`；本仓库在启用前需要先决定公网端点方案，并把这台机器的重启影响算进去。

## 8. 评审记录

本目录除评审标准外，也保存**成批评审的记录**：跨多个 PR、结论需要长期可查的那种。单个 PR 的意见留在 PR 上，不进这里；判据与 §3.4 一致——删掉之后接手的人会不会缺失决策依据。

| 记录 | 范围 | 结论 |
|---|---|---|
| [2026-12-01-pr690-pr701-mmp-review](2026-12-01-pr690-pr701-mmp-review.md) | Windows移除、canonical根、安装态记录与 #706→#701 owner/恢复闭环 | 三原 PR 与 #706 已合并；#701 两项 P1 技术修复及[消费独立复评](pr-701-f2-independent-review.md)通过，最终发布门及安装态/R1 独立 |
| [PR #689 MMP 评审](pr-689-mmp-review.md) | Windows 原生真实卷/映射盘拒绝证据（exFAT/ReFS VHD + 回环 SMB，test-only，#679） | 旧 P2-1/P2-2 与正文/计划问题已关闭；2026-11-25 当前 head 独立复审无 P0/P1/P2，4 条 P3 已修复且独立复评通过（本记录 §7.5/§8），无新增 P0–P3；独立契约 20/20、M1–M4 整表 4/4 KILLED；#660/#642/#647/R1 保持独立 |
| [PR #674 MMP 评审](pr-674-mmp-review.md) | Local Git provider 分页下界与 stat 错误分类的判别性测试（test-only，#174） | 独立 agent 对抗验收：无 P0/P1，P2-1 提交信息过度声称已 amend，P3-1–P3-4 补注释或记录不修；V1 96/96、V2 M1–M3 KILLED；Refs #174 保持 OPEN，人类评审/R1 独立 |
| [PR #675 MMP 评审](pr-675-mmp-review.md) | 定时刷新诊断吸收在 tick 调用点的剩余证据边界（两条 scheduler 用例与变异归因） | 独立对抗验收：无 P0–P2、4 项 P3 已处置/记录；test-only +59 行，Refs #336 保持 OPEN，人类评审/R1 独立 |
| [PR #676 MMP 验收处置](pr-676-mmp-review.md) | Provider 挂载解绑（disable-not-delete）与同目标 revive 的独立 agent 对抗验收及处置 | 独立验收 PASS，无 P0–P2、7 条 P3；6 修 1 条显式不修，补 AC5-368 ×2 存储（V1 38/38）；非人类评审/R1，V8/V9 待 push 后回读 |
| [PR #673 MMP 评审](pr-673-mmp-review.md) | Start Work 同 key 对账采纳身份、写门拒绝零写入与读侧提交时序 | 首审 2 P1+P2+P3；原实现会话四轮修复、评审方四轮独立复评；F1–F4 技术关闭，Refs #191 保持 OPEN，正式 R1/平台资格独立 |
| [PR #671 MMP 评审](pr-671-mmp-review.md) | Local Git 显式移除的隔离对象绑定、HEAD 锁与失败分类 | 首审 2 P1+2 P2；原实现会话修复、评审方 4 轮独立核对；R671-01..05 技术关闭，Refs #138 保持 OPEN，正式 R1/平台资格独立 |
| [PR #672 MMP 评审](pr-672-mmp-review.md) | 列表可见性显式决策 | 首审三项 P3；来源、恢复与摘要修正，行为与授权边界保持 |
| [PR #670 MMP 评审](pr-670-mmp-review.md) | 共享包发现与源码扫描 | 首审三项 P3；范围、恢复与决定来源修正文档，工程检查不代替 R1 |
| [PR #659 MMP 评审](pr-659-mmp-review.md) | 单 SQL 基线资产、inventory 与安装件字节一致 | 首审 8 P3，无 P0–P2；31 对象语义等价与 5/5 变异；父项/R1 独立 |
| [PR #658 MMP 评审](pr-658-mmp-review.md) | 单逻辑基线、唯一 SQL inventory 与真实 packed Host | 首审 4 P3，无 P0–P2；独立 probe 56/56 与 fail-closed 反例；父项/R1 独立 |
| [PR #657 MMP 评审](pr-657-mmp-review.md) | Windows 首次私有化 provisioning 与既有根重开 | 首审 1 P2/5 P3，无 P0/P1；原生 ACL/拒绝矩阵与三个变异；#647 人验/R1 独立 |
| [PR #656 MMP 评审](pr-656-mmp-review.md) | Windows 原生 CI lane 与 PR Fast Gate 聚合 | 首审 1 P2/7 P3，无 P0/P1；hosted 证据、负控与聚合回归；#647 人验/R1 独立 |
| [PR #652 MMP 评审](pr-652-mmp-review.md) | 停拉流关闭、重入卸载与自然结束 | 首审三项 P2，一次 review 后根因修复与独立复评；父项/R1 独立 |
| [PR #651 MMP 评审](pr-651-mmp-review.md) | POSIX 两层私有容器与 canonical 拒绝 | 独立全矩阵无 P0–P3；真实 Host/Git/重开与同 fd 反例，Windows/R1 独立 |
| [PR #650 MMP 评审](pr-650-mmp-review.md) | 共享投影 put→replace 状态与完整内容 | 独立全矩阵无 P0–P3；行为反例与最终版本门禁，父项/R1 独立 |
| [PR #627 MMP 评审](pr-627-mmp-review.md) | 启动/设置恢复、旧版确认收据只读与撤权围栏 | 三路独立全级别复核、真实回归及定向变异；人验/R1 独立 |
| [PR #625 MMP 评审](pr-625-mmp-review.md) | 无消费者 UI 包装退役、活跃装配与浏览器证据 | 完整风险矩阵、独立复评与当前 head 条件 rebase 收尾；人验/R1 独立 |
| [PR #623 MMP 评审](pr-623-mmp-review.md) | 当前存储世代、观察版本派生与三维主体隔离 | 完整风险矩阵、独立复评与当前 head 条件 rebase 收尾；人验/R1 独立 |
| [PR #618–#621 MMP 批次](2026-11-11-pr618-pr621-mmp-review.md) | 正则安全、Host 私有数据、来源排期与只读 Timeline | 独立全级别矩阵、真实组合验证与逐当前版本条件 rebase 收尾 |
| [PR #600 MMP 评审](pr-600-mmp-review.md) | Storage 快照、事务句柄与基础套件正控制 | 无 P0–P3；独立行为反证与当前版本门，工程验收不代替人验/R1 |
| [PR #601 MMP 评审](pr-601-mmp-review.md) | 真实 Git、文件 SQLite 与 Start Work 补偿/重启 | 无 P0–P3；独立行为反证与当前版本门，工程验收不代替人验/R1 |
| [PR #602 MMP 评审](pr-602-mmp-review.md) | 原生父子 Issue 四方向只读纵线 | 无 P0–P3；#594 工程叶接受，#543 安装人验独立 |
| [PR #600–#602 批次](2026-11-10-pr600-pr602-mmp-review.md) | Storage 隔离、持久恢复证据与原生层级 | 独立完整矩阵、18 项行为反证；逐当前版本条件 rebase 收尾 |
| [2026-11-10-pr586-pr592-mmp-review](2026-11-10-pr586-pr592-mmp-review.md) | 配置字段、Markdown 引用、权限因果票据与双向阻塞观察 | 首轮无 P0/P1，三项 P2 与一项 P3 按独立修复复评、当前版本门禁和直接条件授权收尾 |
| [2026-11-09-pr583-pr585-mmp-review](2026-11-09-pr583-pr585-mmp-review.md) | Draft 身份、Host 卸载与 CI 读取观察 | 首审两项 P2，逐当前版本修复/独立复评与条件 rebase 收尾；人验/R1 独立 |
| [2026-11-09-pr568-pr581-mmp-review](2026-11-09-pr568-pr581-mmp-review.md) | 已确认/创建时负责人意图与跨项交付总览 | 三项 P2 及托管竞态已独立修复复评；AB 已 rebase 合并，C 当前版本条件门与人工接受独立 |
| [2026-11-07-pr571-pr579-mmp-review](2026-11-07-pr571-pr579-mmp-review.md) | 五项代码、历史校验、CI 与展示投影精简 | 无 P0/P1；一 P2、一 P3 修复独立复评，逐当前 head 条件 rebase 收尾；产品/R1 另计 |
| [2026-11-07-pr559-pr565-mmp-review](2026-11-07-pr559-pr565-mmp-review.md) | 持久运行身份、执行设置恢复、来源编号与原生 PR 关联五闭环 | 首轮一 P1、三 P2、一 P3；分派根因修复、独立复评及逐当前 head 条件收尾，安装与 R1 接受另计 |
| [2026-11-06-pr549-pr551-mmp-review](2026-11-06-pr549-pr551-mmp-review.md) | 明确任务交接、原生 Draft 与 Markdown 阅读三个工程闭环 | 首轮无 P0/P1；两项 P2 修复、独立复评及当前版本条件收尾，人工接受另计 |
| [2026-11-02-approved-pr-integration](2026-11-02-approved-pr-integration.md) | 全部开放PR接管、Storage/权限/浏览器栈与CI依赖升级 | 按明确授权逐实际base复评、当前head门禁和rebase回读；产品/R1独立 |
| [2026-11-02-pr501-pr504-mmp-review](2026-11-02-pr501-pr504-mmp-review.md) | 当前指南、Core准则、组合浏览器与持续CI | 各自矩阵与当前head门禁；必要上游栈保持独立验收 |
| [2026-10-30-pr476-pr480-mmp-review](2026-10-30-pr476-pr480-mmp-review.md) | 四项UI反馈、只读范围、连接诊断与详情重排 | 首轮无P0/P1；两P2由本会话修复、独立复评后按逐PR当前门禁与直接条件授权rebase收尾 |
| [2026-10-30-pr464-pr472-mmp-review](2026-10-30-pr464-pr472-mmp-review.md) | 原生 PR 创建、持久意图及运行期访问安全栈 | 首轮两 P1 交原 owner 修复；非阻塞项由评审会话收尾，逐当前 head 复评后 rebase |
| [2026-10-30-pr461-pr463-mmp-review](2026-10-30-pr461-pr463-mmp-review.md) | Host 视觉框架、响应式详情与连接表单三个闭环 | 首轮无 P0/P1；两 P2 与一 P3 修复独立复评，逐 PR 当前 head 门禁及条件授权 rebase 收尾；#446 人类参数确认与发布门保持 |
| [2026-10-29-pr445-pr456-mmp-review](2026-10-29-pr445-pr456-mmp-review.md) | 准入、owner 围栏、Host 身份/profile 与 Demo 指南四闭环 | 首轮全矩阵无新增缺陷；组合2551+7通过；按人类授权逐PR复评后rebase收尾，保留人类产品/发布门 |
| [2026-10-29-pr441-pr443-mmp-review](2026-10-29-pr441-pr443-mmp-review.md) | 重复成员契约、工作树冲突、准确可读列表三闭环 | 首轮无 P0/P1；#441 唯一 P2 已修复复评，最终门禁与授权串行收尾见记录 |
| [2026-10-28-pr438-pr440-mmp-review](2026-10-28-pr438-pr440-mmp-review.md) | #438–#440 的 MMP 风险矩阵、独立反例与授权收尾 | 无新增 P0/P1；#439 一 P2 回链修正并复评，其余无新增问题 |
| [2026-09-18-mvp-delivery-review](2026-09-18-mvp-delivery-review.md) | 9 个开放 PR（#3 #11 #12 #13 #19 #21 #33 #35 #37）的 MVP 交付评审 | 8 个合并、#37 因两条 P0 暂缓；风险矩阵、38 条行级意见、13 个跟踪 issue（#38–#50） |
| [2026-09-18-stacked-checker-convergence-review](2026-09-18-stacked-checker-convergence-review.md) | 规则语义收敛栈 7 个 PR（#56–#61 #63）的交付评审：逐 PR 锁定 head 与体量证据 | 本轮一个都不合并——1 条 P0、7 条 P1；队列首位自身带 3 条 P1，事实上堵住整条队列 |
| [2026-09-18-rule-semantics-stacked-review](2026-09-18-rule-semantics-stacked-review.md) | 同一栈（#60 #56–#59 #61 #63）的 MVP 交付评审：批次划分、合并顺序假设与合并并集模拟 | #61 存在未解决的 P0/P1 而 Blocked；其余 6 个可继续排队，并给出 #61 的可复现修复路径 |
| [2026-09-20-pr37-pr61-rereview](2026-09-20-pr37-pr61-rereview.md) | PR #37 / #61 的合并后续栈复评，只复评当前 head | #37 Blocked（新增 P1）；#61 无新增 P0/P1，可在满足批准门禁后继续合并 |
| [2026-09-21-pr37-mvp-review](2026-09-21-pr37-mvp-review.md) | PR37 最新 head 的最终复评与合并收尾 | P0–P2 无新增阻塞项；已 rebase、归档并 rebase merge |
| [2026-09-23-mvp1-batch-review](2026-09-23-mvp1-batch-review.md) | MVP-1 三交付批次剩余四个 PR（#158 #159 #160 #161）的第二轮 MMP 交付评审：并集预演、P1 独立复现、34 条行级意见 | #159、#158 修复后合并；#160（2 × P1）与 #161（1 × P1）本轮不合并；follow-up #176–#178 |
| [2026-09-24-start-work-batch-review](2026-09-24-start-work-batch-review.md) | Start Work 批次 #160（第三轮）→ #161（第三轮）与 #185（第一轮）：两种顺序的并集预演、P1 的 base / head / 并集对照复现、33 条行级意见 | #185 改 `Refs #183` 后合并；#160（2 × P1）与 #161（叠在其上）本轮不合并；follow-up #192–#194 |
| [2026-09-26-mmp-round5-batch-review](2026-09-26-mmp-round5-batch-review.md) | SQLite v1 栈第五轮（#121–#175）与 Start Work 栈第四轮（#160 → #161）：两栈两种顺序的并集预演、五条 P1 的独立复现、101 条行级意见、L1–L4 的修复与合并 | #121 / #122 / #157 / #167 修复后合并；#170（1 × P1）、#175（2 × P1）、#160（2 × P1 + 体量）不合并，#161 受 #160 阻塞；新开 #201–#204 |
| [2026-09-26-pr-175-mmp-round6](2026-09-26-pr-175-mmp-round6.md) | SQLite v1 栈第六轮（#170、#175，栈顶收口）：逐合并点门禁、第五轮三条 P1 的复核、防丢内容对照、两条非代码 P1 的定级与就地修复、跨层计划归档；#170 的逐层记录见 `2026-09-26-pr-170-mmp-round6.md` | 无 P0 / P1 代码问题；修复后依次合并 #170、#175；#164、#120 关闭，#28、#5 保持 `Refs`，待人类伙伴决定 |
| [2026-09-26-start-work-stack-round6-review](2026-09-26-start-work-stack-round6-review.md) | Start Work 栈第六轮（#208 → #160 → #209 → #161）：两次并集预演（含评审期间合入的 #170 / #175）、第四轮 P1「只修了一半」的 base / head / 栈顶复现、子评审分歧的字面裁决、24 条行级意见 | #208 修复后合并；#160（1 × P1）不合并，#209 / #161 叠在其上不合并；新开 #211 |
| [2026-09-29-pr237-pr240-mvp-review](2026-09-29-pr237-pr240-mvp-review.md) | #237 与 #240 当前 head 的 Start Work 恢复及观察版本载体评审；两处故障边界独立复现 | #240 旧 SQLite 载体导致规范新观察静默丢弃（P1，暂缓）；#237 冲突后列表故障误报确定失败（P2，非阻塞） |
| [2026-09-30-pr239-pr240-rereview](2026-09-30-pr239-pr240-rereview.md) | #239 / #240 更新到 `main@699d715` 后的全矩阵复评；独立核对旧意见修复、引用负对照与迁移竞态 | 上一轮阻塞均已消除；两条 PR 各余一个非阻塞 P2；合并时须处理 docs 索引冲突与 #203 证据矩阵刷新 |
| [2026-09-30-pr238-pr241-pr244-pr245-mmp-review](2026-09-30-pr238-pr241-pr244-pr245-mmp-review.md) | 工作区更新后的四条当前 head 评审、跨 PR 交接、独立反例及 #239/#240 授权合并收尾 | #238/#244/#245 经授权修订、整理后 rebase merge；#241 经P3修订、按三个交付物整理后rebase merge，#70关闭 |
| [2026-10-02-pr251-pr253-mvp-review](2026-10-02-pr251-pr253-mvp-review.md) | Start Work SQLite 栈 #251（仓库身份种类，#195）→ #253（写前登记与 ack 后诚实结算，#187/#188）的第一轮评审：两次并集预演、四条 P2 的 base / head 对照复现、25 条行级意见、TD-009 裁决 | 无 P0 / P1；#251 五条 P3，#253 四条 P2 + 十六条 P3；TD-009 随 #221 处理；合并顺序 #251 → #253，均需先更新到 main |
| [2026-10-03-pr255-pr259-mvp-review](2026-10-03-pr255-pr259-mvp-review.md) | #255（连接实现身份与原子挂载，#197）、#256（只读工作项列表，#129）、#259 → #257（工程投影完整来源与全域 writer，#249）第一轮评审：四 PR 并集预演、P1 与六条 P2 的 base / head 对照复现、22 条行级意见、两轮修复复评与合并后回读 | #255 一条 P1（与 main 组合后 fixture 种类被拒），其余只有 P2 / P3；全部修复后按 #259 → #257 → #256 → #255 rebase merge；合并后首次全域重算清空 8 条 `unreferenced`；跟进 #261 |
| [2026-10-04-pr264-pr266-mvp-review](2026-10-04-pr264-pr266-mvp-review.md) | #264（同步游标工作区三元键，#189）、#265（未登记工作项的类型化拒绝，#196）、#266（工作区读取完整生产链，#178）第一轮评审：两种顺序的并集预演、索引分区错位的单独核对、撕裂读的 base / head / 并集复现与降级、修复的独立复评、按次序合并与合并后回读 | 三条都只有 P3（19 条行级 + 1 条 PR 级），全部修订或移交 #218 / #199 / #229 后 rebase merge；复评另修 3 条 P3；#264 / #265 合并前未整合提交（流程偏差，已记录）；TD-024 由人类裁定并入 #218，TD-022 账本作用域留给人类决定 |
| [2026-10-07-pr268-pr269-mvp-review](2026-10-07-pr268-pr269-mvp-review.md) | #268（GitHub Project 原生字段只读与映射归一，#133，精简重写）与 #269（统一只读详情与 canonical 深链，#130，ADR-0010）第二轮评审：两种顺序的并集预演与自动合并语义核对、上一轮 P1 按原条件复核、P2 行为缺陷的 base / head 对照复现、17 条行级意见；第一轮的跨 PR 并集记录见 `pr-268-270-cross-review.md` 与 `pr-269-mmp-review.md` | 两条都无 P0 / P1，均 APPROVE；#268 四条 P2（含 Host 写入被同步覆盖的承接、可空 `optionId`）、#269 一条 P2（fixture 列表路由无 scope 门）；两条修复本身各经独立复评后再修 P3；经人类批准按 #269 → #268 rebase merge，合并后 main 树与批准的 head 相同，#130 / #133 关闭，承接 #71 / #229 / #273 / #274 |
| [2026-10-09-pr286-pr295-mmp-review](2026-10-09-pr286-pr295-mmp-review.md) | #286、#288、#295 → #289、#287、#290、#291、#292、#293 九个 PR 的 MMP 交付评审：四组并集预演、栈底只写自己事实的 P1 三点对照、UTC-only 判别力与相对 base 的判别力回退、修复本身的独立复评、人类指定 owner 后由评审会话整合与合并 | #295 一条 P1（修复后合并），其余无 P0 / P1；九个全部 rebase merge，#274 / #205 / #279 / #232 / #199 / #220 / #219 / #221 / #222 关闭，接线承接 #297；夹具、约定与经验的沉淀由 #298 跟踪 |
| [2026-10-26-pr401-pr404-mmp-review](2026-10-26-pr401-pr404-mmp-review.md) | #401/#402/#403/#404 四能力 MMP 评审与收尾 | 首轮无 P0/P1；两条 P2、两条 P3，修复、独立复评与最终整合证据见记录 |
| [2026-10-27-pr406-pr409-mmp-review](2026-10-27-pr406-pr409-mmp-review.md) | 安装包、仓库绑定、Start Work、谱系四能力 MMP 评审 | 初审无P0/P1，两P2与两P3；修复、独立复评、组合验证及授权整合见记录 |
| [2026-10-27-pr410-pr412-mmp-review](2026-10-27-pr410-pr412-mmp-review.md) | 字段映射、Harness 执行安装、一致规划刷新三能力 MMP 评审 | 无 P0/P1，四项 P2 已修复；独立复评、2157+7 组合、28 项变异与授权串行交付见记录 |

| [2026-11-03-pr512-pr525-mmp-review](2026-11-03-pr512-pr525-mmp-review.md) | 安全正文、详情还原、表格链和原生关联链的 MMP 交付评审与授权收尾 | 首轮两项 P1、两项 P2；修复独立复评、当前组合/安装/逐层门禁与合并回读见记录 |
| [2026-11-04-pr534-pr541-mmp-review](2026-11-04-pr534-pr541-mmp-review.md) | 浏览器执行恢复、实装备份、Core边界审计与Host策略准入四闭环 | 初审唯一P2链接已修复复评；逐实际main、当前head门禁与条件授权rebase收尾，R1/UAT保持独立 |
| [2026-11-04-pr529-pr531-mmp-review](2026-11-04-pr529-pr531-mmp-review.md) | 工作区状态、Core命名空间及Start Work事实一致性的独立矩阵、六顺序组合与授权收尾 | 初审两条P2与一条P1均修复、独立复评；最终3582+8+42通过，逐条当前head门禁和合并回读见记录 |

单 PR 的记录（`pr-NN-mvp-review.md`、现行的 `pr-NN-mmp-review.md` 与 `2026-09-21-pr-NN-risk-matrix.md`）同样放在本目录，但不进上表——判据就是上面那条：**跨多个 PR、且删掉之后接手的人会缺失决策依据**的才登记。

记录按 `PLANS.md` §3 的 ExecPlan 章节写——评审本身也是一次有批次、有验收、有决策的工作。

2026-11-02：PR #486/#487/#488 的独立矩阵分别见 `pr-486-mmp-review.md`、`pr-487-mmp-review.md`、`pr-488-mmp-review.md`。#486/#488 为原生栈，#487 独立；按当前 main 先收尾该栈，再接合 #487，产品树须保持已验证组合。用户仅在无 P0/P1 且修复独立复评通过时授权这三条 rebase merge；不变更规划 Status 或原生依赖。

- [PR #552 安装态验收文档交付评审](pr-552-mmp-review.md)：原验收证据身份、固定测试核销、修复PR归属与R1保留边界。
- [PR #552 当前main独立复审](2026-11-07-pr552-mmp-rereview.md)：P0–P3矩阵、两项P2修复与计划归档，保留安装和发布接受边界。
