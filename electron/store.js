/* 本地存储：模板 / 实例 / 事件日志 / 证据截图 / 清理归档。 */
'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

function dataRoot() {
  if (process.env.FLOWTODO_HOME) return path.resolve(process.env.FLOWTODO_HOME);
  // 默认放在项目目录下，方便备份和查看
  return path.join(__dirname, '..', 'data');
}

function stampNow() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return (
    d.getFullYear() +
    String(d.getMonth() + 1).padStart(2, '0') +
    String(d.getDate()).padStart(2, '0') +
    '-' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds())
  );
}

function nowIso() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return (
    d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) +
    ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds())
  );
}

/* 最小 tar 写入，配合 gzip 生成 shots.tar.gz */
function tarHeader(name, size, mtime) {
  const header = Buffer.alloc(512, 0);
  const put = (str, offset) => header.write(str, offset, 'utf8');
  put(name.slice(0, 100), 0);
  put('0000644\0', 100);
  put('0000000\0', 108);
  put('0000000\0', 116);
  put(size.toString(8).padStart(11, '0') + '\0', 124);
  put(Math.floor(mtime / 1000).toString(8).padStart(11, '0') + '\0', 136);
  put('        ', 148);
  put('0', 156);
  put('ustar\0', 257);
  put('00', 263);
  let sum = 0;
  for (let i = 0; i < 512; i++) sum += header[i];
  put(sum.toString(8).padStart(6, '0') + '\0 ', 148);
  return header;
}

function tarGz(files) {
  const chunks = [];
  for (const f of files) {
    const data = fs.readFileSync(f.path);
    const mtime = fs.statSync(f.path).mtimeMs;
    chunks.push(tarHeader(f.name, data.length, mtime));
    chunks.push(data);
    const pad = (512 - (data.length % 512)) % 512;
    if (pad) chunks.push(Buffer.alloc(pad, 0));
  }
  chunks.push(Buffer.alloc(1024, 0));
  return zlib.gzipSync(Buffer.concat(chunks));
}

class Store {
  constructor(root) {
    this.root = root ? path.resolve(root) : dataRoot();
    this.templatesDir = path.join(this.root, 'templates');
    this.instancesDir = path.join(this.root, 'instances');
    this.worklogsDir = path.join(this.root, 'worklogs');
    this.proposalsDir = path.join(this.root, 'proposals');
    fs.mkdirSync(this.templatesDir, { recursive: true });
    fs.mkdirSync(this.instancesDir, { recursive: true });
    fs.mkdirSync(this.worklogsDir, { recursive: true });
    fs.mkdirSync(this.proposalsDir, { recursive: true });
  }

  /* ---- 基础读写 ---- */
  readJson(file) {
    try {
      return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      return null;
    }
  }

