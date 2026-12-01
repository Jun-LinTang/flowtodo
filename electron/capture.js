/* 主屏静默截图：desktopCapturer，失败只报错，不阻断流程。 */
'use strict';

const fs = require('fs');
const path = require('path');
const { desktopCapturer, screen } = require('electron');

async function capturePrimary(targetPath) {
  const display = screen.getPrimaryDisplay();
  const scale = display.scaleFactor || 1;
  const width = Math.max(1, Math.round(display.size.width * scale));
  const height = Math.max(1, Math.round(display.size.height * scale));

  const sources = await desktopCapturer.getSources({
    types: ['screen'],
    thumbnailSize: { width, height },
    fetchWindowIcons: false,
  });
  if (!sources.length) throw new Error('没有可用的屏幕源');

  const source =
    sources.find((s) => String(s.display_id) === String(display.id)) || sources[0];
  const image = source.thumbnail;
  if (!image || image.isEmpty()) throw new Error('截图内容为空');

  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  fs.writeFileSync(targetPath, image.toPNG());

  const stat = fs.statSync(targetPath);
  if (!stat.size) throw new Error('截图文件写入失败');
  return targetPath;
}

module.exports = { capturePrimary };
