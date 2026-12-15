/* 周报后端桥接：调用 report-backend 下的 Python 脚本，读取配置与信息。 */
'use strict';

const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');

const PERIOD_RE = /^\d{2,4}\.\d{1,2}\.\d{1,2}-\d{2,4}\.\d{1,2}\.\d{1,2}$/;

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
    {
      reportDir: '',
      reportBackendDir: 'report-backend',
      pythonPath: 'python',
      ollamaModel: 'qwen3:4b-instruct-2507-q4_K_M',
      foxmailPath: '',
      reportDefaults: {
        name: '',
        project: '',
        worktype: '',
        demand: '',
        done: 1,
      },
    },
    cfg
  );
}

function backendPath(cfg) {
  return path.resolve(projectRoot(), cfg.reportBackendDir || 'report-backend');
}

function readMailConfig(baseDir) {
  const file = path.join(baseDir, '_工具', 'mail_config.json');
  let mail = { default_to: [], default_cc: [] };
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    mail = Object.assign(mail, raw);
  } catch {
    /* 没有就用空收件人 */
  }
  return {
    to: Array.isArray(mail.default_to) ? mail.default_to : [],
    cc: Array.isArray(mail.default_cc) ? mail.default_cc : [],
  };
}

function listPeriods(baseDir) {
  try {
    return fs
      .readdirSync(baseDir, { withFileTypes: true })
      .filter((d) => d.isDirectory() && PERIOD_RE.test(d.name))
      .map((d) => d.name)
      .sort();
  } catch {
    return [];
  }
}

function info() {
  const cfg = readConfig();
  const baseDir = path.resolve(cfg.reportDir);
  const template = path.join(baseDir, '样例', '周报.xlsx');
  return {
    baseDir,
    baseDirExists: fs.existsSync(baseDir),
    templateExists: fs.existsSync(template),
    backendDir: backendPath(cfg),
    backendExists: fs.existsSync(backendPath(cfg)),
    pythonPath: cfg.pythonPath,
    ollamaModel: cfg.ollamaModel,
    foxmailPath: cfg.foxmailPath,
    defaults: cfg.reportDefaults,
    mail: readMailConfig(baseDir),
    periods: listPeriods(baseDir),
  };
}

/** 运行后端脚本，args 为参数数组，input 为写入 stdin 的字符串；返回解析后的 JSON。 */
function runBackend(scriptName, args, input) {
  const cfg = readConfig();
  const backend = backendPath(cfg);
  const script = path.join(backend, scriptName);
  if (!fs.existsSync(script)) {
    return Promise.reject(new Error('后端脚本不存在：' + script));
  }
  const python = cfg.pythonPath || 'python';
  const env = Object.assign({}, process.env, {
    PYTHONIOENCODING: 'utf-8',
    PYTHONUTF8: '1',
  });
  return new Promise((resolve, reject) => {
    const child = spawn(python, [script].concat(args), {
      cwd: backend,
      windowsHide: true,
      env,
    });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => { out += d.toString('utf8'); });
    child.stderr.on('data', (d) => { err += d.toString('utf8'); });
    child.on('error', (e) => reject(e));
    child.on('close', (code) => {
      const lines = out.trim().split(/\r?\n/);
      const last = lines[lines.length - 1] || '';
      let data;
      try {
        data = JSON.parse(last);
      } catch {
        return reject(new Error(err.trim() || out.trim() || ('后端退出码 ' + code)));
      }
      if (data && data.ok === false) return reject(new Error(data.error || '后端执行失败'));
      resolve(data);
    });
    if (input !== undefined && input !== null) child.stdin.write(input);
    child.stdin.end();
  });
}

function polish(titles) {
  const cfg = readConfig();
  const list = Array.isArray(titles) ? titles : [];
  if (!list.length) return Promise.resolve({ ok: true, titles: [] });
  return runBackend('polish_titles.py', ['--titles', '-', '--model', cfg.ollamaModel],
    JSON.stringify(list));
}

function build(payload) {
  const cfg = readConfig();
  const args = ['--base-dir', path.resolve(cfg.reportDir), '--payload', '-'];
  return runBackend('build_report.py', args, JSON.stringify(payload));
}

function send(params) {
  const cfg = readConfig();
  const baseDir = path.resolve(cfg.reportDir);
  const mail = readMailConfig(baseDir);
  const to = (params && params.to && params.to.length ? params.to : mail.to) || [];
  const cc = (params && params.cc && params.cc.length ? params.cc : mail.cc) || [];
  const args = [
    '--base-dir', baseDir,
    '--week', params.week,
    '--subject', params.subject || '本周周报',
    '--foxmail', cfg.foxmailPath,
  ];
  to.forEach((x) => args.push('-t', x));
  cc.forEach((x) => args.push('--cc', x));
  return runBackend('send_report.py', args, undefined);
}

module.exports = { info, polish, build, send, readConfig };
