/* Electron 主进程：窗口 + IPC + 本地存储编排。 */
'use strict';

const { app, BrowserWindow, ipcMain, dialog, shell, screen, clipboard } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');

const { Store } = require('./store');
const models = require('./models');
const capture = require('./capture');
const { reportMarkdown } = require('./report');
const weekly = require('./weekly');

const store = new Store();

// Chromium 的 profile 也放进数据目录，避免 %APPDATA% 权限问题，并让所有状态集中在一处
app.setPath(
  'userData',
  process.env.FLOWTODO_USER_DATA || path.join(store.root, 'profile')
);

let mainWindow = null;
const overlayWindows = new Map();
let recordWindow = null;
let todoWindow = null;
let overlayWindowProtectionDisabled = false;

// 只允许一个实例；重复双击时聚焦已有窗口，避免两个进程同时写 data
const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  });
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** 打开目录：shell.openPath 失败时退回 explorer.exe，仍失败则把路径交给渲染层复制 */
async function openPathSmart(target) {
  let shellError = '';
  try {
    const err = await shell.openPath(target);
    if (!err) return { ok: true, via: 'shell' };
    shellError = err;
  } catch (err) {
    shellError = String((err && err.message) || err);
  }

  try {
    const child = spawn('explorer.exe', [target], { detached: true, stdio: 'ignore' });
    child.unref();
    return { ok: true, via: 'explorer' };
  } catch (err) {
    return { ok: false, error: shellError || String((err && err.message) || err) };
  }
}

function broadcastInstance(id) {
  BrowserWindow.getAllWindows().forEach((win) => {
    if (!win.isDestroyed()) win.webContents.send('instance:changed', id);
  });
}

/** 待办统一补全 plan_date / note，旧数据缺字段时回退创建日期与空说明 */
function normalizeTodos(items) {
  const list = Array.isArray(items) ? items : [];
  const today = models.nowIso().slice(0, 10);
  return list.map((item) => {
    const todo = Object.assign({}, item);
    todo.plan_date = String(
      todo.plan_date || String(todo.created_at || '').slice(0, 10) || today
    );
    todo.note = typeof todo.note === 'string' ? todo.note : '';
    return todo;
  });
}

function sendOverlayChanged(id, open) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('overlay:changed', { id, open });
  }
}

function broadcastCaptureState(waiting) {
  overlayWindows.forEach((win) => {
    if (win && !win.isDestroyed()) win.webContents.send('overlay:capture-state', waiting);
  });
}

let captureBusyCount = 0;
function setCaptureBusy(delta) {
  captureBusyCount = Math.max(0, captureBusyCount + delta);
  broadcastCaptureState(captureBusyCount > 0);
}

/** 截图统一排队执行，避免多个悬浮窗同时抓屏互相遮挡 */
let captureQueue = Promise.resolve();
function queueCapture(fn) {
  const run = captureQueue.then(fn, fn);
  captureQueue = run.catch(() => {});
  return run;
}

function clampToWorkArea(bounds) {
  const area = screen.getPrimaryDisplay().workArea;
  const width = Math.min(Math.max(220, bounds.width), area.width);
  const height = Math.min(Math.max(220, bounds.height), area.height);
  return {
    width,
    height,
    x: Math.min(Math.max(bounds.x, area.x), area.x + area.width - width),
    y: Math.min(Math.max(bounds.y, area.y), area.y + area.height - height),
  };
}

/** 截图前把所有悬浮窗和记录窗都藏起来，避免把待办栏本身截进去 */
async function withOverlayHidden(fn) {
  const windows = [...overlayWindows.values(), recordWindow, todoWindow].filter(
    (win) => win && !win.isDestroyed() && win.isVisible()
  );
  if (windows.length) {
    windows.forEach((win) => win.hide());
    await delay(180);
  }
  try {
    return await fn();
  } finally {
    windows.forEach((win) => {
      if (!win.isDestroyed()) win.showInactive();
    });
  }
}

function projectRoot() {
  return path.join(__dirname, '..');
}

function readConfig() {
  const file = path.join(projectRoot(), 'config', 'settings.json');
  let cfg = {};
  try {
    cfg = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    cfg = {};
  }
  return Object.assign(
    { dshPath: '', promptFile: 'prompts/extract-template.md', proposalDir: 'data/proposals' },
    cfg
  );
}

