# pi-session-insights — Agent 规范

## 文件职责与阅读顺序

- 本文件只记录会话分析与日报扩展长期隐私、数据和交付边界，不复制当前维度、模块清单或其他包的安装状态。
- 修改前读取 `README.md` / `README-zh.md`、`PROGRESS.md`、`doc/README.md`、当前需求规格、目标目录 README、`package.json`、实现和测试；能力与统计口径以当前代码和 README 为准，需求与范围以 `doc/规格/` 为准。
- `doc/references/` 下的调研与历史文档、以及被覆盖的 ADR 只提供背景，不作为当前实现权威。

## 只读与隐私边界

- Session JSONL 和各扩展公开的脱敏数字 usage ledger 是只读来源；绝不修改来源文件，也不引入工具拦截、sandbox 或 PreToolUse 路由来采集更多数据。
- 原始 prompt、模型输出、路径、文件内容和敏感错误不得进入日志、缓存、日报夹具或远端请求。
- 数字洞察由确定性扫描和纯函数聚合产生，不调用 LLM；LLM 只用于用户请求的日报总结，并且只接收最小脱敏事实，失败时有本地 Markdown 回退。
- Session 坏行、旧字段、缺失账本和跨午夜窗口必须容错；统计口径变化先更新规格和回归测试，不能与“当前会话”形成平行逻辑。
- 日报缓存与归档路径由配置和当前平台能力决定，不硬编码用户 vault；写入保持幂等并避免覆盖非本工具文件。

## 架构与交互边界

- 扫描、时间解析、聚合、报告模型、AI 总结、归档和面板保持职责分离；聚合层不依赖 TUI 或 LLM。
- `/insights`、`/daily` 及工具调用共享同一事实模型；命令、工具和非 TUI 输出不得产生不同统计结果。
- TUI overlay 只是展示层；渲染失败时降级纯文本，不影响扫描、报告或归档结果。
- locale 通过公开 `pi-di18n` 协议消费，未知语言安全回退；不读取该扩展私有状态。
- 只消费版本化公开 sidecar/事件契约，不猜测 dgoal、dteam 或其他扩展的内部状态。
- 调试先建立固定 session/ledger 的确定性复现；连续两次同类失败且范围未缩小时停止原路径。

## 验证

```bash
npm run check
```

- 扫描、时间或统计变化需覆盖坏行、缺字段、时区、跨日与当前会话样例。
- 入口、日报或面板变化还需从当前仓库隔离加载扩展，分别验证纯文本、工具调用和真实 TUI；真实 LLM 日报测试只在获得成本授权后运行。
- 只读边界可定向扫描拦截/sandbox 相关实现；发现匹配时必须人工判断，不以关键词结果代替代码审查。

## 文档语言与发布记录

- 对外 README 以英文 `README.md` 为默认入口，配套完整中文 `README-zh.md`；顶部互链，安装、配置、命令、开发、测试与公开契约入口同步到两种语言，链接只指向仓库内真实文件。
- `doc/README.md` 顶部保留简短英文贡献导航，中文导航正文继续维护；公开贡献说明（两份 README 与 `doc/README.md`）同步更新。`AGENTS.md`、ADR、规格与历史材料按主要读者决定语言，内部资料可中文；工具名、命令、配置键、环境变量和 API 字段保持原样。
- 两份变更日志都在本 GitHub 仓库维护：`CHANGELOG.md` 是英文发布记录，`CHANGELOG-zh.md` 是中文日常记录；两份只写用户可感知事实，不写验证日志、内部过程或纯文档整理。
- 日常用中文把已完成的用户可感知变化写入 `CHANGELOG-zh.md`；准备发布（release）时按版本把同一版本的用户可感知条目同步进英文 `CHANGELOG.md`，两份都保留该版本记录，并核对版本、日期与 issue 链接。
- `README.md` 是英文默认版（npm 默认展示），`README-zh.md` 是同包附带的中文版；两份 README 与两份 changelog 都随 npm 包发布。发布前用 `npm pack --dry-run --ignore-scripts --json` 核对清单包含 `README.md`、`README-zh.md`、`CHANGELOG.md`、`CHANGELOG-zh.md`。

## 文档与 Git

- 数据源、统计口径、隐私、命令/工具、归档 schema 或用户行为变化时同步两份 README、需求规格和必要 ADR。
- `CHANGELOG.md` 只记录发布时整理的用户可感知变化；日常事实按上方「文档语言与发布记录」处理。
- 未经用户明确要求，不执行 commit、push、tag、npm publish、修改用户 session 或写入用户归档目录。
