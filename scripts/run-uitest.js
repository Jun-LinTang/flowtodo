/* 运行脚本化 UI 测试：node scripts/run-uitest.js */
'use strict';

const { spawnSync } = require('child_process');
const path = require('path');
const fs = require('fs');

const root = path.join(__dirname, '..');
const dataDir = path.join(root, '.uitest-data');
const resultFile = path.join(root, 'uitest-result.json');

fs.rmSync(dataDir, { recursive: true, force: true });
fs.rmSync(resultFile, { force: true });

const seed = spawnSync(process.execPath, [path.join(__dirname, 'seed-uitest.js'), dataDir], {
  stdio: 'inherit',
});
if (seed.status !== 0) process.exit(seed.status || 1);

const electron = require('electron');

const env = Object.assign({}, process.env, {
  FLOWTODO_HOME: dataDir,
  FLOWTODO_UITEST: path.join(root, 'renderer', 'uitest.js'),
  FLOWTODO_UITEST_OUT: resultFile,
});
delete env.ELECTRON_RUN_AS_NODE;

const run = spawnSync(
  electron,
  ['.', '--no-sandbox', '--user-data-dir=' + path.join(root, '.electron-userdata')],
  { cwd: root, env, stdio: 'inherit' }
);

if (!fs.existsSync(resultFile)) {
  console.error('没有生成测试结果文件');
  process.exit(1);
}

const result = JSON.parse(fs.readFileSync(resultFile, 'utf8'));
const items = result.out || [];
for (const item of items) {
  console.log(`${item.ok ? '✓' : '✗'} ${item.name}${item.detail ? '  ' + item.detail : ''}`);
}
if (result.error) console.error(result.error);
console.log(`\n${result.ok ? '全部通过' : '存在失败项'}：${items.filter((i) => i.ok).length}/${
  items.length
}`);
process.exit(result.ok ? 0 : 1);
