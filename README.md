# 流程待办栏

纯本地的流程执行与证据留存工具。没有 AI、没有云同步、不联网。

一句话：**建模板 → 选模板生成实例 → 勾一步记时间并静默截图 → 暂停/阻塞 → 验收归档。**

执行阶段每个实例一个**置顶的悬浮小窗**：只有一张待办清单（任务名 + 1.2.3. 步骤勾选），小、可拖动、可滚动，可同时开多个。点开始执行后主窗口会自动最小化；勾选时截图会先隐藏所有悬浮窗再抓屏，同时截图排队执行，避免互相遮挡。

当前版本 v0.5.2（自动化测试 47/47），更新记录见 [CHANGELOG.md](CHANGELOG.md)。

## 启动

**双击桌面「编程」文件夹里的「流程待办栏」快捷方式**即可，不需要开终端、不需要 `pnpm start`。

- 快捷方式丢了或换了目录，重新生成：

```powershell
powershell -ExecutionPolicy Bypass -File scripts\make-shortcut.ps1
```

- 重复双击不会开第二个实例，会聚焦已经打开的窗口（单实例锁）

开发时仍然可以用命令：

```bash
pnpm install     # 或 npm install
pnpm start       # 也可以用 npm run dev
```

`start` 默认带 `--no-sandbox`（这台机器上 Chromium 沙箱起不来）。想用系统沙箱启动：

```bash
pnpm run start:sandbox
```

`pnpm install` 会自动检查并下载 Electron 二进制（走 npmmirror 镜像）；如果被跳过，手动补一次：

```bash
pnpm run setup:electron
```

## 数据存放

默认就在**项目目录**下，方便备份、查看和整体拷走：

```
<项目目录>\data\
  templates\<模板ID>\template.json
  instances\<实例ID>\
    instance.json      # 字段快照、步骤状态、暂停/阻塞/验收记录
    events.log         # 追加写的事件日志
    shots\             # 截图，按 步骤ID_时间.png 命名
    report.md          # 导出的部署报告
  todos\todos.json      # 待办：plan_date + note，旧数据自动兼容
  worklogs\<记录ID>\  # 工作记录（先干活后成模板）
    worklog.json
    worklog.md         # 导出后生成
  proposals\          # DSH 提取出的模板提案，确认后导入模板库
  ui-state.json       # 悬浮窗位置记忆
  profile\             # Electron 自己的配置缓存
```

设置环境变量 `FLOWTODO_HOME` 可以换目录（测试用）。