  writeJson(file, data) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmp, file);
  }

  newId(prefix) {
    const rand = Math.random().toString(16).slice(2, 6);
    return `${prefix}-${stampNow()}-${rand}`;
  }

  /* ---- 模板 ---- */
  templatePath(id) {
    return path.join(this.templatesDir, id, 'template.json');
  }

  template(id) {
    const data = this.readJson(this.templatePath(id));
    return data && Array.isArray(data.versions) && data.versions.length ? data : null;
  }

  templates() {
    let dirs = [];
    try {
      dirs = fs.readdirSync(this.templatesDir, { withFileTypes: true }).filter((d) => d.isDirectory());
    } catch {
      return [];
    }
    const list = [];
    for (const d of dirs) {
      const data = this.readJson(path.join(this.templatesDir, d.name, 'template.json'));
      if (data && Array.isArray(data.versions) && data.versions.length) list.push(data);
    }
    list.sort((a, b) => {
      const fav = Number(b.favorite) - Number(a.favorite);
      if (fav) return fav;
      return String(b.updated_at || '').localeCompare(String(a.updated_at || ''));
    });
    return list;
  }

  saveTemplate(tpl) {
    this.writeJson(this.templatePath(tpl.id), tpl);
  }

  /* ---- 实例 ---- */
  instanceDir(id) {
    return path.join(this.instancesDir, id);
  }

  instancePath(id) {
    return path.join(this.instanceDir(id), 'instance.json');
  }

  shotDir(id) {
    const dir = path.join(this.instanceDir(id), 'shots');
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  newShotPath(id, stepId) {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    const stamp = p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
    const dir = this.shotDir(id);
    let file = path.join(dir, `${stepId}_${stamp}.png`);
    let n = 2;
    while (fs.existsSync(file)) {
      file = path.join(dir, `${stepId}_${stamp}-${n}.png`);
      n += 1;
    }
    return file;
  }

  instance(id) {
    return this.readJson(this.instancePath(id));
  }

  instances() {
    let dirs = [];
    try {
      dirs = fs.readdirSync(this.instancesDir, { withFileTypes: true }).filter((d) => d.isDirectory());
    } catch {
      return [];
    }
    const list = [];
    for (const d of dirs) {
      const data = this.readJson(path.join(this.instancesDir, d.name, 'instance.json'));
      if (data && data.id) list.push(data);
    }
    list.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
    return list;
  }

  saveInstance(inst) {
    this.writeJson(this.instancePath(inst.id), inst);
  }

  listShots(id) {
    const dir = this.shotDir(id);
    try {
      return fs
        .readdirSync(dir)
        .filter((n) => /\.(png|jpe?g|webp|bmp)$/i.test(n))
        .sort()
        .map((name) => ({ name, path: path.join(dir, name) }));
    } catch {
      return [];
    }
  }

  /* ---- 待办 ---- */
  todosFile() {
    return path.join(this.root, 'todos', 'todos.json');
  }

  todos() {
    const data = this.readJson(this.todosFile());
    return data && Array.isArray(data.items) ? data.items : [];
  }

  saveTodos(items) {
    this.writeJson(this.todosFile(), { items: Array.isArray(items) ? items : [] });
  }

  /* ---- 界面状态（窗口位置等） ---- */
  uiStateFile() {
    return path.join(this.root, 'ui-state.json');
  }

  uiState() {
    return this.readJson(this.uiStateFile()) || {};
  }

  saveUiState(state) {
    this.writeJson(this.uiStateFile(), state);
  }

  overlayBounds(id) {
    return (this.uiState().overlays || {})[id] || null;
  }

  saveOverlayBounds(id, bounds) {
    const state = this.uiState();
    state.overlays = state.overlays || {};
    state.overlays[id] = {
      x: Math.round(bounds.x),
      y: Math.round(bounds.y),
      width: Math.round(bounds.width),
      height: Math.round(bounds.height),
    };
    this.saveUiState(state);
  }

  /* ---- 工作记录 ---- */
  worklogDir(id) {
    return path.join(this.worklogsDir, id);
  }

  worklogPath(id) {
    return path.join(this.worklogDir(id), 'worklog.json');
  }

  worklog(id) {
    return this.readJson(this.worklogPath(id));
  }

  worklogs() {
    let dirs = [];
    try {
      dirs = fs
        .readdirSync(this.worklogsDir, { withFileTypes: true })
        .filter((d) => d.isDirectory());
    } catch {
      return [];
    }
    const list = [];
    for (const d of dirs) {
      const data = this.readJson(path.join(this.worklogsDir, d.name, 'worklog.json'));
      if (data && data.id) list.push(data);
    }
    list.sort((a, b) =>
      String(b.updated_at || b.created_at || '').localeCompare(String(a.updated_at || a.created_at || ''))
    );
    return list;
  }

  saveWorklog(worklog) {
    this.writeJson(this.worklogPath(worklog.id), worklog);
  }

  deleteWorklog(id) {
    fs.rmSync(this.worklogDir(id), { recursive: true, force: true });
  }

  writeWorklogMarkdown(id, text) {
    const file = path.join(this.worklogDir(id), 'worklog.md');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text, 'utf8');
    return file;
  }

  /* ---- 事件日志 ---- */
  logPath(id) {
    return path.join(this.instanceDir(id), 'events.log');
  }

  log(id, step, action, result) {
    const file = this.logPath(id);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.appendFileSync(file, `${nowIso()}\t${step}\t${action}\t${result || ''}\n`, 'utf8');
  }

  events(id) {
    try {
      return fs
        .readFileSync(this.logPath(id), 'utf8')
        .split(/\r?\n/)
        .filter(Boolean);
    } catch {
      return [];
    }
  }

  /* ---- 报告 ---- */
  reportPath(id) {
    return path.join(this.instanceDir(id), 'report.md');
  }

  writeReport(id, text) {
    const file = this.reportPath(id);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text, 'utf8');
    return file;
  }

  /* ---- 清理 ---- */
  archiveShot(id) {
    const dir = path.join(this.instanceDir(id), 'shots');
    if (!fs.existsSync(dir)) return null;
    const files = fs
      .readdirSync(dir)
      .filter((n) => /\.(png|jpe?g|webp|bmp)$/i.test(n))
      .map((n) => ({ name: n, path: path.join(dir, n) }));
    if (!files.length) return null;
    const target = path.join(this.instanceDir(id), 'shots.tar.gz');
    fs.writeFileSync(target, tarGz(files));
    for (const f of files) {
      try {
        fs.unlinkSync(f.path);
      } catch {
        /* ignore */
      }
    }
    return target;
  }

  deleteInstance(id) {
    fs.rmSync(this.instanceDir(id), { recursive: true, force: true });
  }

  storageSize() {
    let total = 0;
    const walk = (dir) => {
      let entries = [];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const e of entries) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else {
          try {
            total += fs.statSync(p).size;
          } catch {
            /* ignore */
          }
        }
      }
    };
    walk(this.root);
    return total;
  }
}

module.exports = { Store, dataRoot, nowIso };
