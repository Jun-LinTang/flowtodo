# 交接说明（下一对话先看这份）

## 当前状态

- 版本：**v0.3.1**
- 启动：双击桌面「流程待办栏」快捷方式（`electron.exe . --no-sandbox`，工作目录 `<项目目录>`）
- 开发启动：`pnpm start`（同样带 `--no-sandbox`）
- 数据目录：`<项目目录>\data\`
- 自动化测试：`pnpm run test:ui`，当前 **30/30 通过**

## 已完成的功能

| 模块 | 说明 |
| --- | --- |
| 模板库 / 编辑 | 版本化、变量 `{key}`、步骤、验收、回滚；保存即新版本 |
| 开始使用 | 选模板 → 字段表单 → 实时预览 → 生成实例 |
| 实例执行 | 悬浮小窗勾选、记时间、静默截图、日志、暂停/阻塞/收集箱 |
| 完成验收 | 未勾步骤必须处理、截图检查、验收清单、回滚状态、小记 |
| 实例列表 | 分组、只读、作废、导出报告 |
| 数据与清理 | 保留 N 次、压缩截图、删除、打开目录兜底 + 复制路径 |
| 模板草稿 | 自动暂存、切走恢复、丢弃 |
| 工作记录 | 先干活后成模板：记录悬浮窗、导出、提取提案、导入模板库（半自动） |
| 待办 | 极简清单 + 待办悬浮窗；未完成在上，已完成在下，最新勾选排最下面 |
| 双击启动 | 桌面快捷方式 + 单实例锁 |

## 下一次要做的（v0.4.0，见 CHANGELOG）

1. **多开悬浮窗**（优先级最高）
   - `electron/main.js` 现在是单个全局 `overlayWindow`，改成 `Map<instanceId, BrowserWindow>`
   - `overlay:*` IPC 全部带实例 ID；主窗口按钮按实例开关；记住窗口位置
2. **截图串行化**（多开的前提）
   - 全局异步锁 + 队列，截图排队执行
   - 截图前隐藏**所有**悬浮窗（实例/记录/待办），截完恢复各自位置与置顶
   - 当前 `withOverlayHidden()` 已隐藏三类窗口，但没有队列
3. 候选：待办已完成区折叠、DSH 自动建会话、打包 exe、多显示器截图

## 关键文件

```
electron/main.js       主进程：窗口、IPC、存储编排、截图
electron/store.js      模板/实例/工作记录/待办/清理
electron/models.js     领域模型（主进程与渲染进程共用）
renderer/pages/*.js    页面：templates / editor / start / instance / verify / instances / worklogs / worklog / todos / cleanup
renderer/overlay.*     实例执行悬浮窗
renderer/record.*      工作记录悬浮窗
renderer/todo.*        待办悬浮窗
config/settings.json   DSH 路径、提示词、目录配置
prompts/extract-template.md  提取/优化模板的提示词
schemas/*.json         worklog / template 数据结构
scripts/run-uitest.js  UI 自动化测试入口
```

## 已知限制

- 同时只能开 1 个实例悬浮窗（v0.4.0 解决）
- 打开目录在极端受限环境可能失败，已做 explorer 回退 + 复制路径
- 提取模板是半自动：复制提示词 + 拉起 DSH，需要手动新建会话；DSH 命令行参数还没确认
- 截图取主屏，多显示器/区域截图未做

## 下一对话开场建议

> 接着 `<项目目录>` 做，先看 `docs/HANDOFF.md` 和 `CHANGELOG.md`。
> 当前 v0.3.1，测试 30/30。下一步做 v0.4.0 第 1 项：悬浮窗多开（每个实例一个窗口），
> 先给方案再改代码；改完跑 `pnpm run test:ui`。
