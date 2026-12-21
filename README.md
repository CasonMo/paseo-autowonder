# AutoWonder 工作台

Paseo 插件，用一套 MCP 配置管理 AutoWonder。

## 功能

- 工作台导航：桌面分组侧栏、窄屏菜单、可搜索工作区切换、单层顶栏与连接状态；保留总览、工单、通知中心、定时任务、执行监控、数字员工、执行器、小队、仓库、记忆、能力、能力分类、SDLC 流程、状态模版和全部工具共 15 个模块，以及设置、`/aw` 命令和 Command Center 入口。
- 工单：默认入口，支持看板/列表切换（窄屏默认列表）、搜索防抖、常用个人范围、筛选计数、活动条件移除、一键清空、风险雷达、类型/状态筛选、显示已取消、每状态独立加载与失败重试、跨状态去重和每状态 100 条上限。
- 工单详情：按「概览与动作 / 讨论 / 交付 / 文档」分区，保留状态流转、快速指派、Markdown 评论与 @ 提及、编辑、暂停/恢复、交付恢复与重启记录、交付控制、文档预览/下载/删除，以及「在 AutoWonder 打开」。切换分区不会清掉未发送的讨论草稿。
- 通知中心：按未读/全部筛选；入口和浮层不再静默清空未读；跨空间打开工单时新请求会让旧请求失效，失败可重试；浮层点击通知条目直接打开对应工单。
- 总览：统计卡片可下钻到对应模块并按工单阶段预筛选，最近更新的工单可直接打开详情。
- 执行监控：每次刷新/自动刷新重新固定查询时间窗口，同一轮游标翻页共用窗口；指标可点选筛选；活跃与长尾统计覆盖 DISPATCHED/ACKED/PACKAGING，ERROR 计入失败、CANCELLED 计入取消；仅 DISPATCHED/ACKED/RUNNING 派发提供暂停入口，低频操作收进行内「更多」；活动、轨迹、诊断支持搜索/级别过滤、分页读取与错误重试，诊断在途加载在返回或切换后失效。
- 定时任务：运行级暂停/恢复/取消使用选中运行自身的版本，详情刷新中或失败时禁用提交，成功后保持忙碌直到最新运行数据返回；取消确认绑定当前运行与版本，失败的刷新可重试。
- 数字员工、小队、执行器、SDLC、状态模版、仓库/Repo Map、能力/能力分类、记忆与文档：统一列表筛选、空/错状态、分页声明与超长信息折叠；支持员工版本筛选、小队成员/执行器筛选、平台技能搜索、SDLC 步骤折叠、状态模版快速查找等专属交互。
- 全部工具：动态读取 MCP `tools/list`（支持游标分页），按 JSON Schema 生成表单与原始 JSON 编辑；表单和 JSON 使用同一套必填/类型校验，整数拒绝小数，来回切换保留预填、未知字段和可空值；防重复提交，危险动作确认在修改参数或提交后自动撤销；错误保留输入。
- 统一请求与缓存：查询作用域按 Paseo host id 与当前 MCP 连接隔离，仅实际连接或主机变化才重置工作区、路由、表单与详情；语言、雷达、轮询、CLI 授权等偏好保存保留当前工作区、讨论草稿和首次文档预览。URL 不进入 queryKey 或日志，内存仅保留每 host 当前连接；子页操作只刷新当前工作区范围。
- 设置：分为连接、网页地址、工单变化通知、文档与 CLI、界面等分区，提供可重试的连接测试与状态反馈，以及显式 CLI 授权、界面语言切换。
- 安全：executor token、CLI token、数字员工环境变量等敏感结果默认打码；资源详情的原始 JSON 同样经过打码处理。
- 界面语言：简体中文和英文，默认跟随 Paseo，也可在插件设置中切换。

## 配置

在 Paseo 中打开插件设置，填写 AutoWonder 的 MCP URL。该地址通常包含个人访问 token，保存在本机 daemon 的插件设置中，请不要分享。工单详情里的“在 AutoWonder 打开”默认从 MCP URL 推导网页地址；内网或独立部署可另外填写网页根地址，例如 `http://autowonder.example.com:7001`。该链接只使用网页地址和 `/workitems/<id>`，不会携带 MCP token。

## 开发

```bash
npm run typecheck
npm test
paseo plugin reload autowonder-workbench
paseo plugin logs autowonder-workbench
```

## 结构

- `index.client.tsx`：注册工作台入口、侧栏项、设置页、Command Center 项和 `/aw` 命令。
- `client/BoardScreen.tsx`、`client/shell/`：导航壳、工作区切换、页面/详情管理与响应式布局。
- `client/query.ts`、`client/scope.tsx`：连接/工作区缓存作用域与限域刷新。
- `client/workitems/`、`client/resource/`、`client/tooling/`：工单模型与视图、通用资源列表/详情、工具 Schema 与校验。
- `client/components.tsx`、`client/WideModal.tsx`：共用控件与窄屏全屏详情容器。
- `server/mcp.ts`：MCP Streamable HTTP 客户端，支持 JSON/SSE、并发初始化去重、工具分页、超时、错误脱敏与写请求不隐式重放。
- `server/changes.ts`、`server/notification-store.ts`：只读轮询、连接切换竞态保护与本地通知持久化。
- `shared/contracts.ts`：设置与 RPC 契约。
- `assets/icon.png`：插件图标。
