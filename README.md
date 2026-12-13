# HIDME

> 指定网站，不留浏览痕迹。

HIDME（Hide Me）是一个 Chrome 扩展（Manifest V3）：把你不想被记录的网站加入列表，它会在后台周期性删除这些站点在本机的**浏览历史记录**，其他网站的历史不受影响。

一次性设定，此后按站点选择性遗忘——不需要每次开无痕窗口。

## 功能

- **站点管理**：输入域名即可添加，自动规范化（`https://www.Example.com/path` → `example.com`），非法输入与重复添加有提示
- **子域名覆盖**：配置 `example.com` 时，`www.example.com`、`m.example.com` 一并清理，`notexample.com` 不受影响
- **自动清理**：频率可选 1 / 5 / 15 / 30 / 60 分钟（默认 5 分钟），后台按站点间隔循环执行
- **手动清理**：一键清理全部站点，或对单个站点单独清理
- **灵活开关**：总开关暂停全部自动清理；每个站点也有独立开关
- **本地统计**：显示每个站点上次清理时间与累计清理条数
- **纯本地运行**：无网络请求、无埋点、无账号，配置只存在 `chrome.storage.local`

## 安装

1. 下载或克隆本仓库：

   ```bash
   git clone https://github.com/WoodyQWQ/HIDME.git
   ```

2. Chrome 打开 `chrome://extensions/`，开启右上角「开发者模式」
3. 点击「加载已解压的扩展程序」，选择仓库根目录（含 `manifest.json` 的那一层）
4. 点击工具栏中的 HIDME 图标开始使用

## 使用

1. 在输入框填写想遗忘的域名，回车或点「添加」
2. 需要时调整清理频率，或用列表中的「清理」按钮手动清理单个站点
3. 打开 `chrome://history/` 搜索该域名，验证记录已按周期消失

## 隐私与边界

- 仅清除**浏览历史记录**，不影响 Cookie、缓存、登录态
- 不隐藏网络层痕迹：代理、ISP、公司网络、网站服务端日志均不受影响
- 不清理下载记录、搜索联想词、书签
- 删除不可逆；若开启了 Chrome 账号同步，删除也可能同步到其他设备
- 不是无痕模式的替代品，不提供取证级隐私保护

## 权限说明

| 权限 | 用途 |
| --- | --- |
| `history` | 查询并删除用户指定站点的浏览历史 |
| `storage` | 保存站点列表、清理频率与统计 |
| `alarms` | 周期性唤醒后台执行清理 |

不申请 `tabs` 与任何 host 权限。

## 技术实现

```
popup.html / popup.js ── chrome.storage.local（配置与统计）
        │  消息 CLEAN_ALL / CLEAN_SITE
        ▼
background.js（Service Worker）
        │  chrome.alarms（每分钟心跳）
        │  chrome.history.search → 域名过滤 → deleteUrl
        ▼
     浏览器历史数据库
```

| 文件 | 职责 |
| --- | --- |
| [manifest.json](manifest.json) | MV3 配置、权限声明、后台与弹窗入口 |
| [lib.js](lib.js) | 域名规范化与域名匹配（前后台共用） |
| [background.js](background.js) | 定时检查、清理执行、消息处理、统计写回 |
| [popup.html](popup.html) / [popup.css](popup.css) / [popup.js](popup.js) | 站点管理、开关、手动清理、状态展示 |

几个关键取舍：

- 用 `chrome.alarms` 而非 `setTimeout`，因为 Service Worker 会休眠，定时器不可靠
- 心跳固定 1 分钟，站点间隔在心跳内自行判断，避免频繁重建闹钟
- 历史 API 不支持按域名删除，因此用 `history.search` 拉取候选 + `urlsHostMatch` 精确过滤 + `deleteUrl` 逐条删除；`deleteRange` 会误删其他站点
- 清理任务带运行标记，并发触发直接返回 `busy`

完整的产品需求、状态设计、验收标准与版本规划见 [PRODUCT.md](PRODUCT.md)。

## 环境要求

Chrome 109+（MV3 + 模块化 Service Worker）。无构建步骤，源码即产物。

## 版本规划

| 版本 | 范围 |
| --- | --- |
| v1.0 | 站点管理、自动/手动清理、频率设置、本地统计 |
| v1.1 | 站点分组、临时暂停、配置导入导出 |
| v1.2 | 访问后延迟清理、清理前预览命中条数 |
| v2.0 | 可选清理 Cookie / localStorage（需新增 host 权限） |

## 免责声明

本扩展用于管理个人浏览器历史记录。请勿用于规避审计、隐瞒违规行为等场景；因删除历史造成的记录丢失由使用者自行承担。
