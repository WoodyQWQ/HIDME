// 弹窗逻辑：站点管理、开关、手动清理
import { normalizeDomain } from './lib.js';

const STORAGE_KEY = 'settings';
const DEFAULTS = { enabled: true, intervalMinutes: 5, sites: [] };

const ui = {
  master: document.getElementById('master'),
  form: document.getElementById('add-form'),
  domain: document.getElementById('domain'),
  error: document.getElementById('error'),
  list: document.getElementById('list'),
  empty: document.getElementById('empty'),
  interval: document.getElementById('interval'),
  cleanAll: document.getElementById('clean-all'),
  status: document.getElementById('status'),
};

async function loadSettings() {
  const stored = (await chrome.storage.local.get(STORAGE_KEY))[STORAGE_KEY] || {};
  return {
    enabled: typeof stored.enabled === 'boolean' ? stored.enabled : DEFAULTS.enabled,
    intervalMinutes: Number(stored.intervalMinutes) > 0 ? Number(stored.intervalMinutes) : DEFAULTS.intervalMinutes,
    sites: Array.isArray(stored.sites) ? stored.sites : [],
  };
}

async function saveSettings(settings) {
  await chrome.storage.local.set({ [STORAGE_KEY]: settings });
}

function formatTime(timestamp) {
  if (!timestamp) return '尚未清理';
  const diff = Date.now() - timestamp;
  if (diff < 60 * 1000) return '刚刚清理';
  if (diff < 60 * 60 * 1000) return `${Math.floor(diff / 60000)} 分钟前清理`;
  if (diff < 24 * 60 * 60 * 1000) return `${Math.floor(diff / 3600000)} 小时前清理`;
  return `${new Date(timestamp).toLocaleDateString('zh-CN')} 清理`;
}

function showError(message) {
  ui.error.textContent = message;
  ui.error.hidden = !message;
}

function buildSiteItem(site) {
  const li = document.createElement('li');
  li.className = 'site';

  const info = document.createElement('div');
  info.className = 'site-info';

  const domain = document.createElement('div');
  domain.className = 'site-domain';
  domain.textContent = site.domain;

  const meta = document.createElement('div');
  meta.className = 'site-meta';
  const cleared = site.clearedCount || 0;
  meta.textContent = `${formatTime(site.lastCleanedAt)} · 累计 ${cleared} 条`;

  info.append(domain, meta);

  const cleanBtn = document.createElement('button');
  cleanBtn.className = 'btn-mini';
  cleanBtn.type = 'button';
  cleanBtn.textContent = '清理';
  cleanBtn.dataset.action = 'clean';
  cleanBtn.dataset.domain = site.domain;

  const toggle = document.createElement('label');
  toggle.className = 'switch';
  toggle.title = site.enabled ? '已参与自动清理' : '已暂停';

  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.checked = Boolean(site.enabled);
  checkbox.dataset.action = 'toggle';
  checkbox.dataset.domain = site.domain;

  const track = document.createElement('i');
  toggle.append(checkbox, track);

  const removeBtn = document.createElement('button');
  removeBtn.className = 'btn-remove';
  removeBtn.type = 'button';
  removeBtn.textContent = '✕';
  removeBtn.title = '删除该网站';
  removeBtn.dataset.action = 'remove';
  removeBtn.dataset.domain = site.domain;

  li.append(info, cleanBtn, toggle, removeBtn);
  return li;
}

function render(settings) {
  ui.master.checked = settings.enabled;
  ui.interval.value = String(settings.intervalMinutes);

  ui.list.replaceChildren();
  settings.sites.forEach((site) => {
    ui.list.append(buildSiteItem(site));
  });

  ui.empty.hidden = settings.sites.length > 0;
  ui.list.hidden = settings.sites.length === 0;

  const times = settings.sites.map((site) => site.lastCleanedAt || 0);
  const latest = times.length ? Math.max(...times) : 0;
  const enabledCount = settings.sites.filter((site) => site.enabled).length;

  if (!settings.enabled) {
    ui.status.textContent = '自动清理已暂停';
  } else if (!enabledCount) {
    ui.status.textContent = '添加网站后开始自动清理';
  } else {
    ui.status.textContent = `正在监控 ${enabledCount} 个网站 · 每 ${settings.intervalMinutes} 分钟 · ${formatTime(latest)}`;
  }
}

async function refresh() {
  render(await loadSettings());
}

async function sendCleanMessage(message) {
  ui.cleanAll.disabled = true;
  try {
    const result = await chrome.runtime.sendMessage(message);
    if (!result || !result.ok) {
      ui.status.textContent = result?.error === 'busy' ? '正在清理中，请稍后再试' : '清理失败，请稍后重试';
    } else {
      await refresh();
      ui.status.textContent = `本次已清理 ${result.cleaned} 条历史记录`;
    }
  } catch {
    ui.status.textContent = '清理失败，请刷新插件后重试';
  } finally {
    ui.cleanAll.disabled = false;
  }
}

ui.master.addEventListener('change', async () => {
  const settings = await loadSettings();
  await saveSettings({ ...settings, enabled: ui.master.checked });
  await refresh();
});

ui.interval.addEventListener('change', async () => {
  const settings = await loadSettings();
  await saveSettings({ ...settings, intervalMinutes: Number(ui.interval.value) });
  await refresh();
});

ui.form.addEventListener('submit', async (event) => {
  event.preventDefault();
  showError('');

  const domain = normalizeDomain(ui.domain.value);
  if (!domain) {
    showError('请输入有效域名，如 example.com');
    return;
  }

  const settings = await loadSettings();
  if (settings.sites.some((site) => site.domain === domain)) {
    showError('该网站已在列表中');
    return;
  }

  settings.sites.push({
    domain,
    enabled: true,
    lastCleanedAt: 0,
    clearedCount: 0,
  });
  await saveSettings(settings);
  ui.domain.value = '';
  await refresh();
  ui.cleanAll.focus();
});

ui.list.addEventListener('click', async (event) => {
  const target = event.target.closest('[data-action]');
  if (!target) return;

  const { action, domain } = target.dataset;
  const settings = await loadSettings();

  if (action === 'clean') {
    await sendCleanMessage({ type: 'CLEAN_SITE', domain });
    return;
  }

  if (action === 'remove') {
    settings.sites = settings.sites.filter((site) => site.domain !== domain);
    await saveSettings(settings);
    await refresh();
  }
});

ui.list.addEventListener('change', async (event) => {
  const target = event.target.closest('[data-action="toggle"]');
  if (!target) return;

  const { domain } = target.dataset;
  const settings = await loadSettings();
  settings.sites = settings.sites.map((site) =>
    site.domain === domain ? { ...site, enabled: target.checked } : site,
  );
  await saveSettings(settings);
  await refresh();
});

ui.cleanAll.addEventListener('click', () => {
  sendCleanMessage({ type: 'CLEAN_ALL' });
});

// 后台清理后同步更新界面
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes[STORAGE_KEY]) refresh();
});

refresh();
