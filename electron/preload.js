/* 渲染进程安全桥接。 */
'use strict';

const { contextBridge, ipcRenderer } = require('electron');

const invoke = (channel, payload) => ipcRenderer.invoke(channel, payload);

contextBridge.exposeInMainWorld('api', {
  info: () => invoke('app:info'),

  templates: {
    list: () => invoke('templates:list'),
    get: (id) => invoke('templates:get', id),
    save: (tpl) => invoke('templates:save', tpl),
  },

  instances: {
    list: () => invoke('instances:list'),
    get: (id) => invoke('instances:get', id),
    paths: (id) => invoke('instances:paths', id),
    save: (inst) => invoke('instances:save', inst),
    create: (payload) => invoke('instances:create', payload),
    check: (id, index) => invoke('instances:check', { id, index }),
    manualShot: (id, index) => invoke('instances:manualShot', { id, index }),
    removeShot: (id, index, file) => invoke('instances:removeShot', { id, index, file }),
    log: (id, step, action, result) => invoke('instances:log', { id, step, action, result }),
  },

  reports: {
    export: (id) => invoke('report:export', id),
  },

  cleanup: {
    stats: () => invoke('cleanup:stats'),
    archive: (keep) => invoke('cleanup:archive', keep),
    remove: (keep) => invoke('cleanup:delete', keep),
  },

  shell: {
    openPath: (target) => invoke('shell:openPath', target),
    openDataDir: () => invoke('shell:openDataDir'),
  },

  overlay: {
    open: (id, options) => invoke('overlay:open', Object.assign({ id }, options || {})),
    close: (id) => invoke('overlay:close', id),
    status: (id) => invoke('overlay:status', id),
    states: () => invoke('overlay:states'),
    fit: (id, height) => invoke('overlay:fit', { id, height }),
    bounds: (id) => invoke('overlay:bounds', id),
    focusMain: (payload) => invoke('overlay:focus-main', payload),
  },

  config: {
    get: () => invoke('config:get'),
    set: (patch) => invoke('config:set', patch),
  },

  report: {
    info: () => invoke('report:info'),
    polish: (titles) => invoke('report:polish', titles),
    build: (payload) => invoke('report:build', payload),
    send: (params) => invoke('report:send', params),
  },

  worklogs: {
    list: () => invoke('worklogs:list'),
    get: (id) => invoke('worklogs:get', id),
    create: (payload) => invoke('worklogs:create', payload || {}),
    save: (worklog) => invoke('worklogs:save', worklog),
    remove: (id) => invoke('worklogs:delete', id),
    openOverlay: (id) => invoke('worklogs:openOverlay', id),
    closeOverlay: () => invoke('worklogs:closeOverlay'),
    overlayStatus: () => invoke('worklogs:overlayStatus'),
    exportMd: (id) => invoke('worklogs:export', id),
    extract: (id) => invoke('worklogs:extract', id),
  },

  proposals: {
    get: (worklogId) => invoke('proposals:get', worklogId),
    import: (worklogId) => invoke('proposals:import', worklogId),
    discard: (worklogId) => invoke('proposals:discard', worklogId),
  },

  dsh: {
    open: () => invoke('dsh:open'),
  },

  todos: {
    list: () => invoke('todos:list'),
    save: (items) => invoke('todos:save', items),
    openWindow: () => invoke('todos:openWindow'),
    closeWindow: () => invoke('todos:closeWindow'),
    windowStatus: () => invoke('todos:windowStatus'),
    fit: (height) => invoke('todos:fit', height),
  },

  onWorklogChanged: (callback) => {
    ipcRenderer.on('worklog:changed', (_event, id) => callback(id));
  },
  onTodosChanged: (callback) => {
    ipcRenderer.on('todos:changed', () => callback());
  },
  onRecordWorklog: (callback) => {
    ipcRenderer.on('record:set-worklog', (_event, id) => callback(id));
  },

  onInstanceChanged: (callback) => {
    ipcRenderer.on('instance:changed', (_event, id) => callback(id));
  },
  onOverlayChanged: (callback) => {
    ipcRenderer.on('overlay:changed', (_event, payload) => callback(payload));
  },
  onCaptureState: (callback) => {
    ipcRenderer.on('overlay:capture-state', (_event, waiting) => callback(waiting));
  },
  onNavigate: (callback) => {
    ipcRenderer.on('navigate', (_event, payload) => callback(payload));
  },
});
