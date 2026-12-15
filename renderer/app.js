/* 应用入口：路由与导航。 */
(function () {
  'use strict';

  const ROUTE_NAV = {
    templates: 'templates',
    editor: 'templates',
    start: 'start',
    confirm: 'start',
    instances: 'instances',
    instance: 'instances',
    verify: 'instances',
    worklogs: 'worklogs',
    worklog: 'worklogs',
    report: 'report',
    todos: 'todos',
    cleanup: 'cleanup',
  };

  const App = {
    info: null,
    currentName: 'templates',
    currentParams: {},

    async init() {
      this.info = await window.api.info();
      window.FT = { root: this.info.root };

      const cfg = await window.api.config.get();
      this.setReportVisible(cfg.showReport === true);

      document.getElementById('store-path').textContent = this.info.root;
      document.getElementById('store-box').title = this.info.root;
      document.getElementById('version').textContent = 'v' + this.info.version;

      document.querySelectorAll('[data-icon]').forEach((el) => {
        el.innerHTML = UI.icon(el.dataset.icon, 18);
      });

      document.querySelectorAll('.nav-item[data-route]').forEach((btn) => {
        btn.addEventListener('click', () => this.go(btn.dataset.route));
      });

      window.api.onInstanceChanged((id) => {
        if (typeof this.instanceChanged === 'function') this.instanceChanged(id);
      });
      window.api.onOverlayChanged((payload) => {
        if (typeof this.overlayChanged === 'function') this.overlayChanged(payload);
      });
      window.api.onWorklogChanged((id) => {
        if (typeof this.worklogChanged === 'function') this.worklogChanged(id);
      });
      window.api.onTodosChanged(() => {
        if (typeof this.todosChanged === 'function') this.todosChanged();
      });
      window.api.onNavigate((payload) => {
        if (payload && payload.route) this.go(payload.route, payload);
      });

      await this.go('templates');
    },

    async go(name, params) {
      params = params || {};

      if (typeof this.beforeLeave === 'function') {
        try {
          this.beforeLeave();
        } catch (err) {
          console.error(err);
        }
      }
      this.beforeLeave = null;

      this.currentName = name;
      this.currentParams = Object.assign({}, params);
      const root = document.getElementById('view');
      const main = document.getElementById('main');

      this.setActive(ROUTE_NAV[name]);

      root.onclick = null;
      root.oninput = null;
      root.onchange = null;
      root.onkeydown = null;
      this.instanceChanged = null;
      this.overlayChanged = null;
      this.worklogChanged = null;
      this.todosChanged = null;

      if (!params.__keepScroll) main.scrollTop = 0;
      root.innerHTML = '<div class="loading">加载中…</div>';

      try {
        await Pages[name](root, params, this);
      } catch (err) {
        console.error(err);
        root.innerHTML = `<div class="error-box">页面加载失败：${UI.esc(
          (err && err.message) || err
        )}</div>`;
      }

      if (typeof params.__scroll === 'number') main.scrollTop = params.__scroll;
      else if (!params.__keepScroll) main.scrollTop = 0;
    },

    refresh() {
      const main = document.getElementById('main');
      const y = main ? main.scrollTop : 0;
      const params = Object.assign({}, this.currentParams, { __scroll: y });
      return this.go(this.currentName, params);
    },

    setReportVisible(show) {
      const btn = document.querySelector('.nav-item[data-route="report"]');
      if (btn) btn.style.display = show ? '' : 'none';
    },

    setActive(route) {
      document.querySelectorAll('.nav-item[data-route]').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.route === route);
      });
    },
  };

  window.App = App;
  document.addEventListener('keydown', (e) => {
    if (e.key === 'F5' || (e.ctrlKey && String(e.key).toLowerCase() === 'r')) {
      e.preventDefault();
      location.reload();
    }
  });
  document.addEventListener('DOMContentLoaded', () => {
    App.init().catch((err) => {
      console.error(err);
      document.getElementById('view').innerHTML = `<div class="error-box">启动失败：${UI.esc(
        (err && err.message) || err
      )}</div>`;
    });
  });
})();
