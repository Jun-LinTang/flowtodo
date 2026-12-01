/* 数据与清理 */
(function () {
  'use strict';
  window.Pages = window.Pages || {};

  window.Pages.cleanup = async function (root, params, app) {
    let stats = await window.api.cleanup.stats();

    function html() {
      return `
      <div class="page" style="max-width:900px">
        <div class="page-head">
          <div class="page-head-left">
            <div class="eyebrow">存储</div>
            <div class="page-title">数据与清理</div>
            <div class="page-sub">数据存在项目 data 目录，不写系统目录，也不上传</div>
          </div>
          <div class="head-actions">
            <button class="btn" data-act="copy-dir">复制路径</button>
            <button class="btn" data-act="open-dir">${UI.icon('folder', 14)}打开数据目录</button>
          </div>
        </div>

        <div class="stat-grid">
          <div class="stat"><div class="n">${stats.instances}</div><div class="l">实例数量</div></div>
          <div class="stat"><div class="n">${UI.fmtBytes(stats.size)}</div><div class="l">占用空间</div></div>
          <div class="stat"><div class="n">本地</div><div class="l">存储方式</div></div>
        </div>

        <div class="card mb-12">
          <div class="card-head"><div class="card-title">存储位置</div></div>
          <div class="card-body">
            <div class="evidence-path">${UI.esc(stats.root)}</div>
            <div class="hint">templates/ 存模板，instances/&lt;实例ID&gt;/ 存实例 JSON、events.log 和 shots/ 截图。</div>
          </div>
        </div>

        <div class="card mb-12">
          <div class="card-head">
            <div class="card-title">保留最近 N 次</div>
            <div class="card-sub">超出 N 次的旧实例才会被处理</div>
          </div>
          <div class="card-body">
            <div class="row" style="margin-bottom:14px">
              <input class="input" id="keep-n" type="number" min="1" max="999" value="20" style="width:110px" />
              <span class="muted">次</span>
            </div>
            <div class="hint mb-12">
              压缩：把旧实例截图打包成 shots.tar.gz 并删除原图，报告与日志保留。<br />
              删除：彻底移除超出 N 次、且已完成 / 已作废的实例目录，需要两次确认。
            </div>
            <div class="row">
              <button class="btn" data-act="archive">${UI.icon('download', 14)}压缩旧截图</button>
              <button class="btn btn-danger" data-act="delete">${UI.icon('trash', 14)}删除旧实例</button>
            </div>
          </div>
        </div>

        <div class="hint">清理不会动最近 N 次实例，也不会动模板。</div>
      </div>`;
    }

    function render() {
      root.innerHTML = html();
    }

    function keepValue() {
      const el = root.querySelector('#keep-n');
      return Math.max(1, Number(el && el.value) || 20);
    }

    root.onclick = async (e) => {
      const el = e.target.closest('[data-act]');
      if (!el) return;
      const act = el.dataset.act;

      if (act === 'open-dir') {
        UI.openPath(stats.root);
        return;
      }

      if (act === 'copy-dir') {
        UI.copyPath(stats.root);
        return;
      }

      if (act === 'archive') {
        const keep = keepValue();
        const ok = await UI.confirm({
          title: '压缩旧截图',
          message: `将压缩最近 ${keep} 次之外的旧实例截图，并删除原图。`,
          okText: '开始压缩',
        });
        if (!ok) return;
        const count = await window.api.cleanup.archive(keep);
        stats = await window.api.cleanup.stats();
        render();
        UI.toast(count ? `已压缩 ${count} 个实例` : '没有需要压缩的旧实例');
        return;
      }

      if (act === 'delete') {
        const keep = keepValue();
        const first = await UI.confirm({
          title: '删除旧实例',
          message: `将删除最近 ${keep} 次之外、已完成或已作废的实例（含截图、日志、报告），删除后无法恢复。`,
          okText: '继续',
          danger: true,
        });
        if (!first) return;
        const second = await UI.confirm({
          title: '二次确认',
          message: '确认彻底删除这些实例目录吗？此操作不可撤销。',
          okText: '确认删除',
          danger: true,
        });
        if (!second) return;
        const count = await window.api.cleanup.remove(keep);
        stats = await window.api.cleanup.stats();
        render();
        UI.toast(count ? `已删除 ${count} 个实例` : '没有符合条件的实例');
      }
    };

    render();
  };
})();
