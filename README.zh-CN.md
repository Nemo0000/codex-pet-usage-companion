# Codex 宠物与额度助手

<p align="center">
  <strong>在一个轻量 Windows 托盘面板中更换 Codex 宠物并查看额度。</strong><br />
  <sub>本地优先 · 注重隐私 · 支持简体中文和 English</sub>
</p>

<p align="center">
  <a href="https://github.com/Nemo0000/codex-pet-usage-companion/releases"><img alt="最新版本" src="https://img.shields.io/github/v/release/Nemo0000/codex-pet-usage-companion?display_name=tag&sort=semver"></a>
  <a href="https://github.com/Nemo0000/codex-pet-usage-companion/releases"><img alt="总下载量" src="https://img.shields.io/github/downloads/Nemo0000/codex-pet-usage-companion/total"></a>
  <a href="https://github.com/Nemo0000/codex-pet-usage-companion/stargazers"><img alt="GitHub Stars" src="https://img.shields.io/github/stars/Nemo0000/codex-pet-usage-companion"></a>
  <a href="https://github.com/Nemo0000/codex-pet-usage-companion/actions/workflows/ci.yml"><img alt="持续集成" src="https://github.com/Nemo0000/codex-pet-usage-companion/actions/workflows/ci.yml/badge.svg"></a>
  <a href="https://opensource.org/licenses/MIT"><img alt="MIT 许可证" src="https://img.shields.io/badge/License-MIT-yellow.svg"></a>
</p>

<p align="center">
  <a href="https://github.com/Nemo0000/codex-pet-usage-companion/releases"><strong>下载最新 Windows 安装包</strong></a>
  · <a href="README.md">English</a>
  · <a href="docs/GETTING-STARTED.zh-CN.md">开始使用</a>
</p>

Codex 宠物与额度助手是一个独立的 Windows 托盘应用，提供两个核心功能：浏览并安装社区宠物，以及查看 ChatGPT-backed Codex 额度和重置时间。

> 本项目是独立开源项目，不是 OpenAI 官方产品。

## 核心功能

- 查看当前额度窗口的剩余百分比和重置倒计时。
- 手动或按 1、5、15 分钟自动刷新额度。
- 额度低于 20% 时显示面板提醒，并尝试发送 Windows 系统通知。
- 只读显示重置卡数量，明确区分 0、暂不支持和读取失败。
- 在本机记录最近 24 小时或 7 天的额度趋势，并可随时关闭或清除。
- 检测到额度周期完成或明显恢复时，可发送 Windows 系统通知。
- 从主页打开 Petdex 社区图库，搜索、安装和卸载宠物。
- 在“全部、已安装、收藏”视图之间切换，并查看作者、许可证、来源和版本详情。
- 从本地 ZIP 或文件夹导入兼容 Codex 的宠物，导入前校验路径、大小、图片和精灵图网格。
- 检测 Petdex 宠物更新，并从可信来源修复已安装的宠物包。
- 提供“宠物创作工坊”，可逐行逐帧预览动画、检查透明帧和贴边风险、编辑作者与许可证信息，并导出宠物 ZIP 或 v1/v2 创作者模板。
- 支持“仅安装”和“安装并使用”两种宠物流程。
- 在 Windows 上尝试自动启动官方桌面端并进入 Settings > Pets。
- 支持浅色、深色、跟随系统、紧凑模式、开机启动和始终置顶。
- 支持简体中文和 English。
- 启动后自动检查签名更新，展示更新说明，经用户确认后自动下载并安装。

## 截图

### 额度查看与本地趋势

![包含重置卡和本地历史的额度查看面板](docs/screenshots/usage-home-en.png)

### 宠物社区图库

![Petdex 宠物图库](docs/screenshots/petdex-gallery-real-en.png)

## 快速开始

1. 从 [GitHub Releases](https://github.com/Nemo0000/codex-pet-usage-companion/releases) 下载 Windows x64 安装包。
2. 安装并启动应用，应用会驻留在系统托盘中。
3. 如果没有额度数据，点击“重新连接”并完成官方浏览器登录流程。
4. 点击主页或标题栏的“更换宠物”进入 Petdex 社区图库；即使额度账户尚未连接也可以使用宠物功能。
5. 选择“仅安装”或“安装并使用”；也可以在“已安装”页导入本地 ZIP/文件夹。
6. 在“创作工坊”中选择已安装宠物，逐帧检查动画、编辑元数据并导出可分享的 Codex 宠物 ZIP 包；也可以导出空白 v1/v2 创作者模板。

从 v0.8.1 开始，应用会在启动后及每 6 小时检查一次 GitHub Releases。可以在“设置 > 应用更新”中关闭自动检查或手动检查，也可以使用托盘菜单的“Check for updates”。发现新版后会先展示版本和更新说明，只有确认后才下载，并在安装前校验更新签名。v0.8.0 及更早版本需要手动安装 v0.8.1 一次。

## 隐私边界

应用只通过本地 `codex app-server` 读取额度，不读取浏览器 Cookie，不保存访问令牌，也不上传用量数据。额度历史最多每 5 分钟采样一次、最多保留 7 天，只包含百分比和重置时间等必要字段，可在“设置 > 数据与隐私”中关闭或清除。宠物包只写入 `.codex/pets/<pet-id>`，不会修改官方客户端文件。本地导入记录的来源、公开署名、安装时间和精灵图校验值只保存在宠物目录，不包含账户或额度数据。

## 文档与反馈

- [简体中文使用教程](docs/GETTING-STARTED.zh-CN.md)
- [English getting started](docs/GETTING-STARTED.md)
- [提交 Bug 或建议](https://github.com/Nemo0000/codex-pet-usage-companion/issues)
- [贡献代码和文档](CONTRIBUTING.md)
- [发布与自动更新说明（English）](docs/RELEASING.md)

## 许可证

本项目使用 [MIT License](LICENSE)。
