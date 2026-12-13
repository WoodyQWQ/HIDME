// 域名处理相关的公共工具，popup 与 background 共用

/**
 * 把用户输入整理成规范域名。
 * 支持 "example.com"、"https://www.example.com/path"、"m.example.com" 等写法。
 * 返回空字符串表示输入不合法。
 */
export function normalizeDomain(input) {
  if (!input) return '';
  let raw = String(input).trim().toLowerCase();
  if (!raw) return '';
  if (!/^[a-z][a-z0-9+.-]*:\/\//.test(raw)) raw = 'https://' + raw;

  let host = '';
  try {
    host = new URL(raw).hostname;
  } catch {
    return '';
  }

  host = host.replace(/^www\./, '').replace(/\.$/, '');
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(host)) return '';
  return host;
}

/**
 * 判断一条历史记录的 URL 是否属于某个域名（包含其子域名）。
 */
export function urlsHostMatch(url, domain) {
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/^www\./, '').replace(/\.$/, '');
    return host === domain || host.endsWith('.' + domain);
  } catch {
    return false;
  }
}