function findDshPath(config) {
  if (config.dshPath && fs.existsSync(config.dshPath)) return config.dshPath;
  const local = process.env.LOCALAPPDATA || '';
  const candidates = [
    path.join(local, 'Programs', 'deepseek-harness', 'DeepSeek Harness.exe'),
    path.join(local, 'Programs', 'deepseek-harness', 'deepseek-harness.exe'),
  ];
  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) return candidate;
  }
  return '';
}

function buildExtractPrompt(worklog, config) {
  const promptPath = path.resolve(projectRoot(), config.promptFile);
  let prompt = '';
  try {
    prompt = fs.readFileSync(promptPath, 'utf8');
  } catch {
    prompt = '请阅读工作记录，按模板 schema 提取流程模板。';
  }
  const worklogFile = store.worklogPath(worklog.id);
  const proposalFile = path.join(store.proposalsDir, `${worklog.id}.json`);
  return (
    prompt +
    '\n\n---\n\n## 本次输入\n\n' +
    `- 工作记录：${worklogFile}\n` +
    `- 输出文件：${proposalFile}\n\n` +
    '请读取工作记录，按上面的规则产出模板 JSON，并写入「输出文件」路径。'
  );
}

function createRecordWindow(worklogId) {
  if (recordWindow && !recordWindow.isDestroyed()) {
    recordWindow.showInactive();
    recordWindow.webContents.send('record:set-worklog', worklogId);
    return recordWindow;
  }

  const area = screen.getPrimaryDisplay().workArea;
  const width = 380;
  const height = 540;
  recordWindow = new BrowserWindow({
    width,
    height,
    x: area.x + area.width - width - 24,
    y: area.y + 120,
    frame: false,
    alwaysOnTop: true,
    resizable: true,
    minimizable: false,
    maximizable: false,
    skipTaskbar: true,
    show: false,
    backgroundColor: '#ffffff',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  recordWindow.setAlwaysOnTop(true, 'floating');
  recordWindow.loadFile(path.join(projectRoot(), 'renderer', 'record.html'), {
    query: { id: worklogId },
  });
  recordWindow.once('ready-to-show', () => recordWindow.showInactive());
  recordWindow.webContents.on('console-message', (event) => {
    try {
      fs.appendFileSync(
        path.join(store.root, 'renderer.log'),
        `${new Date().toISOString()} [record:${event.level}] ${event.message} (${event.sourceId}:${event.lineNumber})\n`
      );
    } catch {
      /* ignore */
    }
  });
  recordWindow.on('closed', () => {
    recordWindow = null;
  });
  return recordWindow;
}

function broadcastWorklog(id) {
  BrowserWindow.getAllWindows().forEach((win) => {
    if (!win.isDestroyed()) win.webContents.send('worklog:changed', id);
  });
}

function broadcastTodos() {
  BrowserWindow.getAllWindows().forEach((win) => {
    if (!win.isDestroyed()) win.webContents.send('todos:changed');
  });
}

function createTodoWindow() {
  if (todoWindow && !todoWindow.isDestroyed()) {
    todoWindow.showInactive();
    return todoWindow;
  }
  const area = screen.getPrimaryDisplay().workArea;
  const width = 320;
  const height = 460;
  todoWindow = new BrowserWindow({
    width,
    height,
    x: area.x + area.width - width - 24,
    y: area.y + 40,
    frame: false,
    alwaysOnTop: true,
    resizable: true,
    minimizable: false,
    maximizable: false,
    skipTaskbar: true,
    show: false,
    backgroundColor: '#ffffff',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  todoWindow.setAlwaysOnTop(true, 'floating');
  todoWindow.loadFile(path.join(projectRoot(), 'renderer', 'todo.html'));
  todoWindow.once('ready-to-show', () => todoWindow.showInactive());
  todoWindow.on('closed', () => {
    todoWindow = null;
  });
  return todoWindow;
}

function createOverlay(instanceId) {
  const existing = overlayWindows.get(instanceId);
  if (existing && !existing.isDestroyed()) {
    if (existing.isMinimized()) existing.restore();
    existing.show();
    existing.focus();
    sendOverlayChanged(instanceId, true);
    return existing;
  }

  const area = screen.getPrimaryDisplay().workArea;
  const saved = store.overlayBounds(instanceId);
  const offset = (overlayWindows.size % 6) * 28;
  const bounds = clampToWorkArea({
    width: (saved && saved.width) || 344,
    height: (saved && saved.height) || 440,
    x: saved ? saved.x : area.x + area.width - 344 - 24 - offset,
    y: saved ? saved.y : area.y + 24 + offset,
  });

  const win = new BrowserWindow({
    ...bounds,
    frame: false,
    alwaysOnTop: true,
    resizable: true,
    movable: true,
    minimizable: false,
    maximizable: false,
    skipTaskbar: true,
    show: false,
    backgroundColor: '#ffffff',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  overlayWindows.set(instanceId, win);

  win.setAlwaysOnTop(true, 'floating');
  // Windows 10 2004+ 下让悬浮窗尽量不被屏幕捕获
  if (!overlayWindowProtectionDisabled) {
    try {
      win.setContentProtection(true);
    } catch {
      /* ignore */
    }
  }
  win.loadFile(path.join(__dirname, '..', 'renderer', 'overlay.html'), {
    query: { id: instanceId },
  });
  win.once('ready-to-show', () => {
    win.showInactive();
    store.saveOverlayBounds(instanceId, win.getBounds());
    sendOverlayChanged(instanceId, true);
  });

  let saveTimer = null;
  const rememberBounds = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      if (!win.isDestroyed()) store.saveOverlayBounds(instanceId, win.getBounds());
    }, 400);
  };
  win.on('move', rememberBounds);
  win.on('resize', rememberBounds);
  win.on('close', () => {
    clearTimeout(saveTimer);
    if (!win.isDestroyed()) store.saveOverlayBounds(instanceId, win.getBounds());
  });
  win.on('closed', () => {
    overlayWindows.delete(instanceId);
    sendOverlayChanged(instanceId, false);
  });
  return win;
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 1080,
    minHeight: 700,
    backgroundColor: '#f6f7f9',
    title: '流程待办栏',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });

  mainWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));

  if (process.env.FLOWTODO_UITEST) {
    mainWindow.webContents.once('did-finish-load', async () => {
      const outFile =
        process.env.FLOWTODO_UITEST_OUT || path.join(__dirname, '..', 'uitest-result.json');
      try {
        const script = fs.readFileSync(process.env.FLOWTODO_UITEST, 'utf8');
        const result = await mainWindow.webContents.executeJavaScript(script, true);
        fs.writeFileSync(outFile, JSON.stringify(result, null, 2), 'utf8');
        app.exit(result && result.ok ? 0 : 1);
      } catch (err) {
        fs.writeFileSync(
          outFile,
          JSON.stringify({ ok: false, error: String((err && err.stack) || err) }, null, 2),
          'utf8'
        );
        app.exit(1);
      }
    });
  }

  mainWindow.webContents.on('console-message', (event) => {
    try {
      fs.appendFileSync(
        path.join(store.root, 'renderer.log'),
        `${new Date().toISOString()} [${event.level}] ${event.message} (${event.sourceId}:${event.lineNumber})\n`
      );
    } catch {
      /* ignore */
    }
  });
  mainWindow.once('ready-to-show', () => mainWindow.show());
  return mainWindow;
}

