/* 确保 Electron 二进制存在。
 * pnpm 默认跳过依赖的安装脚本，这里直接下载官方/镜像 zip 解压，避免依赖旧版 Node。
 * 用法：node scripts/ensure-electron.js（postinstall 也会调用）
 */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const root = path.join(__dirname, '..');
const electronDir = path.join(root, 'node_modules', 'electron');
const exeName = process.platform === 'win32' ? 'electron.exe' : 'electron';
const distDir = path.join(electronDir, 'dist');
const exePath = path.join(distDir, exeName);

if (fs.existsSync(exePath)) {
  console.log('[electron] 二进制已就绪');
  process.exit(0);
}

const pkgFile = path.join(electronDir, 'package.json');
if (!fs.existsSync(pkgFile)) {
  console.log('[electron] 还没安装依赖，请先运行 pnpm install');
  process.exit(0);
}

const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8'));
const version = pkg.version;
const mirror = (process.env.ELECTRON_MIRROR || 'https://npmmirror.com/mirrors/electron/').replace(
  /\/+$/,
  '/'
);
const platform = process.platform === 'win32' ? 'win32' : process.platform;
const arch = process.arch;
const fileName = `electron-v${version}-${platform}-${arch}.zip`;
const url = `${mirror}${version}/${fileName}`;
const tmpFile = path.join(os.tmpdir(), fileName);

console.log(`[electron] 缺少二进制，开始下载（约 100MB）\n          ${url}`);

function run(cmd, args) {
  return spawnSync(cmd, args, { stdio: 'inherit', windowsHide: true });
}

let downloaded = false;
if (process.platform === 'win32') {
  downloaded = run('curl.exe', ['-L', '--fail', '-o', tmpFile, url]).status === 0;
}
if (!downloaded || !fs.existsSync(tmpFile)) {
  const psUrl = url.replace(/'/g, "''");
  const psFile = tmpFile.replace(/'/g, "''");
  const ps = run('powershell.exe', [
    '-NoProfile',
    '-Command',
    `Invoke-WebRequest -Uri '${psUrl}' -OutFile '${psFile}'`,
  ]);
  downloaded = ps.status === 0;
}
if (!downloaded || !fs.existsSync(tmpFile)) {
  console.error('[electron] 下载失败，请检查网络后重试：node scripts/ensure-electron.js');
  process.exit(0);
}

fs.mkdirSync(distDir, { recursive: true });
let extracted = false;
if (process.platform === 'win32') {
  extracted = run('tar', ['-xf', tmpFile, '-C', distDir]).status === 0;
  if (!extracted) {
    extracted =
      run('powershell.exe', [
        '-NoProfile',
        '-Command',
        `Expand-Archive -LiteralPath '${tmpFile.replace(/'/g, "''")}' -DestinationPath '${distDir.replace(
          /'/g,
          "''"
        )}' -Force`,
      ]).status === 0;
  }
}
try {
  fs.unlinkSync(tmpFile);
} catch {
  /* ignore */
}

if (!fs.existsSync(exePath) && process.platform !== 'win32') {
  // 非 Windows 交给官方脚本
  const result = run(process.execPath, [path.join(electronDir, 'install.js')]);
  extracted = extracted || result.status === 0;
}

if (fs.existsSync(exePath)) {
  fs.writeFileSync(path.join(electronDir, 'path.txt'), exeName, 'utf8');
  console.log('[electron] 下载完成');
} else {
  console.error('[electron] 解压后仍找不到可执行文件，请手动检查 node_modules/electron/dist');
}
