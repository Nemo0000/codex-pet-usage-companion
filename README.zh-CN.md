# Codex 宠物与额度助手

<p align="center">
  <strong>在一个轻量 Windows 托盘面板中更换 Codex 宠物并查看额度。</strong><br />
  <sub>本地优先 · 注重隐私 · 支持简体中文、English 和 日本語</sub>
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

- **额度一眼可见。** 查看 Codex 额度窗口、重置倒计时和只读重置卡数量；低额度时提醒；在本机保留 24 小时或 7 天趋势。后续刷新失败时，最后一次结果仍可查看，并会明确标记为过期数据。
- **社区宠物库。** 在应用内浏览 Petdex 宠物，搜索、筛选、查看署名，完成安装、修复、卸载或切换。宠物库提供“全部、已安装、收藏”视图，也可安全导入兼容的本地 ZIP 或文件夹包。
- **宠物创作工坊。** 逐行逐帧检查已安装宠物的动画，提示透明帧和贴边风险，编辑作者与许可证信息，并导出可分享的宠物包。还可导出 v1/v2 创作者模板，方便在绘图工具中制作自定义宠物后再导入。
- **本地备份与导出。** 创建带恢复预览的版本化设置备份；将本地额度趋势导出为 CSV 或 JSON；生成隐私安全的诊断报告。除非主动分享，这些文件始终保留在本机。
- **本地优先且持续维护。** 支持简体中文、English 和 日本語；应用内更新经过签名验证，先展示更新说明，再由用户确认安装。认证和额度数据始终通过官方本地 Codex App Server 流程处理。

## 截图

### 额度查看与本地趋势

<p align="center">
  <img src="docs/screenshots/usage-home-en.png" alt="包含重置卡和本地历史的额度查看面板" width="360">
</p>

### 宠物社区图库

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/petdex-gallery-real-en.png" alt="带安装操作的 Petdex 社区宠物库" width="360"></td>
    <td align="center"><img src="docs/screenshots/petdex-gallery-real-page-en.png" alt="带修复和卸载操作的已安装宠物管理界面" width="360"></td>
  </tr>
</table>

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
