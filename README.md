# 小本本 / XiaoBenBen

小本本是一个 Windows 本地《英雄联盟》玩家记录工具。它自动记录真人对局中的其他玩家，让你留下私人夯、拉与文字评价；再次遇到记录过的人时，可以通过 Windows 提醒和 `Win+G` 回看以前的相遇。

项目于 2026-10-10 暂停维护并下架。官网已暂停，安装包版本改为草稿保存，源码保留在 main 分支并归档。恢复开发说明见 [ARCHIVE.md](ARCHIVE.md)。

## 特点

- 玩家记录、评价与对局时间只保存在本机。
- 不需要 Riot API key，不读取 WeGame/QQ 登录票据。
- 不读游戏内存，不注入游戏，不 Hook DirectX。
- 人机局整局排除；缺少稳定 Riot ID 的匿名玩家不会被误评价或误匹配。
- Xbox Game Bar 小组件可通过 `Win+G` 查看本局名单、夯拉统计与历史评价。

## 项目结构

- `frontend/`：Tauri 桌面端界面。
- `src-tauri/`：Rust 后端、托盘、通知、数据存储与自动更新。
- `gamebar-widget/`：Xbox Game Bar UWP 小组件。
- `site/`：多语言官网内容与样式。
- `scripts/`：本地构建、测试、截图、网站生成和 Release 准备脚本。

## 本地开发

需要 Rust、Tauri CLI、Node.js，以及构建 Game Bar 小组件所需的 Visual Studio UWP workload。

```powershell
cd src-tauri
cargo test --locked --lib
cargo tauri dev
```

生成和验证官网：

```powershell
pnpm install --frozen-lockfile
pnpm site:build
pnpm site:verify
```

## 本地发版

项目不使用 GitHub Actions 构建。正式安装包在维护者电脑本地构建、签名并通过 `gh release create` 或 `gh release upload` 上传到 GitHub Release。

```powershell
.\scripts\prepare-gamebar-installer-resources.ps1
.\scripts\build-signed-release.ps1
.\scripts\prepare-updater-release.ps1 -Version 0.4.6
.\scripts\publish-github-release.ps1 -Version 0.4.6 -ValidateOnly
.\scripts\publish-github-release.ps1 -Version 0.4.6
```

Updater 私钥不在仓库中。未使用商业代码签名证书，因此 Windows SmartScreen 仍可能显示未知应用提示。

## 数据与更新

- 数据路径：`%APPDATA%\小本本\notes.json`
- 更新来源：GitHub Releases
- 当前版本：`v0.4.6`

应用会在后台下载并验签更新，准备完成后显示“重启更新”；只有用户点击后才安装并启动新版。

## 许可

小本本的原创源代码采用 [MIT + No Capture License（MITNC-1.1）](LICENSE)。该许可允许符合条件的用户商用，对特定 AI 机构的使用设有限制。此前按 [MIT 许可](https://github.com/XuZhaoTong/xiaobenben-releases/blob/4f22d770cc972cba010f9b0413ca796fd1439804/LICENSE) 发布的版本仍适用原条款。

游戏名称、英雄图像及其他第三方素材归各自权利人所有，不在上述授权范围内。详见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
