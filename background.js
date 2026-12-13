// 后台 Service Worker：负责按设定频率自动清除指定域名的浏览历史
import { urlsHostMatch } from './lib.js';

const ALARM_NAME = 'hidme-tick';
const STORAGE_KEY = 'settings';
const DEFAULT_INTERVAL_MINUTES = 5;
const SEARCH_MAX_RESULTS = 100000;

// 每隔 1 分钟唤醒一次，再按每个站点自己的间隔决定是否清理
function ensureAlarm() {
  chrome.alarms.get(ALARM_NAME, (alarm) => {
    if (!alarm) chrome.alarms.create(ALARM_NAME, { periodInMinutes: 1 });
  });
}

async function loadSettings() {
  const stored = (await chrome.storage.local.get(STORAGE_KEY))[STORAGE_KEY] || {};
  const intervalMinutes = Number(stored.intervalMinutes);
  return {
    enabled: typeof stored.enabled === 'boolean' ? stored.enabled : true,
    intervalMinutes: intervalMinutes > 0 ? intervalMinutes : DEFAULT_INTERVAL_MINUTES,
    sites: Array.isArray(stored.sites) ? stored.sites : [],
  };
}

async function saveSettings(settings) {
  await chrome.storage.local.set({ [STORAGE_KEY]: settings });
}

// 搜索出该域名下的所有历史记录并逐条删除，返回删除的条数
async function deleteHistoryForDomain(domain) {
  const items = await chrome.history.search({
    text: domain,
    startTime: 0,
    maxResults: SEARCH_MAX_RESULTS,
  });

  const urls = items.filter((item) => urlsHostMatch(item.url, domain)).map((item) => item.url);
  for (const url of urls) {
    try {
      await chrome.history.deleteUrl({ url });
    } catch {
      // 单条删除失败不影响其余记录
    }
  }
  return urls.length;
}

let ticking = false;

/**
 * 执行清理。
 * @param {{ force?: boolean, domain?: string }} options
 *   force 为 true 时忽略时间间隔（用于手动清理）；
 *   domain 指定时只处理该站点（且不受站点开关限制）。
 */
async function runCleanup({ force = false, domain = null } = {}) {
  if (ticking) return { ok: false, error: 'busy', cleaned: 0 };
  ticking = true;

  try {
    const settings = await loadSettings();
    if (!settings.enabled && !force) return { ok: true, cleaned: 0 };

    const now = Date.now();
    const intervalMs = settings.intervalMinutes * 60 * 1000;
    let cleaned = 0;
    const sites = [];

    for (const site of settings.sites) {
      // 手动指定域名时只处理它；自动清理时只处理已启用的站点
      const isTarget = domain ? site.domain === domain : site.enabled;
      if (!isTarget) {
        sites.push(site);
        continue;
      }

      const lastCleanedAt = site.lastCleanedAt || 0;
      if (!force && lastCleanedAt && now - lastCleanedAt < intervalMs) {
        sites.push(site);
        continue;
      }

      const count = await deleteHistoryForDomain(site.domain);
      cleaned += count;
      sites.push({
        ...site,
        lastCleanedAt: now,
        clearedCount: (site.clearedCount || 0) + count,
      });
    }

    await saveSettings({ ...settings, sites });
    return { ok: true, cleaned };
  } catch (error) {
    return { ok: false, error: String(error), cleaned: 0 };
  } finally {
    ticking = false;
  }
}

chrome.runtime.onInstalled.addListener(() => {
  ensureAlarm();
  runCleanup({ force: true });
});

chrome.runtime.onStartup.addListener(() => {
  ensureAlarm();
  runCleanup();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM_NAME) runCleanup();
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === 'CLEAN_ALL') {
    runCleanup({ force: true }).then(sendResponse);
    return true;
  }
  if (message?.type === 'CLEAN_SITE' && message.domain) {
    runCleanup({ force: true, domain: message.domain }).then(sendResponse);
    return true;
  }
  return false;
});

// Service Worker 被唤醒时兜底确认定时器存在
ensureAlarm();