/* ---------------- IPC ---------------- */

function registerIpc() {
  ipcMain.handle('app:info', () => ({
    root: store.root,
    version: app.getVersion(),
    platform: process.platform,
  }));

  ipcMain.handle('templates:list', () => store.templates());
  ipcMain.handle('templates:get', (_e, id) => store.template(id));
  ipcMain.handle('templates:save', (_e, tpl) => {
    store.saveTemplate(tpl);
    return true;
  });

  ipcMain.handle('instances:list', () => store.instances());
  ipcMain.handle('instances:get', (_e, id) => store.instance(id));

  // 截图路径统一由主进程计算，渲染层不再自己拼目录
  ipcMain.handle('instances:paths', (_e, id) => {
    const inst = store.instance(id);
    if (!inst) throw new Error('实例不存在');
    const dir = store.instanceDir(id);
    const shots = {};
    for (const step of inst.steps || []) {
      for (const sh of step.shots || []) {
        shots[sh.file] = path.join(dir, String(sh.file).replace(/\//g, path.sep));
      }
    }
    return { dir, shots };
  });
  ipcMain.handle('instances:save', (_e, inst) => {
    models.touch(inst);
    store.saveInstance(inst);
    broadcastInstance(inst.id);
    return true;
  });

  ipcMain.handle('instances:create', (_e, payload) => {
    const tpl = store.template(payload.templateId);
    if (!tpl) throw new Error('模板不存在或已删除');
    const version = payload.versionNumber
      ? tpl.versions.find((v) => Number(v.version) === Number(payload.versionNumber))
      : tpl.versions[tpl.versions.length - 1];
    if (!version) throw new Error('模板版本不存在');

    const inst = models.buildInstance(tpl, version, payload.values || {}, {
      instanceId: store.newId('inst'),
      name: payload.name,
      environment: payload.environment,
      operator: payload.operator,
      acceptor: payload.acceptor,
      rollbackOwner: payload.rollbackOwner,
      screenshotEnabled: payload.screenshotEnabled,
    });
    store.saveInstance(inst);
    store.log(inst.id, '实例', '创建', `模板 ${version.name} v${version.version}，共 ${inst.steps.length} 步`);

    tpl.use_count = Number(tpl.use_count || 0) + 1;
    tpl.last_used_at = models.nowIso();
    store.saveTemplate(tpl);
    return inst;
  });

  ipcMain.handle('instances:check', async (_e, { id, index }) => {
    const inst = store.instance(id);
    if (!inst) throw new Error('实例不存在');
    const step = inst.steps[index];
    if (!step) throw new Error('步骤不存在');

    let shotFile = '';
    if (inst.screenshot_enabled) {
      const target = store.newShotPath(id, step.id);
      try {
        setCaptureBusy(1);
        await queueCapture(() => withOverlayHidden(() => capture.capturePrimary(target)));
        shotFile = `shots/${path.basename(target)}`;
        step.shots = step.shots || [];
        step.shots.push({ file: shotFile, at: models.nowIso(), manual: false });
        step.shot_error = '';
      } catch (err) {
        step.shot_error = String((err && err.message) || err);
        try {
          fs.unlinkSync(target);
        } catch {
          /* ignore */
        }
      } finally {
        setCaptureBusy(-1);
      }
    }

    step.checked = true;
    step.skipped = false;
    step.skip_reason = '';
    step.checked_at = models.nowIso();
    models.touch(inst);
    store.saveInstance(inst);
    broadcastInstance(id);
    store.log(
      id,
      `${index + 1}.${step.title}`,
      '勾选',
      shotFile ? `截图 ${shotFile}` : step.shot_error ? `截图失败：${step.shot_error}` : '未截图'
    );
    return inst;
  });

  ipcMain.handle('instances:manualShot', async (_e, { id, index }) => {
    const inst = store.instance(id);
    if (!inst) throw new Error('实例不存在');
    const step = inst.steps[index];
    if (!step) throw new Error('步骤不存在');

    const result = await dialog.showOpenDialog(mainWindow, {
      title: '选择要补的截图',
      properties: ['openFile'],
      filters: [{ name: '图片', extensions: ['png', 'jpg', 'jpeg', 'bmp', 'webp'] }],
    });
    if (result.canceled || !result.filePaths.length) return { canceled: true, inst };

    const source = result.filePaths[0];
    const ext = path.extname(source).toLowerCase() || '.png';
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    const name = `${step.id}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}_manual${ext}`;
    fs.copyFileSync(source, path.join(store.shotDir(id), name));

    step.shots = step.shots || [];
    step.shots.push({ file: `shots/${name}`, at: models.nowIso(), manual: true });
    step.shot_error = '';
    models.touch(inst);
    store.saveInstance(inst);
    store.log(id, `${index + 1}.${step.title}`, '手动补图', name);
    broadcastInstance(id);
    return { canceled: false, inst };
  });

  ipcMain.handle('instances:log', (_e, { id, step, action, result }) => {
    store.log(id, step, action, result);
    return true;
  });

  ipcMain.handle('instances:removeShot', (_e, { id, index, file }) => {
    const inst = store.instance(id);
    if (!inst) throw new Error('实例不存在');
    const step = inst.steps[index];
    step.shots = (step.shots || []).filter((s) => s.file !== file);
    const abs = path.join(store.instanceDir(id), file);
    try {
      fs.unlinkSync(abs);
    } catch {
      /* ignore */
    }
    models.touch(inst);
    store.saveInstance(inst);
    broadcastInstance(id);
    return inst;
  });

  /* ---- 悬浮小窗（按实例多开） ---- */
  ipcMain.handle('overlay:open', (_e, payload) => {
    const id = typeof payload === 'string' ? payload : payload && payload.id;
    if (!id) throw new Error('缺少实例 ID');
    createOverlay(id);
    if (payload && payload.minimizeMain && mainWindow) mainWindow.minimize();
    return true;
  });

  ipcMain.handle('overlay:close', (_e, id) => {
    const win = id ? overlayWindows.get(id) : null;
    if (win && !win.isDestroyed()) win.close();
    return true;
  });

  ipcMain.handle('overlay:status', (_e, id) => {
    const win = id ? overlayWindows.get(id) : null;
    return Boolean(win && !win.isDestroyed() && win.isVisible());
  });

  ipcMain.handle('overlay:states', () => Array.from(overlayWindows.keys()));

  ipcMain.handle('overlay:fit', (_e, payload) => {
    const id = payload && payload.id;
    const win = id ? overlayWindows.get(id) : null;
    if (!win || win.isDestroyed()) return false;
    const bounds = win.getBounds();
    const target = Math.max(220, Math.min(640, Math.round(Number(payload.height) || 420)));
    win.setBounds({ x: bounds.x, y: bounds.y, width: bounds.width, height: target });
    store.saveOverlayBounds(id, win.getBounds());
    return true;
  });

  ipcMain.handle('overlay:bounds', (_e, id) => {
    const win = id ? overlayWindows.get(id) : null;
    if (win && !win.isDestroyed()) return win.getBounds();
    return store.overlayBounds(id);
  });

  ipcMain.handle('overlay:focus-main', (_e, payload) => {
    if (!mainWindow || mainWindow.isDestroyed()) return false;
    mainWindow.show();
    mainWindow.focus();
    if (payload && payload.route) mainWindow.webContents.send('navigate', payload);
    return true;
  });

  /* ---- 周报 ---- */
  ipcMain.handle('report:info', () => weekly.info());
  ipcMain.handle('report:polish', (_e, titles) => weekly.polish(titles));
  ipcMain.handle('report:build', (_e, payload) => weekly.build(payload));
  ipcMain.handle('report:send', (_e, params) => weekly.send(params));

  ipcMain.handle('config:get', () => {
    const cfg = readConfig();
    return Object.assign({}, cfg, {
      projectRoot: projectRoot(),
      dshFound: findDshPath(cfg),
      promptPath: path.resolve(projectRoot(), cfg.promptFile),
      proposalsDir: store.proposalsDir,
      worklogsDir: store.worklogsDir,
    });
  });

  ipcMain.handle('config:set', (_e, patch) => {
    const file = path.join(projectRoot(), 'config', 'settings.json');
    let cfg = {};
    try {
      cfg = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      cfg = {};
    }
    if (patch && typeof patch.showReport === 'boolean') {
      cfg.showReport = patch.showReport;
    }
    fs.writeFileSync(file, JSON.stringify(cfg, null, 2), 'utf8');
    return true;
  });

  /* ---- 工作记录 ---- */
  ipcMain.handle('worklogs:list', () => store.worklogs());
  ipcMain.handle('worklogs:get', (_e, id) => store.worklog(id));

  ipcMain.handle('worklogs:create', (_e, payload) => {
    const now = models.nowIso();
    const worklog = {
      id: store.newId('wl'),
      name: (payload && payload.name) || `工作记录 ${store.worklogs().length + 1}`,
      created_at: now,
      updated_at: now,
      status: 'recording',
      environment: (payload && payload.environment) || '',
      operator: (payload && payload.operator) || '',
      entries: [],
      extracted_template_id: '',
    };
    store.saveWorklog(worklog);
    broadcastWorklog(worklog.id);
    return worklog;
  });

  ipcMain.handle('worklogs:save', (_e, worklog) => {
    worklog.updated_at = models.nowIso();
    store.saveWorklog(worklog);
    broadcastWorklog(worklog.id);
    return worklog;
  });

  ipcMain.handle('worklogs:delete', (_e, id) => {
    store.deleteWorklog(id);
    broadcastWorklog(id);
    return true;
  });

  ipcMain.handle('worklogs:openOverlay', (_e, id) => {
    if (!store.worklog(id)) throw new Error('工作记录不存在');
    createRecordWindow(id);
    return true;
  });

  ipcMain.handle('worklogs:closeOverlay', () => {
    if (recordWindow && !recordWindow.isDestroyed()) recordWindow.close();
    return true;
  });

  ipcMain.handle('worklogs:overlayStatus', () =>
    Boolean(recordWindow && !recordWindow.isDestroyed() && recordWindow.isVisible())
  );

  ipcMain.handle('worklogs:export', (_e, id) => {
    const worklog = store.worklog(id);
    if (!worklog) throw new Error('工作记录不存在');
    const lines = [`# ${worklog.name}`, '', `- 记录时间：${worklog.created_at}`, ''];
    (worklog.entries || []).forEach((entry, i) => {
      lines.push(`${i + 1}. ${entry.at}  ${entry.text}`);
      if (entry.note) lines.push(`   - 备注：${entry.note}`);
    });
    return store.writeWorklogMarkdown(id, lines.join('\n') + '\n');
  });

  ipcMain.handle('worklogs:extract', (_e, id) => {
    const worklog = store.worklog(id);
    if (!worklog) throw new Error('工作记录不存在');
    const config = readConfig();
    const prompt = buildExtractPrompt(worklog, config);
    clipboard.writeText(prompt);

    fs.mkdirSync(store.proposalsDir, { recursive: true });
    const requestFile = path.join(store.proposalsDir, `${id}.request.md`);
    fs.writeFileSync(requestFile, prompt, 'utf8');

    const dsh = findDshPath(config);
    let opened = false;
    if (dsh) {
      try {
        const child = spawn(dsh, [], { detached: true, stdio: 'ignore' });
        child.unref();
        opened = true;
      } catch {
        opened = false;
      }
    }
    return {
      copied: true,
      prompt,
      opened,
      dshPath: dsh,
      promptPath: path.resolve(projectRoot(), config.promptFile),
      requestFile,
      proposalFile: path.join(store.proposalsDir, `${id}.json`),
    };
  });

  ipcMain.handle('dsh:open', () => {
    const dsh = findDshPath(readConfig());
    if (!dsh) return false;
    try {
      const child = spawn(dsh, [], { detached: true, stdio: 'ignore' });
      child.unref();
      return true;
    } catch {
      return false;
    }
  });

  /* ---- 待办 ---- */
  ipcMain.handle('todos:list', () => normalizeTodos(store.todos()));
  ipcMain.handle('todos:save', (_e, items) => {
    store.saveTodos(normalizeTodos(items));
    broadcastTodos();
    return true;
  });
  ipcMain.handle('todos:openWindow', () => {
    createTodoWindow();
    return true;
  });
  ipcMain.handle('todos:closeWindow', () => {
    if (todoWindow && !todoWindow.isDestroyed()) todoWindow.close();
    return true;
  });
  ipcMain.handle('todos:windowStatus', () =>
    Boolean(todoWindow && !todoWindow.isDestroyed() && todoWindow.isVisible())
  );
  ipcMain.handle('todos:fit', (_e, height) => {
    if (!todoWindow || todoWindow.isDestroyed()) return false;
    const bounds = todoWindow.getBounds();
    const target = Math.max(220, Math.min(620, Math.round(Number(height) || 460)));
    todoWindow.setBounds({ x: bounds.x, y: bounds.y, width: bounds.width, height: target });
    return true;
  });

  ipcMain.handle('proposals:get', (_e, worklogId) => {
    const file = path.join(store.proposalsDir, `${worklogId}.json`);
    const data = store.readJson(file);
    if (!data) return { exists: false, file };
    return { exists: true, file, proposal: data, errors: models.validateVersion(data) };
  });

  ipcMain.handle('proposals:import', (_e, worklogId) => {
    const file = path.join(store.proposalsDir, `${worklogId}.json`);
    const data = store.readJson(file);
    if (!data) throw new Error('没有找到提案文件');
    const errors = models.validateVersion(data);
    if (errors.length) return { ok: false, errors };

    const now = models.nowIso();
    const version = Object.assign({}, data, { version: 1, saved_at: data.saved_at || now });
    const template = {
      id: store.newId('tpl'),
      enabled: true,
      favorite: false,
      created_at: now,
      updated_at: now,
      last_used_at: '',
      use_count: 0,
      versions: [version],
    };
    store.saveTemplate(template);

    const worklog = store.worklog(worklogId);
    if (worklog) {
      worklog.extracted_template_id = template.id;
      worklog.updated_at = now;
      store.saveWorklog(worklog);
      broadcastWorklog(worklogId);
    }
    return { ok: true, templateId: template.id, name: version.name };
  });

  ipcMain.handle('proposals:discard', (_e, worklogId) => {
    const file = path.join(store.proposalsDir, `${worklogId}.json`);
    try {
      fs.unlinkSync(file);
    } catch {
      /* ignore */
    }
    return true;
  });

  ipcMain.handle('report:export', (_e, id) => {
    const inst = store.instance(id);
    if (!inst) throw new Error('实例不存在');
    const text = reportMarkdown(inst, store.instanceDir(id));
    const file = store.writeReport(id, text);
    store.log(id, '实例', '导出报告', file);
    return file;
  });

  ipcMain.handle('shell:openPath', (_e, target) => openPathSmart(target));

  ipcMain.handle('shell:openDataDir', () => openPathSmart(store.root));

  ipcMain.handle('cleanup:stats', () => ({
    root: store.root,
    instances: store.instances().length,
    size: store.storageSize(),
  }));

  ipcMain.handle('cleanup:archive', (_e, keep) => {
    const n = Math.max(1, Number(keep) || 20);
    const olds = store.instances().slice(n);
    let count = 0;
    for (const inst of olds) {
      if (!['done', 'voided', 'pending_accept'].includes(inst.status)) continue;
      if (store.archiveShot(inst.id)) count += 1;
    }
    return count;
  });

  ipcMain.handle('cleanup:delete', (_e, keep) => {
    const n = Math.max(1, Number(keep) || 20);
    const olds = store.instances().slice(n);
    let count = 0;
    for (const inst of olds) {
      if (!['done', 'voided'].includes(inst.status)) continue;
      store.deleteInstance(inst.id);
      count += 1;
    }
    return count;
  });

  ipcMain.handle('dialog:confirmNative', async (_e, { title, message }) => {
    const result = await dialog.showMessageBox(mainWindow, {
      type: 'question',
      buttons: ['取消', '确定'],
      defaultId: 0,
      cancelId: 0,
      title,
      message,
    });
    return result.response === 1;
  });
}

app.whenReady().then(() => {
  registerIpc();
  createWindow();

  // 离屏截取悬浮窗，便于开发时检查样式：FLOWTODO_SHOT + FLOWTODO_SHOT_INSTANCE
  if (process.env.FLOWTODO_SHOT && process.env.FLOWTODO_SHOT_INSTANCE) {
    try {
      overlayWindowProtectionDisabled = true;
      const shotWin = createOverlay(process.env.FLOWTODO_SHOT_INSTANCE);
      shotWin.webContents.once('did-finish-load', async () => {
        await delay(800);
        try {
          const image = await shotWin.webContents.capturePage();
          fs.writeFileSync(process.env.FLOWTODO_SHOT, image.toPNG());
        } catch (err) {
          console.error(err);
        }
        app.exit(0);
      });
    } catch (err) {
      console.error(err);
      app.exit(1);
    }
  }

  // 离屏截取工作记录小窗：FLOWTODO_SHOT + FLOWTODO_SHOT_WORKLOG
  if (process.env.FLOWTODO_SHOT && process.env.FLOWTODO_SHOT_WORKLOG) {
    try {
      const shotWin = createRecordWindow(process.env.FLOWTODO_SHOT_WORKLOG);
      shotWin.webContents.once('did-finish-load', async () => {
        await delay(800);
        try {
          const image = await shotWin.webContents.capturePage();
          fs.writeFileSync(process.env.FLOWTODO_SHOT, image.toPNG());
        } catch (err) {
          console.error(err);
        }
        app.exit(0);
      });
    } catch (err) {
      console.error(err);
      app.exit(1);
    }
  }

  // 离屏截取待办小窗：FLOWTODO_SHOT + FLOWTODO_SHOT_TODO
  if (process.env.FLOWTODO_SHOT && process.env.FLOWTODO_SHOT_TODO) {
    try {
      const shotWin = createTodoWindow();
      shotWin.webContents.once('did-finish-load', async () => {
        await delay(800);
        try {
          const image = await shotWin.webContents.capturePage();
          fs.writeFileSync(process.env.FLOWTODO_SHOT, image.toPNG());
        } catch (err) {
          console.error(err);
        }
        app.exit(0);
      });
    } catch (err) {
      console.error(err);
      app.exit(1);
    }
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
