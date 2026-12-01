/* 生成 UI 自动化测试用的数据目录：node scripts/seed-uitest.js <dir> */
'use strict';

const path = require('path');
const { Store } = require('../electron/store');

const dir = process.argv[2];
if (!dir) {
  console.error('usage: node scripts/seed-uitest.js <dir>');
  process.exit(1);
}

const store = new Store(path.resolve(dir));
const now = new Date();
const p = (n) => String(n).padStart(2, '0');
const iso =
  `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())} ` +
  `${p(now.getHours())}:${p(now.getMinutes())}:${p(now.getSeconds())}`;

store.saveTemplate({
  id: 'tpl-uitest',
  enabled: true,
  favorite: false,
  created_at: iso,
  updated_at: iso,
  last_used_at: '',
  use_count: 0,
  versions: [
    {
      version: 1,
      saved_at: iso,
      name: 'UI 测试模板',
      description: '用于自动化验证的模板',
      tags: ['测试'],
      environment: '测试，生产',
      fields: [
        { key: 'host', label: '主机', type: 'text', default: '', required: true, options: [] },
      ],
      steps: [
        { id: 's1', title: '备份 {host} 当前版本', definition: '备份文件可回滚' },
        { id: 's2', title: '在 {host} 上替换程序包', definition: '停服务并替换' },
        { id: 's3', title: '启动并检查健康接口', definition: '返回 200' },
      ],
      acceptance: ['健康检查通过', '回滚包已归档'],
      rollback_note: '恢复上一版安装包',
      rollback_owner_field: '',
    },
  ],
});

console.log(store.root);
