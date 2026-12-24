<div align="center">

<img src="./docs/images/banner.jpg" alt="页间 · 小说阅读器" width="100%" />

# 页间 · YeJian Reader

**轻量、离线可用、基于个人 GitHub 私有仓库的多端多读者小说阅读器**

[![Zero Dependencies](https://img.shields.io/badge/依赖-零构建%20%7C%20原生%20JS-476b5c?style=flat-square)](#代码结构)
[![Formats](https://img.shields.io/badge/格式-TXT%20%7C%20Markdown%20%7C%20EPUB-659672?style=flat-square)](#核心特性)
[![PWA Ready](https://img.shields.io/badge/PWA-支持离线安装-5b806d?style=flat-square)](#安装为应用)
[![Sync](https://img.shields.io/badge/同步-GitHub%20私有仓库-3b6a4b?style=flat-square)](#多端同步与多读者架构)

[📖 详细使用教程](./docs/GUIDE.md) · [🚀 快速开始](#快速开始) · [☁️ GitHub 同步配置](./docs/GUIDE.md#二配置-github-私有仓库同步) · [🧩 代码结构](#代码结构)

</div>

---

## 简介

**页间**是一款纯静态前端网页小说阅读器，无需后端服务器、无需数据库。所有书籍、进度、书签、排版偏好与每日阅读足迹均保存在**本地浏览器**以及**你自己的 GitHub 私有仓库**中——不同用户彼此完全物理隔离，适合个人跨设备阅读，也适合家人或好友共用同一私有书库。

---

## 核心特性

| 模块 | 功能亮点 |
| --- | --- |
| **多格式阅读** | 支持 `TXT`、`Markdown`、`EPUB` 本地导入；自动识别 UTF-8 / UTF-16 / GB18030 编码并智能分章 |
| **沉浸排版** | 纸白 / 暖纸 / 夜间三种主题；支持字号、行高、页宽、字体、首行缩进、简繁转换及沉浸模式 |
| **便捷交互** | 触屏 / 滚轮边界二次滑动切章；目录抽屉、全书搜索、书签与划线高亮、金句书摘图导出、正文净化正则规则、摸鱼伪装快捷键 |
| **阅读足迹** | 自动记录每日真实阅读时长，生成 26 周阅读热力图、连续阅读天数与年度统计，并随读者档案跨设备同步 |
| **动态多读者** | 网页端自由新建、切换、重命名、删除读者档案；每位读者独立保存阅读进度、书签、偏好和足迹 |
| **GitHub 私有云同步** | 书籍与每位读者分分支存储、SHA-256 增量核对、按需下载正文；支持**一键导出/导入配置文件**，新设备秒级接入 |
| **番茄抓取对接** | 可选对接自建 GitHub Actions 抓取仓库，支持网页端按书号/链接/书名派发抓取与一键追更 |
| **离线 PWA** | 支持安装为桌面/手机独立应用，已下载到本地的书籍断网亦可流畅阅读与保存进度 |

---

## 多端同步与多读者架构

<p align="center">
  <img src="./docs/images/sync-overview.jpg" alt="多端同步与多读者书库架构" width="92%" />
</p>

```mermaid
flowchart LR
  subgraph Devices["多端设备（电脑 / 手机 / 平板）"]
    A["浏览器 A<br/>IndexedDB + localStorage"]
    B["浏览器 B<br/>导入配置文件一键接入"]
  end

  subgraph Repo["你的 GitHub 私有仓库（数据完全归你所有）"]
    M["sync-books 分支<br/>library-manifest.json<br/>readers-index.json<br/>books/*"]
    R1["sync-reader-1 分支<br/>读者 1 进度 / 书签 / 足迹"]
    R2["sync-reader-2 分支<br/>读者 2 进度 / 书签 / 足迹"]
  end

  A <-->|"Fine-grained PAT"| M
  B <-->|"Fine-grained PAT"| M
  A <--> R1
  B <--> R2
```

- **数据隔离**：网页本身无中心后端，每人填写自己的 GitHub 私有仓库与访问令牌，数据仅在你的浏览器与私有仓库之间直连传输。
- **分分支防冲突**：书库清单、书籍正文与读者目录存在 `sync-books` 分支；每位读者的数据单独存放在 `sync-reader-<id>` 分支的 `sync/readers/<id>.json`。
- **新设备极简接入**：在已配置好的设备导出 `yejian-github-config.json`，发送给新设备直接导入，即可自动填入仓库配置、连接同步并切换到对应读者。

---

## 快速开始

### 方式一：直接访问在线页面（推荐）

打开已部署的 GitHub Pages 地址即可立即使用（详细图文步骤见 [📖 详细使用教程](./docs/GUIDE.md)）：

1. **新建 GitHub 私有仓库**（勾选 `Add a README file` 初始化 `main` 分支）并创建仅授权该仓库的 Fine-grained Token。
2. 点击右上角 **「同步 / 设置 → GitHub 配置」**，填入仓库名、分支与访问令牌，点击 **「连接并同步」**。
3. 在 **「读者档案」** 中把默认读者改为自己的名字，或新建更多读者。
4. 点击 **「导入书籍」** 上传 `TXT` / `MD` / `EPUB`，开始阅读。

### 方式二：本地运行

项目零构建、零依赖，直接用任意静态文件服务器启动即可：

```powershell
python -m http.server 8000
```

浏览器访问 <http://localhost:8000>。

---

## 安装为应用（PWA）

通过 HTTPS（或 `localhost`）访问时，可在 Chrome / Edge / Safari 中将页面安装到桌面或手机主屏幕：

- **桌面端（Edge / Chrome）**：点击地址栏右侧「安装」图标，或菜单选择「应用 → 将此站点安装为应用」。
- **iOS（Safari）**：点击底部「分享」按钮 → 「添加到主屏幕」。
- **Android（Chrome / Edge）**：点击右上角菜单 → 「添加到主屏幕 / 安装应用」。

首次打开联网缓存完成后，**「我的书架」**中已下载的书籍可完全离线阅读并记录进度与阅读足迹，联网后自动静默同步。

---

## 安全与隐私说明

- **最小权限原则**：建议使用 GitHub Fine-grained Personal Access Token，仅勾选你的单个私有数据仓库，权限仅开 `Contents: Read and write`（若需触发番茄抓取 Actions，额外勾选抓取仓库的 `Actions: Read and write`）。
- **配置文件保管**：导出的 `yejian-github-config.json` 含明文访问令牌，仅限私人设备间传输，**切勿公开分享或提交到公开仓库**。
- **同仓库读者边界**：共用同一个私有仓库的多位读者共享同一访问令牌，彼此可切换档案或管理共享书库，无独立密码隔离；请仅与信任的人共用同一数据仓库。
- **来源安全**：由于访问令牌保存在浏览器 `localStorage`，请仅导入可信来源的 `EPUB` 文件。

---

## 代码结构

项目采用原生 JavaScript 模块（挂载在 `window.YeJian` 命名空间），无构建步骤。`index.html` 按顺序加载脚本，`app.js` 装配状态与事件。

| 文件 | 职责 |
| --- | --- |
| `app.js` | 应用入口、全局状态、读者增删改切、配置文件导出导入及事件绑定 |
| `js/model.js` | 书籍/读者/阅读足迹数据模型、合并规则、TXT 分章、备份编解码与 SHA-256 哈希 |
| `js/storage.js` | IndexedDB（`books` / `bookContents` 分表存储）与 localStorage 持久化 |
| `js/profiles.js` | 读者进度、书签、置顶、阅读足迹读写与旧数据迁移 |
| `js/ui.js` | 书架、云端目录（按导入时间倒序）、动态读者列表与设置弹窗渲染 |
| `js/reader.js` | 阅读器统一调度、主题/字号/排版控制、边界手势切章与生命周期管理 |
| `js/reader-text.js` | TXT / Markdown 正文渲染、章节导航与滚动位置恢复 |
| `js/reader-epub.js` | 基于 `epub.js` 的 EPUB 解析、目录与 CFI 定位 |
| `js/reader-drawer.js` | 目录、全书搜索、书签与正文净化规则抽屉 |
| `js/heatmap.js` | 真实时间戳阅读计时器、跨午夜切分与 26 周阅读足迹热力图 |
| `js/quote-card.js` | 选中段落生成书摘金句图片 |
| `js/boss-key.js` | 摸鱼伪装快捷键与伪装工作文档页面 |
| `js/text-tools.js` | 简繁转换与正则正文净化过滤 |
| `js/github.js` | GitHub Contents / Refs / Actions REST API 封装 |
| `js/sync-model.js` | 书库同步计划、读者索引合并、墓碑与变更判定的纯函数层 |
| `js/sync.js` | 多端同步执行器、跨标签页锁、冲突重试、旧分支自动兼容与番茄抓取调度 |
| `js/library.js` | 书籍导入、编辑、移出本机与全量 JSON 备份导入导出 |
| `sw.js` | PWA Service Worker 离线缓存 |

> **开发提示**：新增或修改静态资源时，请同步更新 `index.html` 中的 `?v=` 版本号与 `sw.js` 中的 `CACHE_NAME` 和 `APP_FILES`，以刷新离线缓存。

---

## 开源参考与第三方库

- [epub.js](https://github.com/futurepress/epub.js) / [JSZip](https://github.com/Stuk/jszip)：保存在 `vendor/` 目录（含对应许可证），仅打开 EPUB 时按需执行。
- 界面与交互灵感参考：[wallfacer-web/novel_reader_for-Chinese](https://github.com/wallfacer-web/novel_reader_for-Chinese)、[MrXnneHang/English-Novel-WebReader](https://github.com/MrXnneHang/English-Novel-WebReader)。
