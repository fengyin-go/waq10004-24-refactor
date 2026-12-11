# 生态监测台

生态监测站记录野外样方数据，沿样线核对比对植被覆盖与物种分布。

界面使用 Vue 3 + Vite + TypeScript。业务数据由
`frontend/src/data/` 下的本地数据层提供：首次打开用示例数据播种，之后的登记、筛选与状态流转
结果都持久化在浏览器 `localStorage` 里，刷新或重开浏览器都还在。dev server 已关掉自动打开页面，
启动后按终端打印的地址手工打开。

## 目录结构

```text
.
├── frontend/                 Vue 3 + Vite + TypeScript 前端（唯一运行单元）
│   ├── src/views/WorkbenchView.vue|tsx  全部模块共享工作台
│   ├── src/domain/           每个模块独立数据计算与状态逻辑
│   ├── src/api/local-service.ts   本地数据服务：列表、筛选、动作流转、导出
│   ├── src/data/             模块元数据 / 示例数据 / localStorage 持久化
│   └── vite.config.ts        dev server 配置（open: false，无 /api 代理）
├── .gitignore
└── docker-compose.yml
```

## 启动

```bash
cd frontend
npm ci
npm run dev
```

前端默认监听 `http://127.0.0.1:5173/`，dev server 不会自动打开浏览器，需要自己访问。

生产构建：

```bash
cd frontend
npm run build
```

## 业务模块

| 模块 | 目录 | 业务对象 | 主要字段 |
| --- | --- | --- | --- |
| 监测样地 | `plot` | 监测样地 | 样地编号、样地类型、所在区域 |
| 植被样方 | `quadrat` | 植被样方 | 样方编号、植被类型、盖度 |
| 土壤剖面 | `soil` | 土壤剖面 | 剖面编号、土层深度、土壤类型 |
| 水样记录 | `watersample` | 水样记录 | 采样点编号、pH值、溶解氧 |
| 空气质量 | `airquality` | 空气质量 | 监测站点、污染物、浓度值 |
| 动物观测 | `wildlife` | 动物观测 | 物种名称、个体数量、活动类型 |
| 物候记录 | `phenology` | 物候记录 | 物种名称、物候阶段、记录日期 |
| 冠层覆盖 | `canopy` | 冠层覆盖 | 观测点编号、覆盖类型、郁闭度 |
| 凋落物 | `litter` | 凋落物 | 收集器编号、干重、收集日期 |
| 根系采样 | `root` | 根系采样 | 采样深度、根生物量、采样日期 |
| 昆虫诱捕 | `insect` | 昆虫诱捕 | 诱捕器编号、诱捕方式、捕获数量 |
| 鸟类调查 | `bird` | 鸟类调查 | 调查样线、鸟种名称、遇见数量 |
| 两栖调查 | `amphibian` | 两栖调查 | 调查水体、物种名称、数量统计 |
| 栖息地评估 | `habitat` | 栖息地评估 | 评估区域、栖息地类型、质量等级 |
| 干扰记录 | `disturbance` | 干扰记录 | 干扰类型、影响面积、发生日期 |
| 恢复样地 | `restoration` | 恢复样地 | 恢复措施、实施年份、覆盖面积 |
| 碳储量 | `carbon` | 碳储量 | 碳库类型、碳密度、估算方法 |
| 年度汇总 | `summary` | 年度汇总 | 汇总年份、监测指标、汇总人员 |

## 约定

- 所有模块共享 `frontend/src/views/WorkbenchView.vue|tsx`，读写统一走
  `frontend/src/api/local-service.ts`。
- 字段、状态、动作与流转目标集中在 `frontend/src/data/modules.ts`；示例数据在
  `frontend/src/data/seed.ts`。
- 状态流转由 `local-service.ts` 统一落盘，模块级字段校验和动作规则在
  `frontend/src/domain/<模块>.ts`，共享页面不写业务判断。
- 想回到初始数据：清掉浏览器里 `eco-monitor:entries` 这一项，或调用 `resetModule(模块)`。

## 动物观测 × 栖息地评估：一套原登记号与回执规则

动物观测（`/wildlife`）与栖息地评估（`/habitat`）共用同一套核对口径，规则收拢在
`frontend/src/domain/shared-check.ts`，回执与交接任务持久化在
`frontend/src/data/receipt-store.ts`（localStorage 键 `eco-monitor:confirm-receipts`、
`eco-monitor:revision-tasks`）：

- **原登记号**就是两条台账原有的「登记编号」字段；两个模块点击「确认记录」时，
  原行状态流转、提示语与全部输出字段保持不变，同时往同一份回执台账追加一条
  `original-confirm` 回执（快照原字段、结论与实际采用编号）。
- 旧台账里已「已确认」但没有回执的同号记录，在核对或办理修订时会按原登记号自动补登，
  因此「在另一台账上确认的旧观测」可以按原编号关联到此前的评估结论。
- 同一原登记号的下一轮修订（已独立审核）有两条合规出路：
  1. `acceptRevisionInShift`：当班发**实际修订受理回执**（`revision-accept`，幂等）；
     受理后同号不再产生可领取的复核待办。
  2. `handoverRevisionToNextShift`：发**下班复核交接回执**（`handover`）并生成
     `待领取` 任务；下一班用原登记号 `claimHandoverByRegistrationNo` 领任务，
     再用 `returnHandoverContent` 回交内容，生成 `handover-return` 续办回执。
- 两个页面（含轻量入口与 Vue 工作台）都提供「按原登记号核对回执」面板、同号修订办理区
  和下班复核待办队列，原评估结论以最早一条原确认回执为准，后续修订不改写它。

### 入口与首屏下载

`frontend/src/main.ts` 按地址分流：

- `/wildlife`、`/habitat` 冷开时挂载**原生 DOM 轻量核对台**
  （`frontend/src/entry/shared-desk-entry.ts` → `frontend/src/desk/shared-desk.ts`
  与 `receipt-console.ts`），不装载 Vue / vue-router / 概览及其它模块工作台，
  但与 Vue 版共用同一套回执规则与本地数据层，表格 testid、字段、动作完全一致。
- 其余地址（含 `/` 概览与其它 15 个模块）继续走 Vue 3 + vue-router 的
  `App.vue` + `WorkbenchView.vue`；其中 wildlife / habitat 的工作台内嵌
  `frontend/src/components/SharedCheckPanel.vue`，能力与轻量入口相同。

生产构建（`npm run build && npm run preview`）在 1280×800 冷开 `/wildlife`、
首条「确认记录」可办时，浏览器 `performance` 记录的 JavaScript `transferSize`
合计约 **1.9 万字节**（重构前单包为 48869 字节，验收上限 41000 字节）。
规则级回归见 `frontend/tests/shared-receipt.test.ts`，`npm test` 全量通过。
