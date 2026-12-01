# 流程待办栏

纯本地的流程执行与证据留存工具。没有 AI、没有云同步、不联网。

一句话：**建模板 → 选模板生成实例 → 勾一步记时间并静默截图 → 暂停/阻塞 → 验收归档。**

执行阶段是一个**置顶的悬浮小窗**：只有一张待办清单（任务名 + 1.2.3. 步骤勾选），小、可拖动、可滚动。点开始执行后主窗口会自动最小化，悬浮窗留在屏幕角落，勾选时截图会自动把悬浮窗藏起来，截到的就是你正在操作的东西。

当前版本 v0.3.1，更新记录见 [CHANGELOG.md](CHANGELOG.md)，交接说明见 [docs/HANDOFF.md](docs/HANDOFF.md)。

## 启动

**双击桌面上的「流程待办栏」快捷方式**即可，不需要开终端、不需要 `pnpm start`。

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
  todos\todos.json      # 极简待办清单
  worklogs\<记录ID>\  # 工作记录（先干活后成模板）
    worklog.json
    worklog.md         # 导出后生成
  proposals\          # DSH 提取出的模板提案，确认后导入模板库
  profile\             # Electron 自己的配置缓存
```

设置环境变量 `FLOWTODO_HOME` 可以换目录（测试用）。

> 早期 Python 版本的旧数据在 `%LOCALAPPDATA%\FlowTodo`，需要的话把里面的 `templates`、`instances` 两个文件夹拷进 `data\` 即可。

## 页面

| 页面 | 作用 |
| --- | --- |
| 待办 | 极简清单：只记开始/完成；未完成在上、已完成在下，最新勾选的排最下面 |
| 模板库 | 列表、新建、复制、编辑、启用/停用、收藏 |
| 模板编辑 | 基本信息、变量、步骤、验收清单、回滚信息；保存即生成新版本 |
| 开始使用 | 搜索选模板 → 填字段 → 实时预览 → 生成独立实例 |
| 悬浮小窗 | 执行主界面：置顶、可拖动、步骤清单滚动；勾选、暂停、阻塞、完成部署 |
| 实例执行 | 完整视图：步骤、证据、字段快照、导出报告（悬浮窗的「⤢」按钮可打开） |
| 工作记录 | 先干活后成模板：新建记录、悬浮窗边做边记、导出 Markdown、提取模板 |
| 完成验收 | 未勾步骤必须勾选或跳过、截图检查、验收清单、验收人、回滚状态、四行小记 |
| 实例列表 | 按状态分组、只读查看、作废、导出报告 |
| 数据与清理 | 保留最近 N 次、压缩旧截图、删除旧实例 |

## 规则要点

- 模板每次保存生成新版本，已生成的实例锁定当时的版本快照
- 必填字段没填不能开始；开始后字段值快照不可变
- 勾选失败（截图失败）不阻断，会记录失败原因，可手动补图或写备注
- 截图前悬浮窗会自动隐藏约 0.2 秒，避免把待办栏截进证据里
- 「完成部署」必须进验收页；未勾步骤不能直接完成
- 验收通过后实例归档只读

## 测试

```bash
npm run test:ui
```

脚本会启动 Electron，自动走完：建实例 → 勾选截图 → 暂停/恢复 → 跳过 → 验收 → 归档 → 列表，并输出逐项结果。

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

## 已知限制

- 同时只能打开 1 个悬浮窗，多开与截图串行化排在 v0.3.0（见 [CHANGELOG.md](CHANGELOG.md)）
- 截图取主屏，多显示器与区域截图不在第一版范围内
- 需要本地图形会话；锁屏或远程桌面下截图可能失败，会记录为「截图失败」
- 没有安装包，直接 `pnpm start` 运行
