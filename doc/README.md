# pi-session-insights 文档入口

> **English contribution guide:** [README.md](../README.md) (usage) · [README-zh.md](../README-zh.md) (Chinese companion) · [AGENTS.md](../AGENTS.md) (engineering rules). Keep both READMEs and this map in sync; user-visible release notes go to `CHANGELOG.md`.

本文件只做导航。每类文档各有一处权威，不在此处复述正文内容。

1. [执行进度与当前状态](../PROGRESS.md)
2. [工程入口与能力口径](../README.md) / [中文版](../README-zh.md)
3. [规格正文](./规格/)
4. [术语表](./术语表.md)
5. [决策档案](./决策档案/)
6. [经验笔记](./经验笔记.md)
7. [代理协作规则](../AGENTS.md)

分层约定：

- `README.md` 与 `README-zh.md` 是**现行能力与统计口径**同一正文的英文／中文版本（命令、工具、UI 行为、时间表达、项目结构），两份同步维护。
- `doc/规格/` 是**契约、接口与产品规则**的唯一正文（当前为 PRD）；实现进度与口径以 README 与代码为准。
- `doc/决策档案/` 是难逆转决策的刻碑，写了不删；修订以「后记」追加，不改写原文结论。
- `doc/经验笔记.md` 是可改做法与避坑经验的活页。
- `doc/references/` 只保存来源、验证记录与历史阶段，不作为并行需求或现行实现权威。

本机原始现场（截图、抓包、原始日志）放仓库根 `.artifacts/`，已被 Git 忽略；引用它不表示文件随仓库分发。

## 规格正文（`doc/规格/`）

| 文件 | 回答什么 |
|---|---|
| [PRD-pi-session-insights.md](./规格/PRD-pi-session-insights.md) | 定位、形态分层、候选维度、按天 LLM 读写、配置化归档、测试接缝、Out of Scope；顶部附「当前实现对照」说明与实现的关系 |

## 决策与经验

- [决策档案/README.md](./决策档案/README.md)：ADR 索引，一行一条（编号 + 标题 + 一句话主旨）。
- [经验笔记.md](./经验笔记.md)：可改的做法与避坑经验（现象 + 做法 + 证据）。

## 证据与历史（`doc/references/`）

只保存来源、验证记录与历史阶段，不维护第二份现行正文：

| 文件 | 内容 |
|---|---|
| [01-context-mode会话信息分析参考.md](./references/01-context-mode会话信息分析参考.md) | 对照 context-mode 的分析层心智模型：论证「Pi 原生 JSONL 够丰富、可只读长出 insight 层」及三档借鉴分级 |
| [02-pi-dusage即时加载面板参考.md](./references/02-pi-dusage即时加载面板参考.md) | 对照本地 pi-dusage 的先挂载 overlay、后异步刷新机制，界定 `/insights` 面板可借范围 |
| [路线地图.md](./references/路线地图.md) | pi-token-stats 时代路线图，已被 PRD 取代，仅作历史追溯 |

## 维护规则

- 能力、统计口径、命令或工具变化 → 同步更新根 `README.md` 与 `README-zh.md`；需求与范围变化 → 更新 `doc/规格/`。
- 难逆转决策 → 新增 ADR 并同步 `doc/决策档案/README.md`；可复用做法 → 追加 `doc/经验笔记.md`。
- 日常事实先写入本仓中文 `CHANGELOG-zh.md`；准备发布时按版本把用户可感知的已完成变化同步到英文 `CHANGELOG.md`；两份 changelog 都随 npm 包发布。本机原始现场 → `.artifacts/`（Git 忽略）。
- 当前状态与接续位置 → 只更新根 `PROGRESS.md`，不从 `doc/references/` 的历史记录倒推现状。
