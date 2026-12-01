/* 领域模型：模板校验、{占位符} 渲染、实例构建。主进程与渲染进程共用。 */
(function (exports) {
  'use strict';

  const PLACEHOLDER_RE = /\{([^{}]+)\}/g;

  const FIELD_TYPES = { text: '单行文本', textarea: '多行文本', select: '单选' };

  const INSTANCE_STATUS = {
    running: '进行中',
    paused: '暂停',
    blocked: '阻塞',
    pending_accept: '待验收',
    done: '已完成',
    voided: '已作废',
  };

  const STATUS_COLORS = {
    running: '#2f6feb',
    paused: '#d97706',
    blocked: '#dc2626',
    pending_accept: '#7c3aed',
    done: '#059669',
    voided: '#8a94a6',
  };

  const ROLLBACK_STATUS = {
    none: '未回滚',
    rolled_back: '已回滚',
    not_needed: '不需要',
  };

  function pad(n) {
    return String(n).padStart(2, '0');
  }

  function nowIso() {
    const d = new Date();
    return (
      d.getFullYear() +
      '-' + pad(d.getMonth() + 1) +
      '-' + pad(d.getDate()) +
      ' ' + pad(d.getHours()) +
      ':' + pad(d.getMinutes()) +
      ':' + pad(d.getSeconds())
    );
  }

  function fmtTs(value) {
    if (!value) return '';
    return value.length >= 16 ? value.slice(5, 16) : value;
  }

  function placeholders(text) {
    const set = new Set();
    String(text || '').replace(PLACEHOLDER_RE, (_m, name) => {
      set.add(name.trim());
      return _m;
    });
    return set;
  }

  function render(text, values) {
    return String(text || '').replace(PLACEHOLDER_RE, (m, name) => {
      const key = name.trim();
      if (Object.prototype.hasOwnProperty.call(values, key)) {
        const v = values[key];
        return v === undefined || v === null ? '' : String(v);
      }
      return m;
    });
  }

  function validateVersion(v) {
    const errors = [];
    if (!String(v.name || '').trim()) errors.push('模板名称不能为空。');

    const keys = [];
    (v.fields || []).forEach((f, i) => {
      const key = String(f.key || '').trim();
      if (!key) {
        errors.push(`字段 ${i + 1}：字段名不能为空。`);
        return;
      }
      if (!/^[A-Za-z0-9_\u4e00-\u9fa5]+$/.test(key)) {
        errors.push(`字段「${key}」：只能包含字母、数字、下划线或中文。`);
      }
      if (keys.includes(key)) errors.push(`字段名重复：${key}`);
      keys.push(key);
      if (!String(f.label || '').trim()) errors.push(`字段「${key}」：显示名不能为空。`);
      if (f.type === 'select' && !(f.options || []).filter((o) => String(o).trim()).length) {
        errors.push(`字段「${key}」：单选类型至少需要一个选项。`);
      }
    });

    if (!(v.steps || []).length) errors.push('至少需要 1 个步骤。');

    (v.steps || []).forEach((s, i) => {
      if (!String(s.title || '').trim()) errors.push(`步骤 ${i + 1}：标题不能为空。`);
      const names = new Set([...placeholders(s.title), ...placeholders(s.definition)]);
      for (const name of names) {
        if (!keys.includes(name)) errors.push(`步骤 ${i + 1} 引用了不存在的字段：{${name}}`);
      }
    });

    return errors;
  }

  function missingRequired(version, values) {
    return (version.fields || []).filter(
      (f) => f.required && !String(values[f.key] === undefined ? '' : values[f.key]).trim()
    );
  }

  function renderSteps(version, values) {
    return (version.steps || []).map((s, i) => ({
      id: s.id || `s${i + 1}`,
      title: render(s.title, values),
      definition: render(s.definition, values),
    }));
  }

  function buildInstance(template, version, values, opts) {
    opts = opts || {};
    const created = nowIso();
    const steps = renderSteps(version, values).map((r) => ({
      id: r.id,
      title: r.title,
      definition: r.definition,
      checked: false,
      checked_at: '',
      skipped: false,
      skip_reason: '',
      shots: [],
      shot_error: '',
      note: '',
    }));
    return {
      id: opts.instanceId,
      name: opts.name,
      template_id: template.id,
      template_name: version.name,
      template_version: version.version,
      status: 'running',
      created_at: created,
      updated_at: created,
      finished_at: '',
      accepted_at: '',
      environment: opts.environment || '',
      operator: opts.operator || '',
      acceptor: opts.acceptor || '',
      rollback_owner: opts.rollback_owner || '',
      accept_method: '',
      screenshot_enabled: opts.screenshotEnabled !== false,
      field_values: Object.assign({}, values),
      steps,
      acceptance: (version.acceptance || [])
        .filter((t) => String(t).trim())
        .map((t) => ({ text: t, checked: false, checked_at: '' })),
      pauses: [],
      blocks: [],
      interrupts: [],
      rollback_status: 'none',
      notes: {},
      void_reason: '',
      archived: false,
    };
  }

  /* ---- 实例派生状态 ---- */
  const isDone = (step) => Boolean(step.checked || step.skipped);
  const doneCount = (inst) => (inst.steps || []).filter(isDone).length;
  const progressText = (inst) => `${doneCount(inst)}/${(inst.steps || []).length}`;

  function nextStep(inst) {
    return (inst.steps || []).find((s) => !isDone(s)) || null;
  }

  function unresolved(inst) {
    return (inst.steps || []).filter((s) => !isDone(s));
  }

  function missingShots(inst) {
    return (inst.steps || []).filter((s) => s.checked && !(s.shots || []).length && !s.shot_error);
  }

  function activePause(inst) {
    const list = inst.pauses || [];
    for (let i = list.length - 1; i >= 0; i--) if (!list[i].resumed_at) return list[i];
    return null;
  }

  function activeBlock(inst) {
    const list = inst.blocks || [];
    for (let i = list.length - 1; i >= 0; i--) if (!list[i].resolved_at) return list[i];
    return null;
  }

  const isReadonly = (inst) =>
    Boolean(inst.archived) || ['pending_accept', 'done', 'voided'].includes(inst.status);

  const hasSkipped = (inst) => (inst.steps || []).some((s) => s.skipped);

  function touch(inst) {
    inst.updated_at = nowIso();
  }

  exports.PLACEHOLDER_RE = PLACEHOLDER_RE;
  exports.FIELD_TYPES = FIELD_TYPES;
  exports.INSTANCE_STATUS = INSTANCE_STATUS;
  exports.STATUS_COLORS = STATUS_COLORS;
  exports.ROLLBACK_STATUS = ROLLBACK_STATUS;
  exports.nowIso = nowIso;
  exports.fmtTs = fmtTs;
  exports.placeholders = placeholders;
  exports.render = render;
  exports.validateVersion = validateVersion;
  exports.missingRequired = missingRequired;
  exports.renderSteps = renderSteps;
  exports.buildInstance = buildInstance;
  exports.isDone = isDone;
  exports.doneCount = doneCount;
  exports.progressText = progressText;
  exports.nextStep = nextStep;
  exports.unresolved = unresolved;
  exports.missingShots = missingShots;
  exports.activePause = activePause;
  exports.activeBlock = activeBlock;
  exports.isReadonly = isReadonly;
  exports.hasSkipped = hasSkipped;
  exports.touch = touch;
})(typeof module !== 'undefined' && module.exports ? module.exports : (globalThis.FTModels = {}));
