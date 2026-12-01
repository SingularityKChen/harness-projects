# 合并队列

本文档回答一个问题：评审队列里这些还没合并的 PR，应该按什么顺序合并，遇到冲突时怎么处理。**验收标准**：一个没有上下文的人只读这份文件，不打开任何一个 PR 描述，就能把队列合并完。

## 1. 为什么需要这份文件

2026-09-18 完成的一轮评审留下 9 个开放 PR，那一轮的合并顺序**没有任何长期载体**——只活在 PR 描述里，而 PR 描述不是仓库内容：它不受 `AGENTS.md` 的文档规范约束，也不会随 `git checkout` 出现在工作区里，下一个接手的人只能一个个点开 PR 去拼凑。实测发现当时同时存在三份互不一致的说法：

- PR #12 的 ExecPlan 冻结了 `#12 → #19 → #21 → #35` 四个 PR 的顺序；按这个顺序 #35 排在 #33 之前，但那时 #35 的 ExecPlan 链接指向一份还没合并的文件，是悬空的。
- PR #33 的 `Interfaces and Dependencies` 只给出了第 1–6 位，没提后面的 PR。
- PR #35 的描述说自己排第 9 位；PR #37 没有说明自己的位置。

更严重的是，「无冲突」的声明本身有一处是错的：PR #33 说已经用 `git merge-tree` 预演过并确认无冲突，但那次预演只针对 #3（#3 改的是 `docs/README.md` 的 Completed 表）。而 #12 同样改 `docs/README.md`，且它替换的是 Active 表里与 #33 相同的那一行占位；#33 要求排在 #12 之后，也就是说被预演的根本不是它实际会先遇到的那个 PR。实测证实了这处冲突（完整记录见第 5 节）。

这三个事实指向同一个结构性问题：**合并顺序与冲突预演结论是易失状态**，只存在于个别 PR 作者的记忆或某一次会话里，下一个接手的人（人或 agent）无法从仓库内容把它重建出来。这份文件把它变成持久状态：谁排第几、依赖谁、已知会在哪里冲突、冲突怎么解，都在第 4 节的表里，随每一次合并更新。

## 2. 怎么用这份文件

### 2.1 顺序怎么定

一个 PR 的位置由它的「依赖」决定，不是由 PR 编号或提出时间决定：

- 如果 PR X 声明依赖 PR Y——无论理由是 X 的 ExecPlan 链接在 Y 合并前是悬空的，还是两者改了同一处内容——X 必须排在 Y 之后。
- 互相没有声明依赖的 PR，彼此顺序不限；但一旦为实际合并选定了一个顺序，必须把它写回第 4 节的表格，不能只停留在执行者的记忆或某一次会话里——那正是第 1 节要修的问题的最小复现。
- 新 PR 加入队列时，在第 4 节插入新的一行，并重新核实排在它之后的每个 PR 的「依赖」列是否需要跟着变化。

### 2.2 怎么验证一条「无冲突」声明

2026-09-18 那次失败的根因不是没做预演，而是**预演的对象选错了**：#33 声明自己排在 #12 之后，却只对 #3 做了预演。由此得到的规则是——

> 一个 PR 的「无冲突」声明，必须对**它在这张表里声明的合并位置之前的每一个 PR**做预演；不能只挑其中一个看起来相关的对象。

预演不是对某一个分支跑一次 `git merge-tree` 就结束，而是在一次性的 clone 里，按第 4 节当前的顺序从位置 1 开始依次把排在前面的分支变基上去，模拟出"这些 PR 都已经合并"之后的状态，最后再看自己的分支能否干净地接上去：

```bash
# 在会话的临时目录里建一次性 clone；不要在真实 worktree 或 .worktrees/ 下做
git clone https://github.com/SingularityKChen/harness-projects.git <临时目录> && cd <临时目录>
git checkout -B queue-tip origin/main   # 代表"排在自己前面的 PR 都已合并"的假想 main

# 对第 4 节里排在自己前面的每一个 PR，按位置从 1 开始依次执行：
git checkout origin/<该位置的分支>
git rebase queue-tip                    # 冲突会在这一步出现，而不是留到最后一步才发现
git branch -f queue-tip HEAD && git checkout queue-tip

# 排在前面的 PR 都"合并"完之后，最后变基自己的分支，这一步的结果才是真正要看的
git checkout origin/<自己的分支>
git rebase queue-tip
```

预期输出：没有冲突时 `git rebase` 静默成功，工作区回到 `queue-tip` 之上；有冲突时会打印 `CONFLICT (content): Merge conflict in <file>` 并把 rebase 停在中间状态，此时正确的做法是记录下冲突文件与冲突原因，写回第 4 节的「已知冲突点与解法」列，而不是就地强行解决后当作没发生过。

这个循环比对单个分支跑 `git merge-tree` 更贵，但它验证的是规则要求的那个命题；用 `git merge-tree <merge-base> A B` 做的是另一个更便宜、但严格弱于它的命题——"A 和 B 两者本身干净"，不代表"A 排在 B 声明的位置上能干净合并"，2026-09-18 的失败正是把弱命题当成了强命题的证明。

### 2.3 GitHub 的 rebase merge 拒绝时怎么办

本仓库的分支保护只允许 rebase merge（`AGENTS.md` §8.3 第 4 条）。GitHub 的 "Rebase and merge" 按钮只在**变基本身能自动完成**时可用——它不会替你解决冲突，冲突时按钮不可用或直接报错拒绝。这时必须本地变基、手动解决、再强推：

```bash
git fetch origin
git checkout <自己的分支>
git rebase origin/main
# 出现冲突：按第 4 节该行「已知冲突点与解法」列处理；
# 目前观察到的形态全部是"两边都保留"——两处改动都留下，按小节手动拼合
git add <冲突文件>
git rebase --continue
pnpm verify                              # 变基会改变文件内容，必须重新验证；期望：typecheck 与全部测试通过
node scripts/workflow-check.mjs          # 期望：no findings，exit 0
node scripts/rule-checks.mjs disclosure  # 期望：机械扫描通过，exit 0
node scripts/rule-checks.mjs size        # 期望：文档/代码行数都在 AGENTS.md §8.3 的上限内，exit 0
git push --force-with-lease origin <自己的分支>
```

用 `--force-with-lease` 而不是 `--force`：如果远端分支在此期间被别人或另一个 agent 会话推过新提交，`--force-with-lease` 会拒绝覆盖，`--force` 不会。推送后 PR 页面的 "Rebase and merge" 按钮应变为可用；谁有权限执行合并见 `AGENTS.md` §8.3 第 3 条——禁止自行合并，是否合并由人类伙伴决定。

合并完成后：把第 4 节对应行标记为已合并（注明日期与最终落在 `main` 上的 commit SHA），并对**下一个**还未合并的 PR 重新核实一次「无冲突」声明——它现在要对的是真实的 `origin/main`，不是预演时的假设状态。

### 2.4 PR 前与最终 push 前的提交整理

开 PR 前、以及最终 push 前，执行一次提交整理：删除临时调试和 fixup，把同一批次收敛成可独立审阅的提交序列；整理后重新运行本批验证、敏感信息检查和体量检查。分支已推送时先创建恢复锚点：

    git fetch origin
    git ls-remote origin refs/heads/<自己的分支>
    git branch backup/<自己的分支>-before-reorg <当前本地 head>
    git range-diff origin/main...<旧 head> origin/main...<整理后 head>
    git push --force-with-lease=refs/heads/<自己的分支>:<旧远端 head> origin <整理后 head>:refs/heads/<自己的分支>

push 后必须回读当前 PR head/base、CI、issue 关联和 review threads。draft PR 只有在最终 head 的 checks 通过后才执行：

    gh pr ready <n>
    gh pr view <n> --json isDraft,baseRefName,headRefOid,mergeable,mergeStateStatus
    gh pr checks <n>

如果 PR 已经是 ready，仍然要回读；不要把旧 head 的 ready 状态当作新 head 的验收证据。

## 3. 队列表的列

| 列 | 含义 |
|---|---|
| 位置 | 合并顺序；同一数字范围内的多个 PR 表示互不依赖、可任意排列（见 2.1）。非数字取值只允许「本轮不合并」，用于范围已确定但当前不参与排队的 PR，理由写在「已知冲突点与解法」列；不允许「待定」——它不落在这两类里的任何一类，会让按位置顺序读表的人卡住 |
| PR | PR 编号与它在 ExecPlan 里的批次代号 |
| 分支 | head 分支名 |
| 交付 | 这个 PR 独立构成的能力闭环，以及它关联（`Closes`）的 issue |
| 依赖 | 必须排在它之前合并的 PR，及依赖的理由 |
| 已知冲突点与解法 | 预演或实测发现的冲突文件/小节，以及采用的解法（目前观察到的都是"两边都保留"） |

## 4. 当前队列

### PR #706 → #701（2026-12-01，原生栈 #707）

人类在本会话直接采纳“采用你优化后的方案1”：同 canonical 根单可写 Host，租约覆盖真实 raw 写生命周期，同 Host 多项目/多客户端保留，先交付独立前置能力再消费。该工程栈不写 Planning blocked-by/blocking，也不关闭 #191/#683 或替代 R1。

| 位置 | PR / 交付 | 当前证据与下一道门 |
|---|---|---|
| 1（最终版本门） | #706 / Host owner 与可撤销 proof，Refs #682 | 冻结产品 f6b7875b 的完整独立 P0–P3 矩阵无发现、四项变异 KILLED/还原、实际 Windows 普通用户与 Node24 packed、完整 verify/CI 通过；初始 APPROVE 为 6130932992。计划已在合并前归档，父任务整理文档提交并最终 push 后须重新锁 head/base、checks/threads/批准、规模与实际 closingIssuesReferences=[]；不预写 merge 成功。 |
| 2（消费验收） | #701 / 同 key pending 精确意图与 proof 消费，Refs #682 | 接合 #706 的真实产品/接口，完成原两 P1 的修复独立复评、真实 Host 屏障与当前 head CI；不可从前置通过推导 F2 关闭。#706 合入后在真实 main 上重新接合，再执行该层版本门。 |

