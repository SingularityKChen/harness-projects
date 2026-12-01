# PR #700 MMP 交付评审

## Purpose / Big Picture

判断安装态多项目走查包及实际观察能否作为独立文档交付；人类接受和父项验收保持独立。

## Context and Orientation

2026-12-01 SGT 初始锁定：PR #700，`test/mp-installed-acceptance@320bdc2eb27d54186228b1e7492affd967614b16`，`main@f5b731a4b695cb6cf61070cfbd1746fc05f0639d`。关联 `Refs #694`、`Refs #636`；后续问题 #702–#704。完整事实按 `gh pr view 700 -R SingularityKChen/harness-projects --json headRefOid,baseRefOid,closingIssuesReferences,statusCheckRollup` 与全部 review threads 重读。

## Design / Spec

先建风险矩阵，再核对文档、安装面、证据身份、验收关闭语义和现有 issue。采用文档范围修复；不为文档增加无法证明人类接受的结构测试。

| 级别 | 风险对象 | 判别证据 | 审查结果 |
|---|---|---|---|
| P0 | 虚构人类接受、自动关闭父项或暴露访问材料 | 逐条核对接受语句、关闭关联与公开面 | 无新增缺陷 |
| P1 | 安装/恢复步骤破坏真实数据；错误资格导致无法完成走查 | 支持版本、隔离 profile、代际与回滚机制 | 无新增缺陷 |
| P2 | 过时规则或矛盾步骤使第三方无法复现身份与验收 | 文档流程、实际观察、issue 原文、反例 | 两项 P2，见下文 |
| P3 | 来源/路径/状态与命令不清；不必要重复 | 链接、可执行命令、计划生命周期和规模 | 同根因的过时状态与计划范围一并修订 |

分层覆盖代码（本 PR 零产品代码）、产品闭环、架构状态拥有、测试与证据判别力、失败反例、issue 验收及设计成本。

## Global Constraints

唯一写入本 PR 工作树文档。评审用 `gh-review`（Singularity-AI-Bot），修复与提交用 `gh` / git（SingularityKChen）。公开文档仅仓库内相对路径。用户已在本会话点名 #690、#699–#701，授权本会话负责修复、独立复评、归档、整合、核对 issue、rebase 合并和相关清理；Planning Status 不在授权范围。

## Plan of Work

Batch 1：锁定全部线程/checks、风险矩阵及验收依据，完整评审后一次性提交意见。Batch 2：按根因修复并独立复评，明确文档交付与未完成的人类接受。Batch 3：归档相应已完成范围、整理提交、当前 head 门禁后 rebase 合并及回读。

## Validation and Acceptance

在检出 `test/mp-installed-acceptance` 的工作树根执行 `node scripts/rule-checks.mjs disclosure origin/main`、`node scripts/rule-checks.mjs size origin/main` 与 `git diff --check origin/main...HEAD`；期望零命中、规模通过、无空白错误。逐个检查新增本地文档链接存在及 issue 双向关闭关联。该文档验证不代替安装态人类接受。

## Progress

- [x] (2026-12-01 SGT) 锁定初始 head/base，先建立 P0–P3 风险矩阵。
- [x] (2026-12-01 SGT) 完整初审：无 P0/P1，两项 P2；已核对现有 issue 及反例，待一次性提交 review。
- [x] (2026-12-01 SGT) 两P2修复及独立复评完成；同根因旧Web说明和无效文档命令P3一并修订。
- [ ] 最终head托管门禁与授权rebase收尾。

## Surprises & Discoveries

完整审查发现两项非阻塞文档问题：

- P2：`docs/product/installed-core-acceptance.md:446` 要求已选 Desktop `0.2.2-rc.5` 直接重跑旧 Web H1–H9，但步骤仍写 Ctrl+C/--patch、profiles/web 路径与浏览器响应式模式；ExecPlan 的 Web-only/禁止改真实 profile 规则未就地标被人类新决定替代。保留 Desktop 实测和选择，改成适用的停机/备份/路径/逐项复验协议；未执行步骤与显式接受仍留给 #694。独立复核纠正初稿“Desktop 不在本指南验收范围等于全仓禁止”的过强推断，不新增无依据的资格门。
- P2：同文档 `:344` 的可重放身份检查只比较两个历史提交，实际构建 HEAD 未进入比较；安装包却从当前检出构建。实跑该固定比较 exit 0，即使将实际候选换成 #701 的产品变更也仍为 0，而真正比较该候选为 exit 1。应比较实际构建 HEAD，固定历史值保留为观察快照；源码变化时重新记录产物身份。

代码/架构：零产品代码变更；文档不改变 Provider ack、schema、Host ABI 或 Planning Status。#702/#703 的产品故障及 #704 交互改进已有独立 issue，不重复创建。验收：#694 判据 5 未勾、#636 OPEN，当前 PR 的 closingIssuesReferences 为空。初始所有 threads/reviews 为空，当前 CI 绿。

2026-12-01 SGT：四份变更文档的 Markdown 相对链接均存在；历史/实际 #700 生产输入比较 exit 0，#701 反例 exit 1。未重跑真实人类走查，也未更新真实 profile。

## Decision Log

2026-12-01 SGT：本会话直接用户授权指定本会话负责四条 PR 后续，覆盖修复到 rebase 合并及清理；不再重复询问 owner 或合并许可。Rationale：授权已点名目标和动作，仍按当前 head 的证据门执行。

## Idempotence and Recovery

只对本 PR 文件按根因修改。共享历史整理前保留 backup ref，精确 lease 推送；发现并发 head 变化停止覆盖并重读。文档可通过 revert 对应交付提交恢复。

## Interfaces and Dependencies

依赖 GitHub 当前 PR/issue、`docs/product/demo-install.md` 与 `docs/product/installed-core-acceptance.md`；本 PR 不修改 Provider、数据 schema 或 Host ABI。

## Outcomes & Retrospective

初审review `6128706493` 一次提交两P2并APPROVE。两P2已修复并独立复评，有限文档交付归档成立；#694原完整人验/接受继续未完成。最终结果仍以当前head门禁为准。

## Bottom Change Note

2026-12-01 SGT：初审前建立锁定事实、风险矩阵、授权边界和验证入口。

- 2026-12-01 SGT：独立复评确认实际构建来源正负对照、Desktop协议及有界归档；同时修订复评发现的一组旧说明/无效grep P3，未新增产品改动或接受结论。