> 早期 Python 版本的旧数据在 `%LOCALAPPDATA%\FlowTodo`，需要的话把里面的 `templates`、`instances` 两个文件夹拷进 `data\` 即可。

## 页面

| 页面 | 作用 |
| --- | --- |
| 待办 | 未完成全部展示（含长期任务）；已完成只显示所选周（默认本周，可翻周），显示创建/完成时间；计划日期可改期，标题下可写说明；另有待办悬浮窗 |
| 模板库 | 列表、新建、复制、编辑、启用/停用、收藏 |
| 模板编辑 | 基本信息、变量、步骤、验收清单、回滚信息；保存即生成新版本 |
| 开始使用 | 搜索选模板 → 填字段 → 实时预览 → 生成独立实例 |
| 悬浮小窗 | 执行主界面：置顶、可拖动、步骤清单滚动；勾选、暂停、阻塞、完成部署；每个实例一个窗口，可多开并记住位置 |
| 实例执行 | 完整视图：步骤、截图（带时间，可点开大图）、字段快照、导出报告（悬浮窗的「⤢」按钮可打开） |
| 工作记录 | 先干活后成模板：新建记录、悬浮窗边做边记、导出 Markdown、提取模板 |
| 周报 | 一键周报：采集所选周已完成待办 → 本地模型规整任务名 → 人工编辑确认 → 生成 Excel → 复制内容并唤起 Foxmail |
| 完成验收 | 未勾步骤必须勾选或跳过、截图检查、验收清单、验收人、回滚状态、四行小记 |
| 实例列表 | 按状态分组、只读查看、作废、导出报告 |
| 数据与清理 | 保留最近 N 次、压缩旧截图、删除旧实例 |

## 规则要点

- 模板每次保存生成新版本，已生成的实例锁定当时的版本快照
- 必填字段没填不能开始；开始后字段值快照不可变
- 勾选失败（截图失败）不阻断，会记录失败原因，可手动补图或写备注
- 截图前会隐藏所有悬浮窗约 0.2 秒；多窗口时截图排队执行，避免互相遮挡
- 「完成部署」必须进验收页；未勾步骤不能直接完成
- 验收通过后实例归档只读

## 测试

```bash
npm run test:ui
```

脚本会启动 Electron，自动走完：建实例 → 勾选截图 → 暂停/恢复 → 跳过 → 验收 → 归档 → 列表，并输出逐项结果。当前 47 项，全部通过。

## 目录

```
electron/       主进程：存储、截图、报告、IPC
renderer/       界面：HTML / CSS / 原生 JS
config/         配置：DSH 路径、提示词与目录约定（settings.json）
prompts/        内置提示词：从工作记录提取/优化模板
schemas/        数据结构：worklog / template JSON Schema
scripts/        UI 测试脚本
data/           运行时数据：模板、实例、截图、工作记录（git 忽略）
app/            早期 Python 版本（保留作参考，不再维护）
```

## 周报（一键生成与发送）

侧栏「周报」页把「本周干了啥」到「把周报发出去」整条链路页面化，不再需要开终端。

流程（默认值优先，全部可人工修改）：

1. **选周期**：默认本周（周一~周五），可往前/往后翻周
2. **采集待办**：自动读取所选周「已完成」的待办作为本周工作内容
3. **本地模型规整**：点「AI 规整」按钮时才调用本地 Ollama（默认 `qwen3:4b-instruct-2507-q4_K_M`）把口语化标题改写成简洁书面的任务名，结果作为**默认值**填入，可逐条手改（不会自动跑）
4. **补基本信息**：项目名称 / 工作类型 / 工作需求 / 完成情况 / 计划完成时间，用配置里的默认值预填，可覆盖
5. **生成周报**：以模板生成 Excel（`<周期>/<周期>-<姓名>-周报.xlsx`）
6. **一键发送**：把表格内容复制到剪贴板（HTML 表格），唤起 Foxmail 写信窗口，点进正文 `Ctrl+V` 即可发送

### 后端与数据

- **Python 后端**已迁入本项目 `report-backend\`（负责生成 Excel、写剪贴板、唤起 Foxmail）。生成 Excel 依赖 `openpyxl`，剪贴板与 Foxmail 依赖 `pywin32`，均用本机 Python 运行。
- **数据与结果仍在原周报目录**（`reportDir`，示例见 `config/settings.example.json`），历史周报、模板 `样例\周报.xlsx`、各周期文件夹都不动。脚本位置变了，产出位置不变。
- Ollama 未启动时脚本会自动后台拉起 `ollama serve`；不可用则沿用原始标题，不阻断生成。

### 配置（`config/settings.json`）

首次使用复制 `config/settings.example.json` 为 `config/settings.json`，再按本机环境修改；`settings.json` 不提交到 git。

| 键 | 说明 |
| --- | --- |
| `reportDir` | 周报数据/结果目录（模板、各周期文件夹、生成的 xlsx 都在这里） |
| `reportBackendDir` | Python 后端目录，默认 `report-backend` |
| `pythonPath` | 运行后端用的 Python，例如 `python` 或本机绝对路径 |
| `ollamaModel` | 规整标题用的本地模型 |
| `reportDefaults` | 周报基本信息默认值（project / worktype / demand / done） |

## 已知限制

- 截图取主屏，多显示器与区域截图不在第一版范围内
- 需要本地图形会话；锁屏或远程桌面下截图可能失败，会记录为「截图失败」
- 没有安装包，双击桌面快捷方式运行；开发时用 `pnpm start`