控制依据为 [Host owner 归档计划](../exec-plan/completed/2026-12-01-host-data-root-owner.md)、[#706 独立评审](../review/pr-706-mmp-review.md) 与[跨批记录](../review/2026-12-01-pr690-pr701-mmp-review.md)。仅 rebase merge；原生 stack 使用本文件既有服务端合并规则，CLI 不共享 worktree 本地 catalog 时由父任务在各 owner 检出操作 Git、用服务端 link 保持栈，不升级工具。每层最终 push 后回读，#706 文案已将 parser 误识别的否定关闭句改为 remain open，并以实际空关闭关联为准；#682/#191/#683 均保持 OPEN。

### PR #670 → #672；#671/#673 先修复（2026-11-22）

人类在本评审会话点名四个 PR，授权无阻塞项修复、独立复评、归档、核对 issue 后 rebase 合并；有 P0/P1 的项交原实现会话修复再复审。顺序只用于工程接合，不建立 Planning 依赖。评审阶段新增各自记录与索引是人类直接要求，扩展原实现期文件白名单，不改变生产范围。

| 位置 | PR / issue | 当前事实与下一道门 |
|---|---|---|
| 已合入 1 | #670 / #396 | 2026-11-22 rebase `57a0f51745e4530cbfd2cded0c99a2f26f804b36`；#396 CLOSED；三项 P3 修正独立复核、最终 head 门通过。 |
| 已合入 2 | #672 / #314 | 2026-11-22 rebase `4907adaaae126a8063ba62b1110b6afcd97db74b`；#314 CLOSED，最终 head 门与合入树已核对。 |
| 已合入 3 | #671 / #138 | 2026-11-22 expected-head rebase `520ef1d7ccf1b836470699dfc20510127101a64d`；批准 head `2a1870cc` 的树与合入树相同，Linux 测试口径已修，Refs #138 保持 OPEN。 |
| 4（最终门） | #673 / #191 | 四轮技术修复与独立复评通过；接合 #671 真实 main 时保留双方评审索引和队列，7 个自身代码/测试 blob 不变。按已授权流程回读当前 head 的 CI、全部线程、issue 关联和 Bot 批准，再 expected-head rebase；Refs #191 保持 OPEN，余项无 owner。实际结果用 `gh pr view 673 --json state,headRefOid,mergeCommit` 回读，不预写合并 SHA。 |

各 PR 的完整矩阵、反例和局限在 `docs/review/pr-<n>-mmp-review.md`。每次合入后 fetch 真实 main 再接下一条；当前结果用 `gh pr view` / `gh pr checks` 回读，旧 head 的结论不冒充新版本批准。规划 Status、父项和 MMP/R1 人类接受保持独立。

### PR #650 → #651 → #652（2026-11-16）

本评审会话人类直接点名 #650–#652，条件授权无 P0/P1 的项由评审方修复、复评、归档和核对 issue 后 rebase 合并。三路首审均无 P0/P1；#652 三项 P2 一次提交于同一 APPROVE review，随后重开原计划做根因修复。顺序只用于真实 main 接合，不新增规划依赖。

| 位置 | PR / issue | 接合与门禁 |
|---|---|---|
| 已合入 1 | #650 / #634 | rebase merge `28aff71baf0cb056d842f66559b47304ea9a87a0`；#634 CLOSED，合并树逐字等于当前批准头。 |
| 已合入 2 | #651 / #648 | rebase merge `b70401740fe5d353c864f74e1a44b352d8bff138`；#648 CLOSED，同上。 |
| 3 | #652 / #649 | 接合前两条真实 main；三项 P2 修复须独立复评，当前版本批准、Fast Gate、全部线程与双向关联通过后以预期 head rebase 合并。 |

各自矩阵与证据在 `docs/review/pr-<n>-mmp-review.md`。每条合入后 fetch 真实 main，下一条保留所有 Completed/Review 索引；共享历史更新前保留 `refs/backup/pr<N>-before-mmp-review-20261116`，推送用精确 old head lease。#651 的重放仅 review 索引冲突，保留两行且技术 blob 不变；实际完整回归结果见其记录。规划 Status、父 #201/#338、Windows 与 R1 接受保持独立。

### PR #623 → #625（2026-11-12）

人类在本次评审会话逐个点名两 PR，直接条件授权非阻塞修复、独立复评、归档、核对 issue 后以 rebase 合并。风险矩阵见 [#623 记录](../review/pr-623-mmp-review.md)；#625 的记录随其独立 PR 进入 docs/review。两者没有技术依赖，顺序只用于真实 main 接合，不建立 Planning 关系。

| 顺序 | PR / issue | 当前版本门 |
|---|---|---|
| 1（已合并） | #623 / #415、#416 | 2026-11-12 rebase `3b86d30f401e`；两 issue CLOSED，合入 tree 与批准 tree 相同 |
| 2 | #625 / #453 | 接合 #623 后真实 main，保留双方 Completed/Review 索引；组合窄验证、当前 Fast Gate 与批准后 expected-head rebase |

原始发布 head 保存在 `refs/backup/pr<N>-before-mmp-review-20261112`。最终 push 采用精确 old-head lease；每次重新读取 head/base、全部 checks/threads、双向 issue 关联与当前批准。合入后核对 MERGED、issue state 与 tree。#223/#224/#413、安装人验、Planning Status 和 R1 各自保留接受权。

### PR #618 → #619 → #620 → #621（2026-11-11）

用户直接条件授权、全矩阵和组合证据见 [本轮记录](../review/2026-11-11-pr618-pr621-mmp-review.md)。只有 #620 → #621 是原生 stack #622，其余顺序用于工程接合，不建立 Planning 依赖。

| 位置 | PR / issue | 接合与门 |
|---|---|---|
| 1（已合并） | #618 / #617 | 2026-11-11 rebase `dc69d1c2d74d`；#617 CLOSED；合入 tree 等于批准 tree |
| 2（已合并） | #619 / #597 | 2026-11-11 rebase `2e45676ef8c2`；#597 CLOSED；合入 tree 等于批准 tree |
| 3（已合并） | #620 / #606 | 2026-11-11 rebase `9ab95c499947`；#606 CLOSED；合入 tree 等于批准 tree |
| 4 | #621 / #607 | 已接合前三项真实 main，完整产品树等于已测组合；本层最终 head 独立复评/当前 CI/批准后 expected-head async rebase，结果以远端回读为准 |

初始发布 head 保存在 `refs/backup/pr<N>-before-mmp-review-20261111`。文档索引冲突保留双方；产品变更退回独立评审。每条最终 push 用精确 lease，重新回读 head/base、全部 checks/threads、双向 issue 及批准；合入后核对 MERGED 与 main tree。#338/#147/#599、Planning Status 和 R1 继续单独验收。

### PR #600 → #601 → #602（2026-11-10）

用户直接条件授权、风险矩阵与独立复评见 [本批记录](../review/2026-11-10-pr600-pr602-mmp-review.md)。原始三个 main PR 无代码依赖；顺序用于组合验收和文档索引接合，不建立 Planning 依赖。

| 位置 | PR / issue | 实际接合与门 |
|---|---|---|
| 1（已合并） | #600 / #311、#426 | 无 P0–P3；当前 CI/批准通过，rebase `27bca4c2`，两 issue CLOSED；合入 tree 等于批准 tree。 |
| 2（已合并） | #601 / #141 | 接合真实 #600 main，独立 9/9、当前 CI/批准通过，rebase `62bac076`，#141 CLOSED；tree 相同。 |
| 3 | #602 / #594 | 接合实际前两项 main；保留双方 review 索引，完整产品/测试 blob 等于前序预演；相关验证、独立复评、当前 head 托管/批准门和双向 issue 回读后，以 expected head rebase 合并。 |

每个已发布初始 head 保存于 `refs/backup/pr<N>-before-mmp-review-20261110`；整理为一条可独立回滚的 Conventional Commit，最终 push 使用精确 old head lease。逐次重新读取 head/base、完整 checks/threads、当前批准和 issue 关闭关联，合入后读回 merge commit、issue state 与 tree；#543、#201、#304/#554、Planning Status 与 R1 独立。`gh pr view <N> -R SingularityKChen/harness-projects --json state,headRefOid,baseRefOid,mergeCommit,closingIssuesReferences` 为最终易失状态的重算入口。

### PR #586、#588、#592 → #590（2026-11-10）

直接点名的用户条件授权、完整矩阵和整合证据见 [本轮记录](../review/2026-11-10-pr586-pr592-mmp-review.md)。只有 #592 → #590 是必要原生 stack #593；其他操作顺序不新增 Planning 依赖。

| 位置 | PR / issue | 接合与门 |
|---|---|---|
| 1（已合并） | #586 / #309 | 当前 head 门通过；rebase `34baaa35`，#309 CLOSED；合入 tree 等于批准 tree |
| 2（已合并） | #588 / #587 | 两项 P2 修复独立复评、当前 head 门通过；rebase `2c7bdf7e`，#587 CLOSED；tree 相同 |
| 3（已合并） | #592 / #591 | 当前 head 门通过，原生 async 明确 rebase；`938789c6`，#591 CLOSED；tree 相同 |
| 4 | #590 / #589 | unavailable 反馈 P2 与归档路径 P3 修复独立复评；消费已合入父协议并完整回读 |

各已发布初始 head 保存在 `refs/backup/pr<N>-before-mmp-review-20261110`。每次最终 push 都用精确 old head lease，核对完整产品/测试 blob、当前 CI/PR Fast Gate、批准、全线程和双向 issue 关联，只执行带预期 head 的 `merge_method=rebase`；native stack 成员使用 async 端点。每条合入后 fetch 实际 main 再重放后续层，不继承旧 head 的批准或旧 CI。合并结果以 `gh pr view <n> --repo SingularityKChen/harness-projects --json state,mergeCommit,headRefOid` 与 issue state 回读，不预写未来 SHA。#539/#543 人验、#459/R1 与 Planning Status 不由本轮工程动作接受。

### PR #583 → #584 → #585（2026-11-09）

直接条件授权与完整矩阵见[本批记录](../review/2026-11-09-pr583-pr585-mmp-review.md)。三个独立 main PR，不建立原生 stack 或 Planning 依赖。初始完整前序已在仓库外 clone 预演；每条合入后以真实 main 重核。

| 位置 | PR / issue | 接合与当前版本门 |
|---|---|---|
| 1（已合并） | #583 / #283 | P2/P3 修复独立复评；当前批准/门禁通过，rebase `1c28c7fc`，#283 CLOSED，合入树相同 |
| 2（已合并） | #584 / #422 | P2诊断修复及独立复评；实际新main完整3775项和当前批准/门禁通过，rebase `e3e37adc`，#422 CLOSED，合入树相同 |
| 3 | #585 / #435 | 实际前两项main接合，两个Host冲突联合、索引自动联合；三个永久探针，verify3799/Chromium77及独立52项/六变异通过；最终当前head门后rebase |

原 head 保存在 `refs/backup/pr<N>-before-mmp-review-20261109`；最终 push 用精确 lease，回读当前 head/base、全部 checks/threads、双向 issue 与 Bot 批准，以 expected head SHA rebase merge。UAT、ADR Accepted、Planning Status 与 R1 不随合并接受。

### PR #568 → #581 与 #569（2026-11-09）

直接条件授权与风险矩阵见[本轮记录](../review/2026-11-09-pr568-pr581-mmp-review.md)。仅 #568 → #581 是原生 stack #582；#569 独立，工程顺序不创建 Planning 依赖。

| 位置 | PR / issue | 接合与门 |
|---|---|---|
| 1（已合并） | #568 / #567 | 候选失败反馈 P2 修复与独立复评；用户明确代码1000硬上限，最终980；689fb170 PR CI和当前批准/线程/issue通过，原生rebase合并8b6cd5d1，#567 CLOSED |
| 2（已合并） | #581 / #557 | b0561f3f继承当前#568并通过PR CI及当前批准/线程/issue，原生rebase合并c2e2f738，#557 CLOSED |
| 3 | #569 / #281 | 前两项真实 main 之后变基；两块谱系文本联合，保留 summary 写区隐藏、scopeKey 与两刷新参数；性能 P2 修复独立复评 |

各已发布初始头保存在 refs/backup/pr<N>-before-mmp-review-20261109。最终 push 后重读实际 base/head、全部 checks/threads、双向 issue 和当前批准；变更产品 blob 即回到验证门。每次合并后读取实际 main，再处理后续。安装、人工 UAT、R1 与 Planning Status 独立。

### PR #559–#561、#564–#565（2026-11-07）

本会话直接条件授权与风险矩阵见 [本轮记录](../review/2026-11-07-pr559-pr565-mmp-review.md)。#561 优先的完整线性预演与原操作序列产品/测试树相同；只有索引并列插入冲突，全部保留。操作顺序不新增规划依赖。

| 位置 | PR / 分支 | 闭环 | 接合门 |
|---|---|---|---|
| 1（已合并） | #561 `feature/source-aware-numbers` | Closes #558；Refs #537 | 2026-11-07 rebase merge `b5ddbca68e1e7da6850e7e2abe1be3fe481160ca`；完整树等于当前批准 head，#558 CLOSED |
| 3（已合并） | #559 `fix/execution-start-identity` | Refs #554 | 2026-11-07 rebase `1ad2411ef7b7e8ef846c98c72a6e352021a9694c`；两P2已修复复评，Refs#554保持OPEN |
| 4（已合并） | #560 `fix/execution-setup-feedback` | Closes #553 | 2026-11-07 rebase `45330b54c7c786f81e3453254210440437e6fd3b`；#553 CLOSED，P2独立复评通过 |
| 2（已合并） | #564 `feature/pull-request-issue-link` | Closes #562 | 2026-11-07 原生 rebase merge `1a621a35d544fca1650d7b380231a76330f569cf`；#562 CLOSED，树等于当前批准 head |
| 5 | #565 `feature/pull-request-issue-choice` | Closes #563 | P1由原owner修复、原评审者独立接受；已接合含前四条的真实main，非docs树与完整已测组合一致，当前head托管/批准门通过后原生rebase合入 |

每层均先备份已发布 head，使用精确 lease，重新核对最终 base/head、产品树、全部 threads、issue 双向关联和当前 CI/批准；#564/#565 使用原生 `merge-async` 并指定 `merge_method=rebase`。当前结果用 `gh pr view <n> -R SingularityKChen/harness-projects --json state,headRefOid,baseRefOid,mergeCommit,closingIssuesReferences` 回读，不能以本表预写未来结果。Planning Status、父项及 R1 不由工程合并接受。

### PR #549–#551（2026-11-06）

人类本会话具体条件授权及风险矩阵见 [本轮评审](../review/2026-11-06-pr549-pr551-mmp-review.md)。三个独立 main 分支；顺序只是合成操作序列，不建立规划依赖。

| 位置 | PR | 分支 | 交付 | 依赖 | 已知冲突点与解法 |
|---|---|---|---|---|---|
| 1 | #549 | `feature/start-work-task-handoff` | #547 明确任务交接 | 无 | 2026-11-06 rebase merge `af4a869555759617bf0e84481766b74741519312`，#547 CLOSED |
| 2 | #550 | `feature/draft-pull-request` | #548 原生 Draft | 无硬依赖 | 2026-11-06 rebase merge `bd7bbbd4e2820b12f1fce474751b42a90f0e06a1`，#548 CLOSED；两份 ABI 保留 task 与 draft 全部断言 |
| 3 | #551 | `fix/markdown-readability` | Refs #538/#542 阅读修复 | 无硬依赖 | 两项 P2 已修复独立复评，最终源码组合验证通过；Completed 索引全保留，当前 head 门禁后 rebase；#538/#542 人工 AC 保持开放 |

仓库外完整前序初始预演已验证冲突范围；最终修复版本重测。每条合入后 fetch 真实 main，重新核对下一条 head/base、产品树、CI/PR Fast Gate、threads 与 issue 双向关联；不沿用旧批准。共享历史恢复锚点为 `refs/backup/pr<N>-before-mmp-review-20261106`，以精确 lease 发布，只用预期 head 的 rebase merge。父项、模型和 R1 不随工程合入接受。

### PR #529–#531（2026-11-04）

本轮评审与人类条件授权见 `docs/review/2026-11-04-pr529-pr531-mmp-review.md`；初始base `f5ae377d98c43ed216f680cb72e5f35d73a2b8e1`。上述三个初始head的六顺序树相同，临时clone线性预演无冲突；当前main移动后仍须逐条重锁，不沿用旧批准。

| 位置 | PR | 分支 | 交付 | 依赖 | 已知冲突点与解法 |
|---|---|---|---|---|---|
| 1 | #529 | `fix/workspace-header` | #528：唯一工作区状态/工具栏 | 无 | 已于2026-11-04 rebase merge：`fa990de0443aa220d96471ed1bb6dced20e715b5`；#528关闭，#446/#449人验保留 |
| 2 | #530 | `chore/core-namespaces` | #418：普通namespace/显式scope | 无硬依赖 | 已于2026-11-04 rebase merge：`fb5e411b33de4e3bcbbeea3c17c1e775e2b46048`；#418关闭 |
| 3 | #531 | `fix/run-result-consistency` | #458：运行事实同源 | 无硬依赖 | 原P1已修并通过独立复评；当前head门禁/批准后rebase merge。`gh pr view 531 -R SingularityKChen/harness-projects --json state,mergeCommit`重建实际状态（期望MERGED）；#215保留 |

### 历史队列（2026-09-18）

五个 PR 属于同一份 ExecPlan（`docs/exec-plan/completed/2026-09-18-rule-semantics-and-checker-convergence.md`）的五个批次，另有两个来自**其它会话**的 PR 与它们交织。

顺序在 2026-09-18 的验收阶段按实测修订过一次，修订理由见位置 1 那一行——它是本文件第 6 节那条新增教训的来源。

| 位置 | PR | 分支 | 交付 | 依赖 | 已知冲突点与解法 |
|---|---|---|---|---|---|
| 1 | #60（Batch E） | `fix/rule-checks-hardening` | Closes #40 #41——发布面扫描补凭据与逐提交扫描，体量分桶修正 | 无 | 改 `AGENTS.md` §8.3/§8.6 |
| 2 | #56（Batch A） | `docs/board-planning-semantics` | Closes #55——`Status` 的规划轴/工程轴定义与九条内置工作流的推导规则 | 无硬依赖 | 不改 `AGENTS.md`；与 **#61 在 `scripts/board-workflow-check.mjs` 上曾硬冲突**，已按裁决把 #61 的模型吸收进本 PR |
| 3 | #57（Batch B，本 PR） | `docs/process-records` | Closes #46 #47——本文件与 `AGENTS.md` §10 的 agent 写入边界 | 无硬依赖 | 改 `AGENTS.md` §10，与 PR-C 的 §9.5 相邻，预期「两边都保留」 |
| 4 | #58（Batch C） | `fix/workflow-check-false-greens` | Closes #38——六类假绿收敛，新增 W7 | 无硬依赖 | 改 `AGENTS.md` §9.5，同上 |
| 5 | #59（Batch D） | `fix/policy-check-hardening` | Closes #39——入口守卫与取值加固 | 无硬依赖 | 改 `AGENTS.md` §8.7，与 §8.6 相邻 |
| 6 | #63（另一会话） | `fix/link-context-stripping` | Closes #62——剥离不生效上下文 | **5**（分支直接叠在 #59 之上） | 叠加分支，#59 之前不可合并；按当前顺序实测变基到此位置时，`docs/exec-plan/completed/2026-09-18-rule-semantics-and-checker-convergence.md` 冲突（两处 hunk：`Progress`/执行期间的偏差起、`Bottom Change Note` 起）——原因是 #56 相对共享种子已经改了同一份文件（87 行新增、16 行删除，非纯追加，详见下文关于种子提交的说明），先于 #63 进入 queue-tip；#63 自己也在同一带追加了内容（41 行）。**解法**：两边都保留；`Progress` 的勾选与「执行期间的偏差」条目以**已经记录完成的一侧**为准，不得被对方带来的旧版本静默覆盖回未完成 |
| 本轮不合并 | #61（另一会话） | `chore/board-invariants` | #45 的运行时半边 | **2**（判定逻辑已并入 #56） | 与 #56 在 `scripts/board-workflow-check.mjs` 上曾是 add/add 冲突（同一 issue #45 的两种切法，见 §6.2 第 1 条），#56 已吸收 #61 的判定逻辑；按此前裁决，#61 需缩成只剩运行时取数与接线两部分并 rebase 到 #56 之后，缩减完成前不进入本轮排队。所需 `PROJECTS_TOKEN` 已存在（`gh secret list -R SingularityKChen/harness-projects` → 创建于 2026-09-18T06:13:44Z；以该命令的实时结果为准，不要假设这个日期不变），不再是阻塞项 |

**为什么位置 1 是 E 而不是 A。** 原计划把 E 排最后。实测发现：五个分支都带着那份 ExecPlan，而未加固的扫描器把计划里**列举误报字面量的那一行**判成真实泄漏——于是在 E 合并之前，另外四个完全合规的 PR 都挂着一个红的 `Disclosure scan`。E 与其余四个没有内容依赖，提前零成本。

本计划文件的**种子提交**在相关分支上逐字节相同——用 `git rev-parse <分支>:docs/exec-plan/completed/2026-09-18-rule-semantics-and-checker-convergence.md` 逐分支比对可重新核实这一点（期望：共享种子提交的分支返回同一个 blob hash），下文只是某一时刻的快照，结论应以重新执行该命令为准，不要假设它长期成立。种子相同是每个 PR 单独看时 ExecPlan 链接都不悬空的原因——这与第 1 节描述的「悬空链接」问题不同；rebase 时 git 按 patch-id 把这个共同的种子提交识别为已应用并跳过。但**不是所有分支都停在种子提交上**：#56（位置 2）相对种子有 87 行新增、16 行删除（净增 71 行，307→378 行，非纯追加）；#63（位置 6）相对它所叠的 #59（同为 307 行的种子）有 41 行纯新增、零删除（307→348 行）——`git diff --stat <分支A> <分支B> -- <上面那条路径>` 可重验这组数字，同样应以重新执行为准。这部分改动都落在这份 ExecPlan 本身，不参与 patch-id 去重。实测结果是 #56 在自己的位置干净变基，真正的冲突出现在更晚的 #63——它的纯追加落进了 #56 已经动过的同一片区域（`Progress`/`Bottom Change Note`），具体冲突点与解法见位置 6 那一行。

这张表由每个批次自己维护：谁最终改了 `AGENTS.md` 的哪个小节，只有该批次的执行者知道确切结果；合并前请按 2.2 的步骤把「预期」验证成「实测」，并按 2.3 的模板记录实际解法与合并后的 commit SHA。

### 4.1 当前远端队列快照（2026-09-20）

上面的历史队列记录了 2026-09-18 的规则语义栈；当前远端开放 PR 只有 #69 和 #37，不能把历史位置直接套用：

| 位置 | PR | head | base | 状态 | 依赖与动作 |
|---|---|---|---|---|---|
| 1 | #69 | docs/repository-guidance @（以刷新命令返回的当前 head 为准） | main | ready，mergeable=true；最新 Rule checks / Issue policy / PR Fast Gate 均成功 | 本 PR 只改根指令和 docs，关联 #68；最终 push 后按 §2.4 回读，等待人类评审，不自行合并 |
| 本轮不合并 | #37 | chore/engineering-state @ b46c095 | main | 远端快照显示 BEHIND，需先 rebase 到当前 main 并重新验证 | 工程状态写入是独立高风险变更；#69 不改它，待其 owner 按当前 head 重新整理和验收 |

刷新此表必须执行：

    git fetch origin
    gh api 'repos/SingularityKChen/harness-projects/pulls?state=open&per_page=100' --jq '.[] | {number,title,draft,base:.base.ref,head:.head.ref,sha:.head.sha}'
    git ls-remote origin refs/heads/main refs/heads/docs/repository-guidance refs/heads/chore/engineering-state

### 4.2 MVP-0 并行堆叠 PR 队列（2026-09-20 起）

这一轮不是"一串待合并的 PR"，而是**三条栈**（详见 `docs/exec-plan/active/2026-09-20-mvp0-parallel-stacks.md`）。栈内必须自下而上合并；栈之间除了共享栈底 `chore/workspace-dependency-graph` 之外互不依赖。

| 栈 | 顺序 | PR | 分支 | base | Closes | 备注 |
|---|---|---|---|---|---|---|
| 底座 | 0 | #80 | `chore/workspace-dependency-graph` | main | #74 | 所有栈的栈底；必须先合并，否则其它 PR 的 base 不存在 |
| A 契约 | 1 | #81 | `feat/domain-identity-model` | `chore/workspace-dependency-graph` | #75 | 领域模型 |
| A 契约 | 2 | #84 | `feat/capability-contracts` | `feat/domain-identity-model` | #29 | 五域 port 与错误模型 |
| A 契约 | 3 | #85 | `feat/planning-contract-suite` | `feat/capability-contracts` | #30 | Planning/Storage 套件与替身；**新增包 `packages/providers/fake` 与本条一起落地** |
| A 契约 | 4 | #88 | `feat/development-contract-suite` | `feat/planning-contract-suite` | Refs #31 | development 域（由 1098 行超限拆出） |
| A 契约 | 5 | #86 | `feat/domain-contract-suites` | `feat/development-contract-suite` | #31 | delivery 与 execution 域 + 五域组合根 |
| B 持久化 | 1 | #82 | `feat/storage-migration-runner` | `chore/workspace-dependency-graph` | #26 | 与 A 栈并行 |
| D 文档 | 1 | #83 | `docs/vertical-path-and-gates` | `chore/workspace-dependency-graph` | #44 | 与 A/B 栈并行；本文件所在的 PR |
| C 切片 | 1 | #87 | `test/mvp0-chain-assertion` | `feat/domain-contract-suites` | #42 | 进度轨道；创建时故意是**红的**（7 条断言点名未实现节点），到 C 栈最后一批变绿才提升进 `pnpm verify` |
| C 切片 | 2 | #92 | `feat/core-bootstrap` | `test/mvp0-chain-assertion` | #76 | core 引导与投影；失败断言 7 → 4 |
| C 切片 | 3 | #93 | `feat/core-start-work` | `feat/core-bootstrap` | #77 | 写路径状态机与 Start Work 补偿序列；失败断言 4 → 2 |
| C 切片 | 4 | #94 | `feat/core-delivery-lineage` | `feat/core-start-work` | #78 | 交付谱系与状态策略；失败断言 2 → 0 |
| C 切片 | 5 | #95 | `feat/controller-client-slice` | `feat/core-delivery-lineage` | #79 #7 | controller 与 React-free client；把 `test:mvp0` 提升进 `verify` |

**已知冲突点与解法**（按 §2.2 的预演规则维护）

| 冲突点 | 涉及 | 解法 |
|---|---|---|
| `docs/exec-plan/active/2026-09-20-mvp0-parallel-stacks.md` 的 Progress 与决策小节 | A 栈各批次、C 栈 | 两边都保留；批次事实以 A 栈内追加的"订正"为准（控制计划里对 A3/A4 划分的初版描述已被契约栈计划订正两次） |
| `docs/README.md` §2 与 §4 | #80（§2 登记五份计划）与 #83（§4 登记产品主题文档） | 两处不同表格，两边都保留 |
| `pnpm-lock.yaml` | 只有 #85（新增 `packages/providers/fake`）动过 | 其余分支不得改锁文件；#85 之后的所有分支都已包含该条目 |
| `tests/contract/package-boundaries.test.js` | 只有 #80（新增两条检查）与 #85（登记新包）动过 | 两边都保留；`EXPECTED` 只允许 #85 追加一行 |

**堆叠 PR 与 CI 的实测行为**：`.github/workflows/ci.yml` 的触发条件是 `pull_request: branches: [main]`，因此**只有 base 指向 `main` 的 PR 会跑 `PR Fast Gate`**。本轮实测：#80 跑了 Disclosure scan / Issue policy / PR Fast Gate 且全绿，其余八个 PR 只跑了 advisory 的 `Issue policy`。也就是说栈内 PR 的"检查全绿"**不是 CI 证据**，而是本地等价命令的证据。接手的人要按下面的表逐分支复跑，或者先把 CI 的触发分支扩展（那是另一个批次，需要同步 `docs/development/ci.md` 与 `scripts/workflow-check.mjs`）。

栈内每个 head 上的本地等价门禁（`tsc --noEmit` + `node --test tests/contract tests/integration tests/e2e`，2026-09-20 实测）：

| 分支 | tsc | 测试 |
|---|---|---|
| `chore/workspace-dependency-graph` | OK | 183 pass / 0 fail |
| `feat/domain-identity-model` | OK | 198 pass / 0 fail |
| `feat/capability-contracts` | OK | 213 pass / 0 fail |
| `feat/planning-contract-suite` | OK | 233 pass / 0 fail |
| `feat/development-contract-suite` | OK | 246 pass / 0 fail |
| `feat/domain-contract-suites` | OK | 263 pass / 0 fail |
| `feat/storage-migration-runner` | OK | 188 pass / 0 fail |
| `docs/vertical-path-and-gates` | OK | 183 pass / 0 fail |
| `test/mvp0-chain-assertion` | OK | 263 pass / 0 fail（另有 `node --test tests/mvp0` 的 7 条**故意失败**） |
| `feat/core-bootstrap` | OK | 270 pass / 0 fail（mvp0：4 条失败） |
| `feat/core-start-work` | OK | 278 pass / 0 fail（mvp0：2 条失败） |
| `feat/core-delivery-lineage` | OK | 285 pass / 0 fail（mvp0 全绿） |
| `feat/controller-client-slice` | OK | 294 pass / 0 fail（mvp0 全绿，并已提进 `verify`） |

上表在 2026-09-21 的级联变基之后重测：栈底先 rebase 到当时的 `main`（该轮 main 前进 10 个提交，含 #97 与 #98），其余 12 条分支按 `--onto <新父> <旧父>` 逐层重放。**预演过的冲突如实发生**：`docs/README.md` 的 Active 计划索引表两边各插了行，按"两边都保留"解决；C 栈各批次的 `docs/exec-plan/active/2026-09-20-mvp0-slice.md` 也逐层冲突（Progress 取较新一侧、Surprises 两边都保留）。级联中曾因用错 `--onto` 基准丢掉过 C2/C4 的测试文件，已按祖先关系逐层复核修复——**这说明"变基成功"不等于"内容正确"，每层都要核对累积文件集**。

**堆叠 PR 与 `closingIssuesReferences` 的实测行为与配方**：本轮 9 个 PR 的描述里都写了 `Closes #N`，但首次回读时只有 base 是 `main` 的 PR 出现在 `closingIssuesReferences` 里。原因是 GitHub 只在 PR 指向默认分支时登记 closing 关联；而**一旦 PR 被 GitHub 归入某个 stack，base 就改不动了**（`gh pr edit <n> --base main` 返回 `Cannot change the base branch because the pull request is part of a stack.`）。

实测可行、并且已经对全部 PR 执行过的配方是——**先让 closing 关联登记，再把 base 放回栈内**：

```bash
# 1. 该 PR 所在栈如果不止它一个，先解散分组（只解除分组，PR 与分支不动）
gh stack unstack <stack-number>            # 例：gh stack unstack 90

# 2. 把 PR 的 base 临时指向默认分支：closing 关联在这一步登记
gh pr edit <pr> --base main
gh issue view <issue> --json closedByPullRequestsReferences   # 期望：[<pr>]

# 3. 重新链接栈：gh stack link 会把 base 改回上一层分支，而 closing 关联**保留**
gh stack link <pr-1> <pr-2> ... <pr-n>     # 自下而上，例：80 81 84 85 88 86 87
gh pr view <pr> --json baseRefName,closingIssuesReferences
# 期望：base 回到上一层分支，且 closing 仍是 [<issue>]
```

对本轮 9 个 PR 执行后的回读结果：`#74←80`、`#75←81`、`#29←84`、`#30←85`、`#31←86`、`#42←87`、`#26←82`、`#44←83`；栈重新建立为 stack #91（7 个 PR，base 链与执行前一致）。**不在任何栈里的 PR（#82、#83）更简单**：直接 `--base main` 登记，再改回原 base，关联同样保留。

新增批次按同一配方处理：先 `gh pr create --draft --base main`（登记关联），再 `gh stack link <stack-number> <new-pr>` 把它追加到栈顶——追加会设置 base 且不丢关联。**不要**在创建时直接用 `--base <栈内分支>`，那样 issue 侧永远看不到这个 PR。

**这一轮不合并**：#36 / #37（工程状态字段）、#49 / #65 / #66 / #67（M0.1 交付控制后续）——它们是交付控制面的工作，与 MVP-0 链路不是同一个闭环，混在一起会让"MVP-0 是否跑通"这个信号失真。

**合并前**：C 栈已补齐（#87 → #92 → #93 → #94 → #95），`node --test tests/mvp0` 从 7 条失败单调降到 0，并在 #95 中提升进 `pnpm verify`。**合并顺序仍然必须自下而上**：单独合并 #87 会让 `main` 上出现一条红色的进度轨道（那是它的初始状态，不是缺陷），只有整条 C 栈合并完才变绿。

**C 栈的一次假绿与修复（必须知道）**：C 栈顶端交付前，独立验证者证明 `tests/mvp0` 的节点 6/7 在**没有任何真实观察**时也能通过——`getDeliveryLineage` 会返回 `observed:false / chain_skeleton / candidate` 的骨架跳，而断言只查关系类型。同一批注入还显示节点 3（身份幂等）与节点 5（Start Work 幂等）同样没被钉住。修复落在 #95 的最后三个提交：`getDeliveryLineage` 只返回 `observed=true` 的跳，断言改为走真实链路并断言观察事实；五条注入（去重守卫、复用守卫、change_request 建工作项、CI 写规划状态、交付读数为空）在修复后都能让对应断言变红。**评审 #95 时应优先复核这五条注入**，因为把一条假绿的断言提进必需门禁，比没有门禁更危险。

### 4.3 本轮队列（2026-09-21）

本轮远端开放 7 个 PR：两条独立的单 PR 分支（#103、#104）加一条**四层 E1 栈**（#105 → #106 → #107 → #108）。刷新命令返回的 #100（`fix/rule-checks-api-base`，另一会话，base `main`）不属于本轮排位，位置未在本批次确定，因此不占表格行——按 §3 的列约定，位置列不允许"待定"。

| 位置 | PR | 分支 | base | 交付 | 依赖 | 已知冲突点与解法 |
|---|---|---|---|---|---|---|
| 1 | #103 | `fix/policy-check-pr-number` | `main` | Closes #66——`policy-check` 在 `Closes #N` 指向 PR 时按 issue 规则误判，改为区分 issue 与 pull request 编号 | 无 | 实现在 `scripts/policy-check.mjs` 与其测试；**与 #104 在 `docs/README.md` 的 ExecPlan 索引表上必然冲突**（两者都在同一个锚点行之后插入自己的一行，谁先合谁就占了锚点），解法见下方「位置 1 与 2 的索引冲突」 |
| 2 | #104 | `chore/merge-gate-layers` | `main` | Closes #10——为集成、边界与 MVP-0 层建立 Merge Gate 车道 | 无 | 实现在 `.github/workflows/merge-gate.yml`、`scripts/run-test-layer.mjs` 与它们的契约测试；冲突点同位置 1 |
| 3 | #105（E1-1，本 PR） | `test/e1-content-identities` | `main` | Closes #22——Gate E1 的沙箱定义、九字段记录模板与三类内容身份观测 | 无（E1 栈的栈底） | 新增 `docs/architecture/gate-e1-sandbox.md`、`docs/architecture/gate-e1-content-identities.md` 与 `tests/contract/e1-evidence-consistency.test.js`；改 `docs/architecture/README.md`、`docs/README.md`（+1/−1）、本文件 §4.3 / §4.4，以及三个**共享规则文件**——`AGENTS.md`（§6 分支前缀补 `test/`、§3 worktree 路径边界）、`PLANS.md`（§4 增补四条活文档一致性规则）、`docs/development/repository-rules.md`（分支前缀）。第三轮评审补齐本行原先漏列的后五个文件；预演时优先看这三个共享文件，它们最可能与别的 PR 重叠 |
| 4 | #106（E1-2） | `test/e1-membership-and-draft` | `test/e1-content-identities` | Closes #23——多项目成员关系与 draft 转换下的工作项身份 | **3**（栈序：base 是 #105 的 head） | 复用 #105 的沙箱与模板；本层只新增自己的 ExecPlan |
| 5 | #107（E1-3） | `test/e1-write-and-events` | `test/e1-membership-and-draft` | Closes #24——写确认与事件可靠性语义 | **4**（栈序） | 同上 |
| 6 | #108（E1-4） | `test/e1-ruling` | `test/e1-write-and-events` | Closes #25，并 Refs #4（父门禁）——读三份记录并裁决 Gate E1 | **5**（栈序） | 同上；它是唯一读全栈记录的一层，必须最后合并 |

读表要点：

- **位置 1–3 互不依赖**（base 都是 `main`），彼此顺序不限；但三者都必须先于位置 4——#106 的 base 是 #105 的 head。
- **E1 栈内必须自下而上合并**，与 §4.2 的 C 栈同理：单看栈内某一层，它的检查结果不是 CI 证据（`.github/workflows/ci.yml` 的触发分支是 `main`）。
- **冲突预演状态（2026-09-21 实测）**：`gh api repos/SingularityKChen/harness-projects/pulls/<n>/files` 的状态计数为：#103=`{"added":1,"modified":2}`、#104=`{"added":5,"modified":3}`、#105=`{"added":3,"modified":1}`、#106=`{"added":2}`、#107=`{"added":2}`、#108=`{"added":6,"modified":1}`。这些是当时各 PR 相对其 base 的文件状态快照，不能据此推断文件重叠或可干净变基。**这不构成"无冲突"声明**：按 §2.2 的规则，每个 PR 在自己的位置之前必须对排在它前面的每一个 PR 重新预演一次，不能用这张快照代替。快照随时会过期——本轮在它之后又追加了独立验收提交与索引提交，重新计数必然不同。

**位置 1 与 2 的索引冲突（已知点，未预演）**：

`docs/README.md` §2 的 ExecPlan 索引表是**按行插入**维护的，而 #103 与 #104 的 base 都是 `main`、都把新增行插在 `最后一行 Active 计划之后`。因此无论谁先合并，另一个在自己的位置上变基时都会在同一个插入点冲突。

**解法**：两边都保留，两行都在（它们是两份不同的计划，没有覆盖关系）；顺序按编号升序（#103 的行在前、#104 的行在后），因为本轮队列里 #103 是位置 1。这与 §2.3 里"两边都保留、按小节手动拼合"的既有形态同类。

**为什么这条不在 #103 / #104 里预先解决**：两份索引行的插入都发生在栈级联步骤，而栈级联在各 PR 自己的分支上完成；把两行同时写进任一个分支都会让另一个分支的索引行指向一个尚未存在于 `main` 的计划文件（悬空索引）。让它们各自携带自己的一行、在合并位置解决，是唯一不制造悬空引用的做法。

刷新这张表的命令（2026-09-21 实测输出即上表）：

```bash
git fetch origin
gh api 'repos/SingularityKChen/harness-projects/pulls?state=open&per_page=100' \
  --jq '.[] | {number,title,draft,base:.base.ref,head:.head.ref,sha:.head.sha}'
```

**本轮各 PR 的最终 head 不在本文里快照**：它是易失状态，写进来就会在下一次 push 后变成错的（这正是 §1 记录的那类失败）。判定对象与证据在各 PR 描述末尾的「最终 head 回读」一节，实时值以上面的刷新命令为准。

### 4.4 栈内 PR 的关闭引用：两次相反的实测与一条操作结论

§4.2 记录过上一轮堆叠 PR 的 `closingIssuesReferences` 现象与配方。本轮在四层 E1 栈上复测，先得到"栈内 PR 没有关闭引用"，随后同一批对象上又读到"关闭引用齐全、`willCloseTarget: true`"——**两次结论相反，本节以第二次为准并保留第一次作为反例**，因为它决定"合并前该看什么、合并后该补什么"。

**实测（2026-09-21，同一会话内两次回读，结论相反）**：

| PR | base | PR 侧 `closingIssuesReferences` | issue 侧 `closedByPullRequestsReferences` | 时间线 `willCloseTarget` |
|---|---|---|---|---|
| #103 | `main` | `[66]` | #66 → `[103]` | `true` |
| #104 | `main` | `[10]` | #10 → `[104]` | `true` |
| #105 | `main` | `[22]` | #22 → `[105]` | `true` |
| #106 | `test/e1-content-identities` | 先 `[]`，后 `[23]` | #23 → 先 `[]`，后 `[106]` | 先 `false`，后 `true` |
| #107 | `test/e1-membership-and-draft` | 先 `[]`，后 `[24]` | #24 → 先 `[]`，后 `[107]` | 先 `false`，后 `true` |
| #108 | `test/e1-write-and-events` | 先 `[]`，后 `[4, 25]` | #25 → 后 `[108]`；#4 → 后 `[108]` | 先 `false`，后 `true` |

**"先"与"后"是同一批对象上的两次观测，不是两次实验**：`CROSS_REFERENCED_EVENT` 的 `createdAt` 一直是 PR 创建时刻（#106 `06:52:26Z`、#107 `06:52:43Z`、#108 `06:53:12Z`），变的是这些事件上的 `willCloseTarget` 字段与两侧的关闭引用。两次观测之间 #106 / #107 / #108 的 base 与正文都没有改动；窗口内唯一的外部写入是对另外三个 PR（#103–#105）设置 milestone，与被观测对象无关，因此**不能把 milestone 编辑当作解释**。

**机制：未确定。** 本文件早先的版本写着「GitHub 只在 PR 的 base 是默认分支时才登记关闭引用」，并据此预测栈内 PR 在合并前不会有关闭引用——**该预测已被上表推翻**。现在能确证的只有：同一字段在同一批对象上出现过两种取值，最终稳定为「非空 / `true`」。仓库内没有做过受控实验来定位触发条件（那需要一个 base 非默认分支的对照 PR），因此本文件不再给出机制，只记录两次快照与回读命令。

**两条仍然成立的操作结论**：

1. **"issue 时间线上看得到这个 PR"与"这个 PR 会关闭这个 issue"是两件事**，前者不能当后者的证据；判定关闭关联必须读 `closingIssuesReferences` / `closedByPullRequestsReferences` 本身。
2. **不要根据 PR 的 base 预测关闭行为。** 既然 base 非默认分支的 PR 也会拿到 `willCloseTarget: true`，那么把 #106 / #107 / #108 合并进各自的父分支**可能**提前关闭 #23 / #24 / #25 / #4——而那时只有栈底那部分改动进了 `main`。**这条后果未实测**（本批次不合并任何 PR），但代价是"父门禁被一个尚未被采纳的裁决关掉"，所以每一层合并后都必须回读 issue 状态；若发现提前关闭，按 `gh issue reopen <n>` 重开并在本文件记一条。

**关闭引用生效的两条路径**（在本文件写下时被当作"唯一路径"，现已不成立，保留作为历史与备选动作）：

1. **自动 retarget**：下层 PR 合并后，如果它的 head 分支被删除，GitHub 会把以它为 base 的 PR 的 base 改成默认分支。**未实测**。**实测（2026-09-23）**：路径 1 成立——PR #108 合并（`03:37:49Z`）且 `test/e1-ruling` 被删除后，#121 的时间线出现 `automatic_base_change_succeeded`（`03:37:50Z`），`baseRefName` 由 `test/e1-ruling` 变为 `main`；"未实测"只适用于本节写下时。
2. **人工 retarget**：`gh pr edit <n> --base main`。**本地 `gh stack` 扩展的登记与 GitHub 服务端的行为是两件事，不要互相推断。** 本地侧的实测（2026-09-22；`gh stack view` 不接受分支参数，只读当前 checkout，所以命令必须带执行目录）：

   ```bash
   $ (cd .worktrees/w4-e1-2 && gh stack view)     # 该 worktree 检出 test/e1-membership-and-draft
   ✗ current branch "test/e1-membership-and-draft" is not part of a stack
   $ (cd .worktrees/w5-e1-3 && gh stack view)     # 检出 test/e1-write-and-events
   ✗ current branch "test/e1-write-and-events" is not part of a stack
   $ (cd .worktrees/w6-e1-4 && gh stack view)     # 检出 test/e1-ruling
   ✗ current branch "test/e1-ruling" is not part of a stack
   $ gh stack view definitely-not-a-real-branch-xyz   # 从仓库根跑；参数被静默忽略
   ✗ current branch "main" is not part of a stack
   ```

   这**只**说明 `gh stack` 扩展自己的登记里没有这条栈，**不能**用来推断 GitHub 服务端有没有把它当成栈——服务端的症状（下一段）显示它当成了。改 base 之前先读下一段。

**同一时刻一起变化的第三件事：`ci.yml` 开始在栈内 PR 上运行，`PR size` 随之变红**

上表的关闭引用不是单独变的。同一时间窗内还有两个变化，三个症状同时出现，指向同一个原因——**GitHub 在服务端把这条链当成了 native stack**：

| 症状 | 之前 | 之后 | 与 native stack 的关系 |
|---|---|---|---|
| 关闭引用 / `willCloseTarget` | `[]` / `false` | `[n]` / `true` | 栈成员对 issue 的关闭语义 |
| `ci.yml` 的 `Verify` / `PR Fast Gate` | 栈内 PR 上不出现 | 出现且成功 | `branches: [main]` 过滤器看到的是**栈的根分支** |
| `rule-checks.yml` 的 `PR size` | 按声明的父分支度量，通过 | 按 `main` 度量，**红** | 同一个 `github.base_ref` 取值变化 |

第三行就是 issue #99 记录的缺陷本身：栈成员的 `github.base_ref` 是栈的根分支（`main`），于是体量检查量的是**整条栈相对 `main` 的累计**。

**下面这张表是 2026-09-21 的快照，不要当成当前值**（`PLANS.md` §4「易失状态写成回读命令 + 期望」）。要当前值就重算，两个口径各跑一次（在对应的 worktree 里跑；w4=#106、w5=#107、w6=#108）：

```bash
$ (cd .worktrees/w4-e1-2 && node scripts/rule-checks.mjs size test/e1-content-identities)   # 按自己声明的 base
$ (cd .worktrees/w4-e1-2 && node scripts/rule-checks.mjs size origin/main)                  # 按 main（当时 CI 用的口径）
```

| PR | 按自己声明的 base（快照） | 按 `origin/main`（快照） |
|---|---|---|
| #106 | 文档 733 / 1500（通过） | 文档 1803 / 1500（超限） |
| #107 | 文档 1032 / 1500（通过） | 文档 2835 / 1500（超限） |
| #108 | 文档 663 / 1500（通过） | 文档 3498 / 1500（超限） |

这张表的**用途不是给数字，而是给方向**：同一个 head 在两个基线口径下结论相反。评审在 2026-09-22 重算时累计列已漂移 54–56 行（"按自己声明的 base"一列仍逐字准确）——所以判定超限时必须先问基线是什么。

**所以 #106 / #107 / #108 上的红 `PR size` 不是这三个 PR 的体量问题，是别人造成的红**（§6.1 的那一类）：修复在 PR #100（`fix/rule-checks-api-base`）。

**该红已经消失（2026-09-21，PR #100 合并进 `main` 为 `dbd9c5d` 之后）**：`rule-checks` 的判定基线改为来自 PR API 的对象对，不再取 `github.base_ref`；四个 E1 分支 rebase 到新 `main` 之后，`PR size` 与 `Resolve PR base` 都是绿的，栈内 PR 也拿到了 `Verify` / `PR Fast Gate`。**上表的对照仍然保留**，因为它记录了"同一个 head 在不同基线口径下结论相反"这件事本身——判定超限时仍然要问清楚基线是什么，本地复核命令是 `node scripts/rule-checks.mjs size <该 PR 声明的 base>`。

**如果将来又出现栈内 PR 的 `PR size` 变红**：先读 `Resolve PR base` job 打印的判定对象对，再看这个红是不是别人造成的，不要直接按超限处理。

`PR size` 是 advisory，不在分支保护里，因此即使变红也不阻塞合并；但它会被读成"这些 PR 有问题"，所以必须写在这里。

**本文件不再断言"栈内 PR 拿不到 `Verify`"**：那句话在本轮同一批对象上先成立、后不成立。判定某个栈内 PR 有没有 CI 结论，读它当前的 checks，不要读 base 的名字。

回读命令（栈内每一层合并后重跑第 1、2 条；第 1 条的期望**不再**是「栈内 PR 为 `[]`」）：

```bash
# 1) PR 侧的关闭引用：现在六个 PR 都应非空
for n in 103 104 105 106 107 108; do
  gh pr view "$n" --repo SingularityKChen/harness-projects \
    --json number,baseRefName,closingIssuesReferences \
    --jq '{number,base:.baseRefName,closing:[.closingIssuesReferences[].number]}'
done

# 2) issue 侧的关闭引用与状态（每层合并后重点看 state 有没有被提前改成 CLOSED）
for i in 66 10 22 23 24 25 4; do
  gh issue view "$i" --repo SingularityKChen/harness-projects \
    --json number,state,closedByPullRequestsReferences \
    --jq '{number,state,closedBy:[.closedByPullRequestsReferences[].number]}'
done

# 3) 交叉引用是否仍在，以及 willCloseTarget 是 true 还是 false
gh api graphql -f query='
query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) {
    issue(number: $number) {
      timelineItems(last: 10, itemTypes: [CROSS_REFERENCED_EVENT]) {
        totalCount
        nodes { ... on CrossReferencedEvent { createdAt willCloseTarget
          source { __typename ... on PullRequest { number baseRefName } } } } } } }
}' -f owner=SingularityKChen -f name=harness-projects -F number=23
```

回读判据：`[]` 不变时不要当成"已关联"——按路径 1 或 2 处理，然后重跑第 1、2 条命令，看到 `closing` 从 `[]` 变成 `[<issue>]` 才算登记成功。

### 4.5 往一个已存在的栈上追加层（2026-09-23 实测）

上一轮的 E1 四层栈（#105 / #106 / #107 / #108）在 #105–#107 合并、分支删除之后**在服务端仍然登记为一个栈**。这决定了追加新层的命令形态：

```bash
# 从检出待追加分支的工作树根目录运行；`gh stack link` 的第一个参数是栈号时，其余参数追加到栈顶
$ gh stack link 108 121
✗ Cannot update stack: this would remove #105, #106, #107 from the stack
Current stack: #105, #106, #107, #108
Include all existing PRs in the command to update the stack

$ gh stack link 105 106 107 108 121
⚠ failed to update base branch for PR #106 to test/e1-content-identities: HTTP 422: Validation Failed
PullRequest.base is invalid
⚠ failed to update base branch for PR #107 to test/e1-membership-and-draft: HTTP 422: Validation Failed
PullRequest.base is invalid
⚠ failed to update base branch for PR #108 to test/e1-write-and-events: HTTP 422: Validation Failed
PullRequest.base is invalid
✓ Updated base branch for PR #121 to test/e1-ruling
✓ Updated stack to 5 PRs (stack #109)
```

三条**已合并**成员的 base 更新失败是预期的：它们指向的父分支已被删除，GitHub 对已合并 PR 的 base 改写返回 422。失败只影响那三条已合并成员（它们的 base 保持 `main`），**不影响**追加结果：#108 的 base 仍是 `main`，#121 的 base 变成 `test/e1-ruling`。 **Superseded by L1 级联（2026-09-23）**：`#121 的 base 变成 test/e1-ruling` 是**追加那一刻的观测**（时间线 `base_ref_changed`，`03:14:49Z`，由 `gh stack link` 触发），不是当前值——PR #108 于 `03:37:49Z` 合并、`test/e1-ruling` 被删除后，GitHub **自动**把 #121 的 base 改回默认分支（时间线 `automatic_base_change_succeeded`，`03:37:50Z`），`gh pr view 121 --json baseRefName` 现在返回 `main`。机制与路径见 §4.4 的路径 1，原文保留。

追加后按 §4.4 的第 1、2 条命令回读，`closingIssuesReferences` 与 `closedByPullRequestsReferences` 在 base 改写后**保留**（#121 → `closing: [119]`；#119 → `closedBy: [121]`）。

**操作结论**：追加第 2 层时要把栈内全部成员列出来（或直接读错误信息里那份清单）；**追加第 3 层及以后**用 `gh stack link <栈号> <新 PR 号>`，不要再列全部成员——栈号就是上面输出里的 `stack #109` 那个数字。栈号与 PR 号不会冲突：数字首参只在命中已存在的栈时才按栈解释。**合并栈成员**（第三轮评审观测）：`gh pr merge` 对栈成员返回 “This pull request is part of a stack and must be merged using the asynchronous merge REST API”，改用 `gh api -X PUT repos/SingularityKChen/harness-projects/pulls/<n>/merge-async -f merge_method=rebase`；每合并一层（`delete_branch_on_merge=true`，上层自动 retarget 到 `main`），上层都要 `git rebase --onto origin/main <下层合并前的 head> <上层分支>` 后按 §2.4 强推，再重跑验证。

### 4.6 声明的 base 被强推之后，`size` 的判定基线会退到 merge-base（2026-09-23 实测）

`node scripts/rule-checks.mjs size <base-ref>` 用三点 diff（`git diff <base-ref>...HEAD`）度量，即 **merge-base 到 head**。当 `<base-ref>` 指向的分支被强推成一条**不包含本分支提交**的历史时，merge-base 会退到两条线的共同祖先（通常就是 `main`），于是这条命令量的是**整条栈相对 main 的累计**，而不是本层。

实测（本层 = 栈内 L1 `test/e1-uncertain-create`；**每个数字只对跑它时的那个 head 成立**，行数是本分支自己的函数。**下表里的 `18315f2` / `a951105` / `f13a444` / `a48ccae` 是观察时刻快照，且都已不可解析**——它们只挂在已删除的远端 `backup/*` 上，在全新 clone 里 `git cat-file -t <sha>` 报 `fatal: Not a valid object name`。这张表因此**不可复核**，保留它只为记录机制；要复跑请在当前 head 上按下面两条操作结论自测）：

| 跑它时的 head | `a48ccae` 是本分支祖先？ | `size a48ccae`（L0 重写前版本的父提交） | `size origin/main`（本层声明的 base） |
|---|---|---|---|
| `18315f2`（级联前，父提交就是 `a48ccae`） | 是 | 文档 **548 / 1500**，exit 0（本层自己的体量） | 文档 **1255 / 1500**，**exit 0**：merge-base 退到旧 `main` 尖端，把 L0 重写前版本算了进来——量到的是**整条栈的累计**而不是本层，只是当时仍未超限（**2026-09-24 评审订正**：原写 exit 1，与脚本逻辑矛盾——`failed` 只在 `used > budget` 时置真，1255 ≤ 1500 必然 exit 0） |
| `a951105`（级联到 `origin/main` 之后） | 否 | 文档 **2078 / 1500**，exit 1 | 文档 **1385 / 1500**，exit 0（本层自己的体量） |
| `f13a444`（本节订正时的 head） | 否 | 文档 **2158 / 1500**，exit 1 | 文档 **1483 / 1500**，exit 0 |

**同一命令在不同 head 上结论相反，判据只有一条：这个 head 还以该 base 为祖先吗。** 级联前父提交是 `a48ccae`，所以 `size a48ccae` 量的是本层、`size origin/main` 退到 merge-base；级联到 `origin/main` 之后两者互换——`size origin/main` 量的是本层，`size a48ccae` 退到旧 `main` 尖端。

**`size` 在 base 不是 `main` 尖端时会额外打印一行「栈累计（相对 origin/main，仅记录，不计入判定）」，它不是判定值。** 本节早先的版本正是把这一行读成了 `a48ccae` 的判定：在 head `a951105` 上跑 `size a48ccae`，判定值是「文档 2078 / 1500」（exit 1），同一输出末尾的旁注才是「文档 1385」——旁注与判定被互换，于是表里两行的结论整体写反。`size origin/test/e1-ruling` 另报 exit 3（`base "origin/test/e1-ruling" 无法解析成提交`）：该分支随 PR #108 合并被删除，这是响亮失败，可以信任。

1. **判超限前先问基线是什么**（与 §4.4 的"同一个 head 在两个基线口径下结论相反"同类）。本地复核用**真实父提交**（上一层的 head SHA），不要用可能已被重写的分支名。
2. **exit 0 / exit 1 的数字必须先确认基线**，否则会把整条栈的累计读成单层体量；只有 base 分支被删除时的 exit 3 可以不看基线直接信任。
3. **栈级联之后重量一次**：级联把本层重放到新的父提交上，三点 diff 的 merge-base 随之变成真实父提交，量到的才是本层。**真正的假超限是另一格**：级联后拿一个已不是该 head 祖先的旧父提交去跑（`size a48ccae`），三点 diff 退到旧 `main` 尖端，报出 2078 / exit 1。**订正 2026-09-24**：本行原写「`18315f2` 上的 `size origin/main` 是 1255，级联后同一口径是 1385；差的就是 L0 重写前版本那一块」——1385 − 1255 = **+130**，方向与「扣掉 L0」相反，而且 1255 量的是（L0 + 当时的 L1）、1385 量的是级联后已经变大的 L1 本身，两者之差不是任何单一的一块。原文的算术与归因都不成立，结论（"级联后必须重量"）不变。
### 4.7 MVP-1 三交付批次队列（2026-09-24 起）

这一轮是**三个交付、五个 PR**：每个 PR 关闭恰好一个 issue，各自构成可独立验收、合并、回滚的能力闭环。它与 §4.2 的 MVP-0 轮同形——既有独立 PR，也有栈：**D2 与 D3 各自是一条两层的栈，栈内必须自下而上合并**；D1 与其余四层没有依赖关系，因此**不叠进任何栈**（把它塞进栈里会强制一条没有依据的合并顺序，违反 §2.1）。

| 位置 | PR | 分支 | base | 交付 | 依赖 | 已知冲突点与解法 |
|---|---|---|---|---|---|---|
| 1 | #159（D1） | `fix/engineering-merged-terminal` | `main` | Closes #115——`Engineering` 写入口与观察者共用一份终态选择策略，Merged 终态且单调 | 无 | 改 `docs/README.md` 的 Active 索引表、`docs/development/ci.md`、`docs/product/board-semantics.md` 与本文件 §4.7；**与在飞栈及本批次其余四层在索引表上必然冲突**，解法见下 |
| 本轮不合并 | #160（D2-L1） | `feat/local-git-worktree` | `main` | Closes #137——本机真的出现 worktree 与 branch，路径安全在 Git 命令之前生效 | 无 | **第二轮 MMP 评审（2026-09-23）2 × P1，本轮不合并**：`createWorktree` 对不可复用的状态报 `conflict`，core 据此报假 `Ready` / `confirmed`；#137 验收 3 在 core 层不成立。证据与反例见 `docs/review/2026-09-23-mvp1-batch-review.md`；修复后重新排队，仍排在 #161 之前。改 `tests/contract/suites/development.js`——**本批次只有它改这个文件**，其余四层不得改 |
| 本轮不合并 | #161（D2-L2） | `feat/human-execution-provider` | `main`（原为 `feat/local-git-worktree`，2026-09-28 GitHub 自动改回） | **关联已处置**：正文已改成 `Refs #139`，回读 `closingIssuesReferences` 与 `closedByPullRequestsReferences` 均为 `[]`，#139 保持 `OPEN`（见下方「合并结果回读」）；依赖的 #160 已于 2026-09-28T03:07:39Z 合入 `main`，序号依赖随之消失。原描述保留：一个**可绑定**的人工执行 provider（`running` 的人工运行，不写 Storage），工作树与分支仍在；core 的降级触发点不改（#171），运行的外部身份不落库（#172）。原写「会话启动失败降级为**一等人工执行状态**」，与 #161 收窄后的交付不符，2026-09-23 第二轮评审订正 | **#160**（栈序：base 是 #160 的 head） | **第二轮 MMP 评审 1 × P1，本轮不合并**：`Closes #139` 与验收 2 不符，需在「改 `Refs #139`」与「改写验收」之间裁决；**实际处置是前者**——正文已改成 `Refs #139`，两侧回读均为 `[]`，#139 保持 `OPEN`（见本行第 4 列与下方「合并结果回读」）；依赖的 #160 已于 2026-09-28T03:07:39Z 合入 `main`，栈序依赖随之消失。改 `tests/contract/execution-contract.test.js`（人工 provider 的适配器块与判别性用例），`tests/contract/suites/execution.js` **不改**（原写「改 `tests/contract/suites/execution.js`——只有它改」，与 diff 不符，2026-09-23 订正）；`tests/integration/README.md` 与位置 2、以及在飞 PR #122 都可能重叠，**两边都保留、按小节拼合**；`packages/providers/fake/**` 不改实现，需要时只改 `tests/contract/*.test.js` |
| 4 | #162（D3-L1） | `test/harness-host-spike` | `main` | Closes #125——宿主能否承载 controller + 一个页面，有**观测结论**与裁决（交付物是记录，不是代码） | 无 | 改 `docs/architecture/` 与 `docs/README.md`；探针代码不合并。**已合并（2026-09-23T09:54:15Z，rebase merge 落在 `main` 的 `c841227`、`940046e`）；head 分支已删除** |
| 5 | #158（D3-L2） | `feat/ui-model-presentation` | `main`（原为 `test/harness-host-spike`） | Closes #128——客户端模型派生出项目首页 / 工作项列表 / 统一详情的展示结构 | 无（栈序依赖已随位置 4 合并消失） | 改 `packages/ui-model/**` 与 `docs/README.md`。**位置 4 合并后 head 分支被删除，GitHub 把本行的 base 自动改成 `main`**——它已不是栈的一层，而是一条独立 PR；用 `git rebase --onto origin/main <旧 base> HEAD` 把已被合并进 `main` 的探针提交丢掉即可（`git rebase origin/main` 的 patch-id 去重**不成立**：`main` 上是两个提交、分支上带的是四个，内容被压过）。该步已执行，回读判据：`git merge-base origin/main origin/feat/ui-model-presentation` 是 `main` 上的提交，且 `git diff --name-only origin/main...origin/feat/ui-model-presentation` 只含本层文件。与位置 1 在 `docs/README.md` 索引表上冲突，两边都保留 |

> **Superseded by 下方「合并结果回读（2026-09-28，#161）」**：这张表保留第二轮评审时的队列位置与交付描述，不表示当前待合并队列。#161 后续扩展了交付范围（fallback、运行身份落库与取消），其实际内容以已合入的 `docs/exec-plan/completed/2026-09-24-human-execution-provider.md` 和 PR #161 的当前正文为准。

读表要点：

- **位置 1 先合并**，判据是 §6.1 的那一条——不是「谁更重要」，而是「谁的红叉是别人造成的」。#115 修的是「一个 issue 被多个 PR 引用时写入口与观察者不一致」，而观察者的红**没有事件能清掉**；本批次把堆叠 PR 变成常规操作，先合并它，后续四层的 advisory 红才不会被误读成「这些 PR 有问题」。
- **位置 2 与位置 4 曾经互不依赖**（base 都是 `main`），彼此顺序不限；位置 4 已于 2026-09-23 合并，因此现在只剩位置 2 → 3 这一条栈：位置 3 的 base 是位置 2 的 head，**位置 2 合并前位置 3 不可合并**。位置 5 已随位置 4 的合并脱离栈（见上表第 5 行）。
- **栈内 PR 有没有 `CI` 结论，取决于它有没有登记进 GitHub stack；判定永远读它当前的 checks，不要从 base 的名字推断**（与 §4.4 同口径）。本批次实测（2026-09-23，只读）：
  - **登记进 stack 之后，base 不是 `main` 也拿得到 `Verify` 与 `PR Fast Gate`。** PR #161（base `feat/local-git-worktree`，07:47:48Z retarget、此后未变）的 head `2b900b36` 上有 success 的 `Verify（typecheck + 契约测试）`（09:33:49Z）与 `PR Fast Gate`（09:34:18Z），来自 CI run `35843669687`，该 run 的 `pull_requests[].base.ref` 就是 `feat/local-git-worktree`。PR #158（base `test/harness-host-spike`）的 head `f42cab08` 同样有 CI run `35843700676`（09:34:06Z，success）。
  - **登记之前测到的是中间态。** 同一个 head 在栈登记之前没有这两条结论，登记之后有；两次 CI 都紧跟 `added_to_stack` 约 2 秒启动（#161：09:33:45Z → 09:33:47Z；#158：09:34:04Z → 09:34:06Z）。
  - **机制未确证。** 本文件只记录上面两次快照与它们的回读命令，**不**断言 GitHub 为什么这么触发。复核方式：`gh pr checks <n>` 读当前结论，`gh api repos/SingularityKChen/harness-projects/actions/runs/<run-id> --jq '.pull_requests[].base.ref'` 读该 run 认定的 base。
  - **仍然成立的推论**：`main` 的分支保护只作用于以 `main` 为 base 的 PR，因此栈内层的 `mergeStateStatus` 可以是 `CLEAN` 而没有待满足的必需检查——**看起来绿不等于 fast gate 跑过**，栈内某一层的绿也不能替代整栈合并后的复跑。
- **本节的编号取 §4.7 而不是 §4.5**：另一条在飞栈（#157 所在的分支）已经写了 `### 4.5` 与 `### 4.6` 两个小节。两边合并时按编号各自保留，不重排、不覆盖。实测（2026-09-23，第二轮评审的并集预演）：把 #121 变基到本批次四个 PR 的并集之上，冲突正落在本文件 `### 4.7` 与 `### 4.5` / `### 4.6` 的同一插入点；解法即本条——三节都保留，按 4.5、4.6、4.7 排列。

**与在飞栈的关系**：本批次之外还有一条独立栈在飞——**#121**（base `main`，head `test/e1-uncertain-create`）、**#122**（base `test/e1-uncertain-create`）、**#157**（base `feature/storage-identity-membership-tables`）及其后续层。成员以回读为准：`gh api 'repos/SingularityKChen/harness-projects/pulls?state=open&per_page=100' --jq '.[] | select(.head.ref | startswith("feature/storage") or . == "test/e1-uncertain-create") | {number, base: .base.ref, head: .head.ref}'`（2026-09-23 第二轮评审时是 #121 → #122 → #157 → #167 → #170 → #175）。它们是 Gate E1 / SQLite v1 数据模型那条线的产物，**不属于本批次排位**，与本批次五个 PR 之间没有依赖；两者唯一的必然交织是 `docs/README.md` 的 Active ExecPlan 索引表。

**`docs/README.md` Active 索引表的冲突（已知点，未预演）**：这张表按行插入维护，本批次五层各插自己一行，在飞栈也改同一个文件。无论谁先合并，后合并的一方在自己的位置上变基时都会在同一个插入点冲突。**解法**：两边都保留、按合并位置排序（位置靠前的行在前），每层只插自己那一行、不为别人预留空行；这与 §4.3「位置 1 与 2 的索引冲突」的既有形态同类。

**合并顺序（一句话版）**：`4 → 5` 已解耦（位置 4 已合并，位置 5 现在是一条独立 PR）；剩下 `1` 与 `2 → 3`，`1` 先合并，`2 → 3` 自下而上。

> **Superseded by** 下文「第二轮 MMP 评审结论」（2026-09-23）：本轮只合并 `1 → 5`（#159 → #158）；#160 → #161 本轮不合并，修复后重新排队时仍自下而上。

**本轮交付状态（2026-09-23，评审响应后）**：**位置 4（#162）已合并**，其余四个 PR 都已 ready 并完成一轮人工评审响应，等待人类评审；**尚未合并其余任何一个**。

> **Superseded by** 下一段「第二轮 MMP 评审结论」（2026-09-23）：上一句是第一轮评审响应后的快照。

**第二轮 MMP 评审结论（2026-09-23）**：锁定 #158 `8ed0d65`、#159 `300e2a3`、#160 `1830136`、#161 `c013dc9`，按本表顺序（#159 → #160 → #161 → #158）在一次性 clone 里做并集预演：冲突只在 `docs/README.md` 的 Active 索引表（两边都保留），并集树上 `pnpm verify` 532 / 532 + 7 / 7、`pnpm run boundaries` 7 / 7、`node scripts/workflow-check.mjs` 无发现——并集层无 P0。逐 PR：**#159 与 #158 无 P0 / P1**，机械可修的 P2 / P3 就地修复后按位置 1 → 5 以 rebase merge 合入；**#160（2 × P1）与 #161（1 × P1，且依赖 #160）本轮不合并**。34 条 inline 意见、风险矩阵与证据见 `docs/review/2026-09-23-mvp1-batch-review.md`。合并与否以回读为准：`gh pr view <n> -R SingularityKChen/harness-projects --json state,mergedAt,mergeCommit`。

**合并结果回读（2026-09-23）**：上一条的裁决已执行完毕。`#159` 于 `2026-09-23T14:00:26Z` 合入 `main`（#115 随之 `CLOSED`），`#158` 于 `2026-09-23T14:07:31Z` 合入（#128 随之 `CLOSED`）；两条 head 分支均已删除。**`#160` 与 `#161` 当时仍 OPEN**，正在按第二轮评审的 P1 修复（#160 的两条 P1 是同一个根因：`conflict` 被用来表达「名字被占」，而 core 只把它读成「可复用」；#161 的 P1 是 `Closes #139` 与验收 2 不符，已改成 `Refs #139` 并回读确认关闭引用已撤回）。当时判断修复后重新排队时仍自下而上（#160 → #161）。

> **Superseded by 下一条回读（2026-09-28）**：本段末尾两句已被推翻——`#160` 于 2026-09-28 合入，`#161` 的 base 随即被 GitHub 自动改成 `main`，§2.1 意义上的那条栈不再存在，所以「仍自下而上（#160 → #161）」不再是可以照做的排队依据；`#160` 行里那句「修复后重新排队，仍排在 #161 之前」同样失效，保留在原处用于留存当时的排序依据；`#161` 行的「残余阻塞只剩依赖的 #160」与 base 列则**已按下面的回读就地订正为现状**。

**合并结果回读（2026-09-28）**：`#160` 于 `2026-09-28T03:07:39Z` 合入 `main`（rebase merge 落在 `de3c42b`，`Closes #137`，#137 随之 `CLOSED`），head 分支已删除；`#161` 仍 `OPEN`，base 已被 GitHub 自动改成 `main`（时间线事件 `automatic_base_change_succeeded`，2026-09-28T03:17:48Z），它因此不再是任何栈的一层。**易失状态不在本文里快照**（本节上方 §4.2 已写明这条纪律），按下面的命令现读：

```bash
gh pr view <n> -R SingularityKChen/harness-projects --json state,mergedAt,baseRefName
# 2026-09-28 实测：#160 → state=MERGED mergedAt=2026-09-28T03:07:39Z base=main
#                #161 → state=OPEN   mergedAt=null               base=main
```

> **Superseded by 下一条回读（2026-09-28）**：上面的 #161 `OPEN` 是合并前快照，不能再用于排队或验收判断。

**合并结果回读（2026-09-28，#161）**：`gh pr view 161 -R SingularityKChen/harness-projects --json state,mergedAt,mergeCommit,closingIssuesReferences` 读到 `MERGED`、`2026-09-28T10:55:01Z`、rebase merge 末提交 `4ff0172`、关闭引用 `[]`；`gh issue view 139 -R SingularityKChen/harness-projects --json state,closedByPullRequestsReferences` 读到 `OPEN`、`[]`。#161 的交付不再是上表第二轮时那份收窄描述：合入内容包含人工执行 provider、fallback 承接、运行身份落库与按运行身份取消，见其归档 ExecPlan。#139、#171、#172 保持 `Refs`，关闭由人类伙伴决定；这次合并没有自动关闭 #139。

**分支前缀的一处已登记偏差**：`#160`（`feat/local-git-worktree`）与 `#161`（`feat/human-execution-provider`）用的是 `feat/`，而 `AGENTS.md` §6 与 `docs/development/repository-rules.md` §4 的白名单是 `feature/`、`fix/`、`docs/`、`chore/`、`test/`、`project-management/`。仓库里当时两种前缀都在用，但**白名单里只有 `feature/`**：`git ls-remote --heads origin | sed 's#.*refs/heads/##' | grep -oE '^(feat|feature)/' | sort | uniq -c` 在 2026-09-24 读数为 `feat/` **2**、`feature/` **5**（远端 heads 是权威口径；`git for-each-ref` 会把本地陈旧分支与 remote-tracking ref 一并算进去，早先按那个口径写下的 15 : 11 是错的，已订正）。**这个计数随分支建立与删除而变，是抽样而不是事实，复核时以该命令的当前输出为准**：2026-09-28 复读为 `feat/` **1**、`feature/` **0**——`feat/local-git-worktree` 随 #160 合入被删除后，远端只剩 `#161` 这一条 `feat/` 分支，偏差收敛到它一条。不改名的理由是改名必须关掉再重开 PR，会连同 review thread 一起丢失；因此按「已登记偏差」处理，**后续新分支一律用白名单前缀**，是否把 `feat/` 收进白名单由维护者决定（那是改 `AGENTS.md` 与 `repository-rules.md` 的另一个闭环）。

第一轮评审共提出 30 条 inline 意见（#158 十条、#159 四条、#160 九条、#161 七条），逐条核实后**绝大多数属实**，其中四条是真缺陷而不是风格意见：`#160` 的 `conflict` 把「可复用」与「不可复用」折成同一个码、core 据此报**假 `Ready`**；`#161` 的人工运行引用从不落库、「重启后读回不变」只对运行记录成立；`#159` 的「失败会被下一次事件重试」风险论据被 `concurrency` 组取消事件这一实测证伪；`#158` 的 `execution_context` 谱系入口挂在一个 core 读该事实时**从不经过**的 capability key 上。修复按**根因分组**做（不是逐条打补丁），每组都配了先红后绿的判别性证据与变异实验；30 条 thread 已逐条回复并 resolve。

三处**有意留在本批次之外**的缺陷已各自登记，不要在本批次里顺手修：

- **#165**——core 的 `recordStartFacts` 让同一份工作树在恢复路径上得到第二个实体 id 与第二条 confirmed `has_worktree` 关系（不变量 6）。根因在 `packages/core`，不在 #137 的 provider；#160 里那两条表征断言明确点名它并给出收口条件。
- **#171** / **#172**——#161 暴露的两条 core/Storage 缺口：Start Work 的降级触发点从不咨询人工 provider；执行运行的外部身份没有成为 core 的 run 事实（`ExecutionRunRecord` 无 `externalId`，`getRun`/`cancelRun` 在生产代码里零调用点）。后者是跨层 Storage 契约 + SQLite 迁移，与在飞的 SQLite v1 栈同片文件，因此必须独立成 PR。
- **#173** / **#174**——`Engineering` 的「更新的 draft PR 会清空字段」语义（预先存在，与 base 逐字一致）；本地 Git provider 因体量上限而未补的两条边界/错误注入用例。

**#166** 曾按「栈内 PR 拿不到 `CI` 车道结论」登记，**该前提已被本节上方的实测证伪**（登记进 stack 之后拿得到）。issue 已改写：残留的真问题收窄为**分支保护只作用于 `main`，所以合进父分支这一步没有必需检查**——「跑过」与「被要求跑」是两件事。

另有一条**只能在合并后回读**的未闭环项：#115 的真实事件路径（`Engineering state` 是 `pull_request_target`，workflow 定义取自默认分支）。合并 #159 之后回读 `gh run list --workflow=engineering-state.yml`，期望出现 `::notice::confirmed #115: Engineering=…`。

> **Superseded by**（2026-09-23，第二轮 MMP 评审）：`gh run view --log` 把 `::notice::` 渲染成 `##[notice]`，照字面 grep 会漏；命令须带 `-R`。改为 `gh run list -R SingularityKChen/harness-projects --workflow=engineering-state.yml --event pull_request_target --limit 5` 找到合并后那次运行，再 `gh run view <id> -R SingularityKChen/harness-projects --log | grep -E 'PR_NUMBER|##\[notice\]confirmed'`，期望 `PR_NUMBER: 159` 与 `##[notice]confirmed #115: Engineering=Merged; 依据 PR #159（规则 merged）`。

### 4.8 2026-09-30 人类授权的评审修订与整合

人类伙伴授权按修订流程整理并 rebase merge #238、#244、#245；#241由人类伙伴修订，本队列不改其分支。 **Superseded by 2026-10-01 新授权**：#241已完成修订复评，人类伙伴要求修订剩余P3、按交付物整理后rebase merge，作为本队列第4项。

| 顺序 | PR / issue | 依赖与范围 | 当前状态回读 |
|---|---|---|---|
| 1 | #238 / #225 | 宿主复探记录与裁决；#226交接订正；归档计划 | `gh pr view 238 -R SingularityKChen/harness-projects --json state,headRefOid,mergeCommit` |
| 2 | #244 / #119 | 独立补观测证据与Superseded守卫修订；基于第1步合并后的main重锁 | `gh pr view 244 -R SingularityKChen/harness-projects --json state,headRefOid,mergeCommit` |
| 3 | #245 / #227 | 依赖#238；在第1、2步合并后restack到main，归档构建计划 | `gh pr view 245 -R SingularityKChen/harness-projects --json state,headRefOid,mergeCommit` |
| 4 | #241 / #70 | 基于前三项实际合并后的main；读取闭环、身份隐藏、归档三个交付提交 | `gh pr view 241 -R SingularityKChen/harness-projects --json state,headRefOid,mergeCommit` |

命令在本仓库检出根目录运行，`gh`使用`-R SingularityKChen/harness-projects`。每步只使用`merge_method=rebase`并锁精确head；顺序中的前项合并后，下一项重新fetch、必要时rebase、验证新base/head/CI/threads，并取得当前head批准。合并回读期望state为MERGED、issue关闭；#4、#226及后续transport issue仍保持原范围。

### 4.9 2026-10-22 · PR #392–#395 人类授权收尾

人类在本次评审会话直接授权这四个 PR：无 P0/P1 或仅 P2/P3 时，由评审会话完成修复、独立复评、归档、提交整理、issue 验收后，以 rebase 合并。初审四项均无 P0/P1；#394 有 1 项 P2、#395 有 2 项 P2，修复和新 head 复评是各自合并前置门。Planning Status 和 blocked-by 不在本次写入范围。

| 位置 | PR / issue | 分支 | 独立交付闭环 | 依赖与已知冲突 |
|---|---|---|---|---|
| 1（已合并） | #393 / #362 | `test/test-layer-single-pass` | 契约只做真实层非空检查，真实 CI lanes 仍执行 | 2026-10-22 rebase 合并 `66a01cc412303eb1ba6ea5948c78c753d654bff0`，#362 CLOSED；后续重锁 main |
| 2（已合并） | #392 / #297 | `feature/delivery-repository-routing` | 持久仓库引用选择统一的远端谱系读取 | 2026-10-22 rebase 合并 `d6840e0f9656797bdbf5fffca4f6dcd89881b6ac`，#297 CLOSED |
| 3（已合并） | #394 / #335 | `feature/host-planning-refresh` | Host 定时/显式刷新、有界等待与卸载排空 | 2026-10-22 rebase 合并 `5f4dcbe6f080d30b9df3e1cddd4832ff03a1e9ca`，#335 CLOSED；C394-1 已回复/resolve |
| 4 | #395 / #282 | `feature/drawer-execution-state` | 实际抽屉消费已存运行状态与 manual fallback | 两项 P2 已修复并独立复评 APPROVE；四文件冲突保留两能力，最终 head 门禁通过后按人类授权 rebase 合并，结果回读 PR #395 |

固定输入 `main@d7e7bca6`、#393 `85fa379c`、#392 `9cfb438f`、#394 `09f33c38`、#395 `fe24c5e6` 已在仓库外 clone 按上述顺序 rebase 预演：前三项无冲突，#395 的冲突仅为两份 Host 文件和两份 Host 契约测试。解法：保留 `refreshPlanning` 与 `getExecutionContext` 两 operation，使用捕获 workspace 的 `handlersFor`，保留 scheduler start 与 stop/drain/close 顺序；契约保留 refresh 的精确参数检查并排除新增执行查询后比较原 descriptor 集合。

原始输入并集 `6e482caa` 的 `CI=true pnpm verify` 为 1806/1806 + MVP-0 7/7。该观察不涵盖之后的 P2 修复和评审文档，实际合并每一步仍须针对新 main 和新 head 验证。各 PR 的完整风险/反例与修复证据保存在自己的 `docs/review/pr-<n>-mmp-review.md`；合并结论以远端回读为准。

### 4.10 2026-10-22 · PR #388–#391 评审修复收尾

人类本会话直接要求“继续走修复流程PR#388-#391”，延续本会话已执行的修复、独立复评、归档、提交整理、issue核对与rebase合并流程。四项初审均无P0/P1，29条P2/P3需逐项处理；Planning Status与blocked-by不在授权写入范围。#388权限AC2后由人类明确确认“保留 degraded，只读尝试（推荐）”，#355 comment6333568345与所属ExecPlan D24已回读；没有以测试通过代替人类确认。

| 位置 | PR / issue | 独立交付闭环 | 合并前验证与边界 |
|---|---|---|---|
| 1（已合并） | #390 / #350 | 源码扫描排除产物且不会静默少扫Git可见源码 | 2026-10-22 rebase合并 `2f51f13099e273eaaf1a5e14b27825e7686bb5bc`，#350 CLOSED；后续迁移#396保持OPEN |
| 2（已合并） | #389 / #357 | 六位置谱系派生，关系态与CI状态正交，共享年龄及翻转时刻 | 2026-10-22 rebase合并 `b3bccadebe9b960eb5fca1b525adfacff7b5e6dd`，#357 CLOSED；消费义务#234/#281/#150已回读 |
| 3（已合并） | #391 / Refs #186 | pnpm根解析前置守卫及失败指引 | 2026-10-22 rebase合并 `09dd18f0c50abd851b42d0eb3db062154b980866`；#186完整验收仍OPEN |
| 4 | #388 / #355 | Host组合GitHub研发/Actions，单请求全等待预算 | 独立预算与回滚反例；人类已明确选择保留degraded只读尝试，#355 comment6333568345；最终head门禁后按授权rebase合并 |

以上仅按独立能力与收尾风险选序，不新增规划依赖。每次前项合并后，后项在真实main上重锁、rebase、核对range-diff与受影响回归，并等待新head CI和独立批准。预演不能替代真实main；技术债表和索引冲突保留双方全部事实，未来各PR合入时分别带入自己的`docs/review/pr-<n>-mmp-review.md`。合并回读使用各PR的state/headRefOid/mergeCommit及对应issue状态，本文不预写未来合并SHA。

### 4.11 2026-10-22 · PR #397–#399 MMP 评审收尾

人类在本次评审会话直接授权：无 P0/P1 或只有 P2/P3 的 PR，由评审会话修复、独立复评、归档、整理交付提交、核对 issue 后 rebase merge；有 P0/P1 且已有实现会话则完整交回修复，完成后再复评。本授权逐项覆盖 #397/#398/#399，不包含代写 Planning Status 或阻塞关系。

| 位置 | PR / issue | 独立闭环 | 已知冲突与下一门 |
|---|---|---|---|
| 1（已合并） | #397 / #233 | 有界谱系锚点查找与持久化验收 | 2026-10-22 rebase 合并 `97f54ebbe8389acc1e603721eece5847c886f3c4`；树等于独立批准 head，#233 CLOSED。 |
| 2（已合并） | #398 / #363 | 完成计划归档、路径与短索引 | 两条 P2 已修复并独立复评，2026-10-22 rebase 合并 `8b7429778c3a2bf322744ca32c1d07b32fb8c1f5`；树等于批准 head，#363 CLOSED。 |
| 3 | #399 / #186 | 原生测试解析隔离 | 初审 P1 已完整交接；原会话未执行后，人类明确改派本会话。修复覆盖 workspace 包内构建目录与传递导入，真实新 main 上的新 head 独立复评、marker 对照、pack 后回归及 CI 通过后才合并。 |

2026-10-22 人类对 #399 的后续直接答复为“本会话接手 #399（推荐）”。该决定取代原实现会话的修复归属，不改变 P0/P1 不得合并的门槛。旧 REQUEST_CHANGES 保留，当前 SHA 必须有自己的评审结论。

初审输入为 `main@6aa6592`，#397 `81c989e`、#398 `9cbaf6f`、#399 `f85568f`；既有顺序并集 `test/lineage-controls-acceptance@7824aaac` 经协调者独立重跑 `pnpm verify` 为 1924 + 7、零失败。关键实现 blob 与三个输入 head 相同，110 个受管测试的正文和首 import 并集均保持。该绿色没有消除 #399 的真实 marker 反例。索引预演为 Active 1 / Completed 104、18,930 字节；实际合并时重新核对，不用预演代替真实 main。

每次前项合并后，后项重新 fetch、必要时 rebase 并核对 range-diff、受影响测试和公开面检查；备份 ref 与精确 lease 防止覆盖并发推送。每个 PR 的全矩阵保存在其自身的 `docs/review/pr-<n>-mmp-review.md`。可选 `Create review session` 的当前失败已逐项核对为端点连接失败，由 #364 承接；唯一保护必需检查是 `PR Fast Gate`。最终结果以 `gh pr view <n> -R SingularityKChen/harness-projects --json state,headRefOid,baseRefOid,mergeCommit,reviews,closingIssuesReferences`、`gh pr checks <n> -R SingularityKChen/harness-projects` 和对应 issue 回读为准，不预写未来 SHA。

### 4.12 2026-10-29 · PR #445、#454–#456 人类授权收尾

本轮选择 #454 → #455 → #456 → #445，均为独立 main-base PR，不建立原生栈或新规划依赖。固定原 head 的逐项变基预演无冲突，组合 head 与执行证据见 [本轮评审记录](../review/2026-10-29-pr445-pr456-mmp-review.md)。每步合入后先按真实 main 重核下一项；若出现新冲突或未修复P0/P1，停止该项合并，不能沿用预演代替。

| 位置 | PR / 分支 | 闭环 | 收尾约束 |
|---|---|---|---|
| 1 | #454 `fix/start-work-visibility` | Closes #349 | 准入与Controller重放；先保留原head、整理提交、复评与当前head门禁 |
| 2 | #455 `fix/start-work-owner-fencing` | Closes #420 | 更新至已含#454的main；保留generation2旧库拒绝与外部唯一性边界 |
| 3 | #456 `fix/host-command-authority` | Closes #423 | 更新至已含#455的main；重核真实profile根与生产打包 |
| 4 | #445 `docs/demo-user-guide` | Closes #444；Refs #236 | 更新#420已交付事实与profile根，人工走查/独立安装仍未接受 |

2026-10-29 已回读 #454→`3160568431fe9417147ade1fb379a4ff652c8ffd`、#455→`cfbdca6b5d4eeabc950990d1aed45a68f456794d`、#456→`ba13dd90af9ceeff7405f95496a8ecc77bb6ce5c` 均 MERGED。#445 已按这些实际落点更新owner围栏与profile目录，最终状态按本轮评审记录所列命令重读。

授权为本会话人类对这四个PR的直接条件授权；没有未修复P0/P1才可用rebase merge。最终状态用评审记录中的只读命令重算，不以本队列表替代当前远端事实。

## 5. 历史：2026-09-18 那一轮的实测结果

以下是 2026-09-18 完成的上一轮评审（9 个开放 PR：#12 #19 #21 #3 #11 #13 #33 #35 #37）的**实测记录**，不是当前队列的一部分，也不是可以直接套用的模板——它作为一个已经发生过的具体案例，说明第 2 节的流程为什么长这个样子。来源：`docs/review/2026-09-18-mvp-delivery-review.md`。

九步里有五步在本地 rebase 时报冲突，GitHub 的 rebase merge 对这五步全部无法自动完成：

| 步骤 | PR | rebase 结果 | 冲突点与解法 |
|---|---|---|---|
| 1 | #12 | clean | —— |
| 2 | #19 | 冲突 | `AGENTS.md` 三处，均"两边都保留"；作者已在 PR 描述里正确预测 |
| 3 | #21 | clean | —— |
| 4 | #3 | 冲突 | `docs/README.md` 的 Completed 表，两边各加一行 |
| 5 | #11 | 冲突 | `AGENTS.md` 索引表，两行级 |
| 6 | #13 | 冲突 | `AGENTS.md` 索引表，两行级 |
| 7 | #33 | 冲突 | `docs/README.md` 的 Active 表，与 #12 替换的是同一行占位——**这一处冲突未被 #33 的描述声明过**（结构性教训见第 6 节） |
| 8 | #35 | clean | 描述里正确要求排在 #12 之后（引用其 §8.6 变更）与 #33 之后（ExecPlan 链接） |
| 9 | #37 | clean | 该 PR 因另外两个 P0 级问题暂缓合并，与冲突无关 |

最终 8 个 PR（除 #37）全部合并，`main` 上 `pnpm verify` 与 `workflow-check` 的结果与合并前的预测逐字一致。

## 6. 结构性教训

第 5 节第 7 步（#33）不是"忘了预演"，而是**预演了错误的对象**：#33 用 `git merge-tree` 对 #3 做过预演并在描述里写"已确认无冲突"，但 #33 自己要求排在 #12 之后，而与 #12 冲突的正是同一份 `docs/README.md`、同一行占位符。对 #3 的预演结论本身是对的，但它回答的不是这次合并会遇到的问题。

由此得到一条可以直接执行的规则，写在这里供以后每一次排队引用：

> 一个 PR 的"无冲突"声明，必须对**它声明的合并位置之前的所有 PR**做预演，不能只对着其中任意一个看起来相关的对象。

第 2.2 节的预演步骤——从位置 1 依次变基到自己前一位，而不是挑一个分支单独比较——就是这条规则的操作化。

### 6.1 修误报的 PR 应当提前

2026-09-18 的第二轮又得到一条，来源不同：五个 PR 都带着同一份 ExecPlan，而当时未加固的发布面扫描器把那份计划里**列举误报字面量的那一行**判成真实泄漏——于是四个完全合规的 PR 都挂着红的 `Disclosure scan`，而修这个误报的正是队列里的第五个 PR。

> 一个 PR 若修的是**影响队列中其它 PR 检查结果**的误报，应当提前到它们之前。判据不是「谁更重要」，而是「谁的红叉是别人造成的」。

这与第 6 节那条规则的共同点值得点出：两者都是「排队顺序本身携带信息」——顺序不只是变基顺序，它决定了每个 PR 在评审时**看起来**合不合规。一个长期挂红的 advisory 检查会把人训练成忽略它，而那正是 `AGENTS.md` §9.2 警告的「绿了就等于查过了」的镜像形态。

### 6.2 并行会话会产出互相冲突的产物，而排队表看不见

同一轮里三个会话并行工作，产出了两处排队表无法预先发现的交织：

- **同名文件、不同 API**：#61 与 #56 都创建了 `scripts/board-workflow-check.mjs`，实测 rebase 硬冲突。两者是同一个 issue（#45）的两种切法。
- **叠在 draft 之上的分支**：#63 直接基于 #59 的分支开出，因此 #59 之前不可合并——而 #59 当时还是 draft。

排队表只记录「已知的 PR 之间怎么排」，它不会告诉你「另一个会话此刻正在改同一个文件」。目前没有机制能自动发现这件事；可行的最小对策是**开工前先看一眼 `gh pr list --state open` 与 `git ls-remote --heads origin`**，把「这个文件有没有别人在动」变成排队前的一次显式检查，而不是合并时才发现。



## 7. 一个悬而未决的问题：批准门禁

如实记录，不作为可以照搬的先例：2026-09-18 那一轮合并时，分支保护要求至少 1 个批准，而全部 9 个 PR 的作者与执行合并所用的凭据是同一个账号——GitHub 不允许账号批准自己提交的 PR。人类伙伴显式授权后，8 个 PR 改用管理员权限（`--admin`，仓库的 `enforce_admins=false`）合并，绕过的只是批准门禁：**检查门禁全程是真绿的**，每个 PR 合并前都实跑过 `pnpm verify` 与 `node scripts/workflow-check.mjs` 并得到通过结果。

这不是这份文件可以替你决定的问题：单账号仓库里"必须有 1 个批准"这条约束目前只能靠管理员权限绕过，它作为门禁的实际效力应当被重新评估——要么显式接受它当前是形式性的并写清楚，要么引入第二个账号或评审者让批准门禁真正生效。在这个决定做出之前，任何一次用管理员权限绕过批准合并的操作，都应当像 2026-09-18 这次一样，在合并记录里如实写明"绕过的是批准门禁，检查门禁保持真绿"，不要笼统写成"已合并"。

**关闭引用的两次相反实测（2026-09-21 与 2026-09-23）：改正文之后读到什么，不能预先推断**

这一节原来只写了第一次观测，并据此下了一句普适结论。第二次观测把它推翻了，所以两次都留在这里——第一次作为反例，不是被删掉。被删掉的那句原文是：

> **关闭引用一旦登记，就不会随正文编辑撤回（2026-09-21 实测）**

> **Superseded by 观测二（同节下方，2026-09-23）**：这条普适结论不再成立；原文以上面引号内的形式保留，不另立副本。

**观测一（#108，2026-09-21）：改正文没有撤回——只在该次 3.5 分钟的回读窗口内成立。** 它的正文原本同时写着 `Closes #25` 与 `Closes #4`，于是 PR 侧 `closingIssuesReferences = [4, 25]`、issue #4 侧 `closedByPullRequestsReferences = [108]`。随后把正文里那一行改成 `Refs #4`，又进一步删掉了正文中**所有**字面 `Closes #4`（包括行内代码里的），等 3.5 分钟后回读：

```bash
gh pr view 108 -R SingularityKChen/harness-projects --json closingIssuesReferences,updatedAt \
  --jq '"closing=[\([.closingIssuesReferences[].number]|join(","))] bodyUpdatedAt=\(.updatedAt)"'
# 实测输出：closing=[4,25] bodyUpdatedAt=2026-09-22T03:20:12Z（正文确实已被编辑）
grep -c -i 'closes #4' <<<"$(gh pr view 108 -R SingularityKChen/harness-projects --json body --jq .body)"   # 实测：0
```

> **后续复读（2026-09-28）**：上面那个区块记的是 2026-09-21/22 的读值，**不是现值**。同两条命令现在读到的是 `gh pr view 108 -R SingularityKChen/harness-projects --json closingIssuesReferences` → `[25]`、`gh issue view 4 -R SingularityKChen/harness-projects --json closedByPullRequestsReferences` → `[]`，而 #4 仍是 `OPEN`（见下面「#108 的具体后果」的回读）。也就是说观测一的「没有撤回」没有保持到复读时刻——这正好是本节结论的又一例（**不要把这个区块的输出当成现值，也不要把任何一次读值当成规则**），但本节结论不依赖它是否保持。

**观测二（#161，2026-09-23）：改正文之后回读到 `[]`。** 正文里的 `Closes #139` 改成 `Refs #139`，同样等 3.5 分钟后回读：

```bash
gh pr view 161 -R SingularityKChen/harness-projects --json closingIssuesReferences             # 改前 [139] → 改后 []
gh issue view 139 -R SingularityKChen/harness-projects --json closedByPullRequestsReferences   # 改前 [161] → 改后 []
```

**结论：`closingIssuesReferences` 不是正文的实时函数，两个方向都不成立。** 它既出现过「清空正文后不变」，也出现过「改一行就撤回」。本文件**不给出机制**（那需要受控实验），只给两条操作规则，另附两条读法纪律：

- **改完正文必须回读这两个字段本身**，不要假定「已经撤回了」或「一定撤不回」——两种假定都被实测推翻过。回读命令是 `gh pr view <n> -R SingularityKChen/harness-projects --json closingIssuesReferences` **加上** `gh issue view <i> -R SingularityKChen/harness-projects --json closedByPullRequestsReferences`（`<n>` 是 PR、`<i>` 是被引用的 issue；**两个字段都要读**，只看一侧会漏掉另一次观测里的那种不一致）。
- **写 `Closes #N` 之前先想清楚**：如果回读显示没有撤回，它就不是一个可以事后收回的标记，写错了只能靠合并后 `gh issue reopen <n>` 补救（补救命令与判据见下面「#108 的具体后果」一节；那一节记录的是「引用没撤回」这个形态，而它自己的回读显示 #4 最终**并没有**被实际关闭——两种结局都出现过，所以仍然以回读为准，不要照搬任何一节的结论）。本仓库自己的 `linkedIssues()`（`scripts/policy-check.mjs`）会把行内代码里的引用剥离，因此它算出的 `closes` 可能**少于** GitHub 实际登记的——两套口径不要互相替代。
- **不要把观测二读成「正文编辑导致了撤回」。** 本文件不给出机制（见上），而且 §4.4 已经记录过同一个字段在**什么都没改**的对象上从 `[]` 变成非空——#161 又是一条 base 非默认分支的 PR，正是 §4.4 显示为不稳定的那一群。一次 before/after 分不开「编辑导致」与「§4.4 式自发翻转」。所以标题与结论都只写**读到了什么**，不写**为什么**。
- 本文件 §4.4 里「**机制：未确定。**」那条纪律因此再添一例。**判定关闭关联永远读这两个字段本身，不要从正文推断。**

**#108 的具体后果（需要在合并时处理）**：按本节结论，**不能在合并前推断它会不会关掉 #4**（「一定关」与「一定不关」都被推翻过），只能回读；本节末尾的回读显示它**没有**关掉 #4（`#4` 至今 `OPEN`）。原本的前提是 #4 的验收条件为六条行为、其中行为 6 判 `inconclusive`（`release-gates.md` §1：无法判定等同于不满足），据此的补救文案是合并 #108 之后回读并重开：

```bash
gh issue view 4 --json state          # 期望 OPEN；若为 CLOSED 则：
gh issue reopen 4 -c "被 #108 的关闭引用自动关闭；revise 清单（R1–R8）未落地，见 docs/architecture/gate-e1-ruling.md §4（#108 交付）。行为 6 已由 L1（#119）补测，L1 提议改判 pass（待人类伙伴采纳），不再是重开的理由。"
```

**Superseded by L1（#119，2026-09-23）**：上面这段的前提"行为 6 判 `inconclusive`"已不成立——L1 补测后**提议**行为 6 改判 `pass`（裁决 §2.6；**采纳权在人类伙伴**，采纳前不得作为事实写入 #4），因此"无法判定等同于不满足"这条理由不再适用于行为 6；#4 保持打开的理由改为 **`revise` 的 R1–R8 尚未落地**（其中行为 1 的成员关系落点仍缺模型落点）。`gh issue reopen` 的命令文案已按此订正，避免往 #4 写入"行为 6 仍为 inconclusive"这条与裁决相反的话。**回读（2026-09-23）**：`gh issue view 4 --repo SingularityKChen/harness-projects --json state,comments` → `state = OPEN`、无评论，即 #108 的关闭引用没有实际关闭 #4，这段补救文案没有被执行过。

2026-10-22 最终整合补记：#393/#392/#394 已依次 rebase 合并，对应 issue #362/#297/#335 均 CLOSED。#395 在真实 `main@5f4dcbe6f080d30b9df3e1cddd4832ff03a1e9ca` 上解决既定四文件冲突，其 apps/packages/tests/scripts/workflows 产品文件集合与已通过 1808+7 的修复并集 `a4440bd45b725d7f2c398127200db765bab49c06` 的 Git blob 清单完全一致（SHA-256 `dcbd55267c3ca727ec892aef0825d965127ddd2ab515c9ba8f71b21c3d6f2807`）。#395 的最终 head/mergeCommit 及 #282 关闭结果以 `gh pr view 395 -R SingularityKChen/harness-projects --json state,headRefOid,mergeCommit` 与 issue 回读为准；本段不预写未来合并 SHA。

2026-10-22修复收尾整合：#390/#389/#391已按顺序rebase合并，#350/#357关闭、#186保留OPEN。#388在真实`main@09dd18f0c50abd851b42d0eb3db062154b980866`上完成最后变基，其产品Git blob清单与先pack后verify1886+7的固定修复并集完全一致，SHA-256 `4e0a28e18b93b86710c70640095cf52ff7f4df92a9430574e1bb892cc1c43e90`；权限决定仅补文档，不改变已复评的现有degraded策略。#388实际mergeCommit与#355关闭以`gh pr view 388 -R SingularityKChen/harness-projects --json state,headRefOid,mergeCommit`及issue回读为准，不预写未来SHA。

## 2026-10-27 · PR #406–#409 授权收尾

本轮人类直接授权条件见 `docs/exec-plan/completed/2026-10-27-pr406-pr409-review-followup.md` 的 Decision Log；只在无P0/P1、非阻塞修复独立复评且当前版本门禁通过后执行。完整前序已在一次性clone预演，观察基线为2026-10-27 `main@f6ea9713`，候选`f49334fb`；预演是已命名版本的事实，不替代真实main逐步回读。

| 顺序 | PR / issue | 接合点与处置 | 合并结果回读 |
|---|---|---|---|
| 1 | #406 / #230 | 安装包、两P2不涉及的构建字节与既有S3相同；承载本批持久控制/评审索引。 | `gh pr view 406 -R SingularityKChen/harness-projects --json state,mergeCommit,headRefOid` |
| 2 | #407 / #356 | 与#406的Completed索引冲突，两行保留；自身四门激活确认P2已复评。 | `gh pr view 407 -R SingularityKChen/harness-projects --json state,mergeCommit,headRefOid` |
| 3 | #408 / #142 | 六文件：保留绑定和StartWork两个命名选项、完整消费者测试与Completed索引；不得丢默认可省略branchName。 | `gh pr view 408 -R SingularityKChen/harness-projects --json state,mergeCommit,headRefOid` |
| 4 | #409 / #234 | 十一文件：合并Host操作与UI prop链，保留全部三命名选项、scope门、execution refresh token及remote名单测试；索引全保留。 | `gh pr view 409 -R SingularityKChen/harness-projects --json state,mergeCommit,headRefOid` |

每条合入后fetch真实main，再变基下一条；共享历史先backup再精确lease。最终产品blob必须与已独立验证的完整前序对应版本相同，变动则重审重测。只执行rebase merge，issue验收与规划Status分离。跨PR证据见 `docs/review/2026-10-27-pr406-pr409-mmp-review.md`。

2026-10-27 +08 本批逐步回读：#406已rebase合并为`f60236748e7aa34713342c4361cfc034f50aaae7`、#230CLOSED；#407已rebase合并为`d310a06c933e8801462962b3a4feedf5e79ec400`、#356CLOSED；#408已rebase合并为`6a335358458afe83c1af9bc33227a0aaffd06406`、#142CLOSED。#409继续按上表当前头门禁及回读命令执行，未在记录中预写成功。


## 2026-10-29 · PR #441–#443 授权收尾

直接用户授权与完整矩阵见 `docs/review/2026-10-29-pr441-pr443-mmp-review.md`。共同初始 base `main@bb9a7a259ab81ca89f01d03aa837555607a74fdd`，以下顺序没有产品依赖；仓库外 clone 的完整前序预演已完成。每条合入后 fetch 真实 main，再更新下一条；精确 lease 与当前 head 批准/门禁是前置条件。

| 顺序 | PR / issue | 接合点与处置 | 最终结果回读 |
|---|---|---|---|
| 1 | #441 / #337 | 承载本批索引/队列；唯一 P2 为端口 scope 说明，已独立复评 | `gh pr view 441 -R SingularityKChen/harness-projects --json state,mergeCommit,headRefOid` |
| 2 | #442 / #200 | 仅 Completed 索引预演冲突，保留两边全部条目；产品树无冲突 | `gh pr view 442 -R SingularityKChen/harness-projects --json state,mergeCommit,headRefOid` |
| 3 | #443 / #366/#429 | 同上，保留三份计划索引；visible/redacted 语义与八列 UI 一并保留 | `gh pr view 443 -R SingularityKChen/harness-projects --json state,mergeCommit,headRefOid` |

对应 issue 回读 CLOSED；父项和人工 Demo/R1 不随本批关闭。merge 只推进工程事实，规划 Status 保持人类所有。记录不预写未来 merge SHA。


## 2026-10-30 · PR #461–#463 条件授权收尾

人类在本会话直接要求：没有 P0/P1 时，由评审会话修复、独立复评、归档、整理提交、核对 issue 并以 rebase 合并。完整风险矩阵和版本证据见 [本轮记录](../review/2026-10-30-pr461-pr463-mmp-review.md)。三个分支不是原生 stack，#462/#463 均只依赖 #461；选定顺序不新增规划依赖。

| 顺序 | PR / issue | 闭环与接合 |
|---|---|---|
| 1 | #461 / Refs #446 | 共享 Host 主题框架；尚缺人类具体界面参数确认，保持 #446 OPEN，不通过 PR 或 commit 关闭 |
| 2 | #462 / Closes #430 | 移到 #461 合入后的实际 main；保留详情长标识/原生控件 P2 修复和全部 Completed/Review 索引 |
| 3 | #463 / Closes #447 | 移到前两项合入后的实际 main；保留表单状态和已结算的安装件新断言/最终组合验证；索引两边都保留 |

每条合入后 fetch 真实 main；重新锁定下一条 head/base、diff、产品blob、当前 CI/PR Fast Gate、threads 与 issue双向关联，再取得当前 head 的评审结论。共享历史修改前保留 `backup/pr<n>-before-mmp-review-20261030` 并用精确 lease，不覆盖并发修改。最终产品/测试树须与已独立验证的 `test/mmp-ui-final@a9c277a` 一致，有差异就回到验证门。#427/#446/#449/#457/#459、组合浏览器与 R1 均不因 merge 自动接受；不改 Planning Status。


## 2026-10-30 · PR #476–#478、#480 条件授权收尾

直接用户授权、完整首轮矩阵与证据入口见 [本轮记录](../review/2026-10-30-pr476-pr480-mmp-review.md)。四条独立main分支，无原生stack关系。顺序为#477/#475 → #476/#448 → #478/#434 → #480/#479。两P2须独立复评；每条合入后fetch真实main再更新下一条，保留Completed/Review索引全部条目。恢复引用为 `refs/backup/pr<N>-before-mmp-review-20261030`，push用精确lease，当前head的PR Fast Gate与新批准是合并前提。只执行带预期head的rebase merge并回读issue；#449、#427及R1不因merge自动接受，Planning Status不改。
## 2026-10-30 · PR #464 / #466 / #467 / #469 / #472 条件收尾

本轮矩阵、原始版本及条件授权见 [本轮评审记录](../review/2026-10-30-pr464-pr472-mmp-review.md)。选定操作序列如下；#464 独立，后四层是必要原生依赖栈，不新增规划依赖。

| 顺序 | PR / issue | 当前接合门 |
|---|---|---|
| 1 | #464 / #436 | 唯一 P3 已修复独立复评；每次 main 前移后重锁 base/head 与 strict checks |
| 2 | #467 / #204 | 唯一 P3 同上；重放到 #464 后真实 main，保留持久意图与原回归 |
| 暂缓 3 | #466 / #465 | 失败脱敏重启复活 P1 已集中交原实现会话，修复复评前不能合并 |
| 暂缓 4 | #469 / #468 | 跨 owner 返回窗口 P1 同上；依赖 #466 当前修复版本 |
| 暂缓 5 | #472 / #457 | 非阻塞 UI 未决提示 P2 由评审会话修；依赖前两 P1 全闭环及预算/最终浏览器门 |

每层只以当前 head 的独立批准、真实 CI、全部线程和 issue 关联进入下一门；原生栈 `merge-async` 明确指定 `merge_method=rebase`。用户未授权规划 Status 或依赖变更，实际安装件 UAT/R1 不由本批合并推导。

2026-10-30 本批回读：#464已rebase合并为`52b0900906b001129464e765e8849ed84ad068c5`，#436 CLOSED；后层仍按各自当前head门，不继承旧批准。

## 2026-11-07 · PR #571、#576–#579 精简批次

直接条件授权、矩阵和组合证据见[本轮记录](../review/2026-11-07-pr571-pr579-mmp-review.md)。五条独立 main 分支依次 #571/#570 → #576/#572 → #577/#573 → #578/#575 → #579/#574，顺序仅用于真实 main 更新与组合验证，不创建规划依赖。每条最终 push 后重锁 head/base、PR Fast Gate、全部 threads、issue 关联与批准，再以精确 head 执行 rebase merge；下一条 fetch 后保留全部索引。原 head 保存在 `refs/backup/pr<N>-before-mmp-review-20261107`。Planning Status、父项、安装 UAT 和 R1 均不因合并自动接受。

## 2026-11-11 · 首发界面原生栈 #616 收尾

本评审会话人类原任务要求修复、复评、归档、核对 issue 后以 rebase 合并，并直接续令“继续评审流程”。#610 已合入 main；以下顺序保留已有原生依赖，不新增规划关系。

| 顺序 | PR / 关闭项 | 进入下一门的要求 |
|---|---|---|
| 已合入 | #611 / #614 | 2026-11-11 SGT 回读 MERGED，main提交 `aee7c704550bba35d0cad51eee37e20ca75fc983`；#614 CLOSED，文件树等于批准头7173f8bc。 |
| 已合入 | #615 / #604 | 2026-11-11 SGT 回读 MERGED，main提交 `430a6f9363b7937c8d8d494a78ad301893d2df34`；#604 CLOSED，文件树等于批准头fd41c5e9。 |
| 3 | #612 / #605 | 自动重放后比对完整树，保留零可读空态、共享查询与单详情；重新核对新头批准和门禁。 |

恢复引用为 `refs/backup/pr<N>-before-authorized-merge-20261111`。每层使用原生 `merge-async`、预期 head 与 `merge_method=rebase`，合入后回读 PR、issue 和真实 main。后层若自动重放则核对文件树，若内容不同回到对应验证门；不凭旧批准合并。#145/#608/#599、Planning Status及R1不由本批关闭。
