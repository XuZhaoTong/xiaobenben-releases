# 小本本归档记录

归档日期：2026-10-10（Asia/Hong_Kong）。暂停维护，不设恢复日期。

## 保存位置

- GitHub：https://github.com/XuZhaoTong/xiaobenben-releases，main 分支。
- 本地完整工作目录：D:\project\xiaobenben，保留构建输出、商店资料、截图及交接记录。
- Git 工作目录：D:\project\xiaobenben\.publish\xiaobenben-releases。
- 当前桌面端版本：0.4.6。现有 Tauri/Rust、Game Bar、网站源码已在 main；早期 Go 实现也补入 main 留存。
- 仓库只有 main，无待合并分支或 PR。历史 tag 和七个 Release 的安装包、签名及更新清单保留。

## 下架方式

- Vercel 项目 xiaobenben 暂停，项目 ID：prj_917o2wEj7LC0pgDtYOTiMG0MpIIt。保留部署和域名配置。
- GitHub v0.4.0 至 v0.4.6 Release 转为草稿，不再公开提供安装包及更新下载。
- Microsoft Store 已于 2026-07-28 设置为不可用，已有用户可能仍可重新下载。
- GitHub 仓库归档为只读，Actions 维持关闭。已安装客户端及用户本地 notes.json 不受影响。

## 未实施的后续方向

曾讨论用 Pengu 插件获取选人及双方战绩、隐藏 PUUID 解析、上等马/下等马评分、特殊模式平衡 Buff 提示。上述功能未开发。

普通 Tauri 置顶窗口此前不能可靠覆盖实际游戏画面。恢复时先验证显示层，再决定采用已固定 Game Bar 的热键显示方案、Overwolf 或其他游戏 Overlay；不要把普通置顶窗口当作已验证方案。

## 恢复步骤

1. 在 GitHub 取消仓库归档，从 main 创建开发分支。
2. 保留用户本地数据，按 README 配置 Rust/Tauri、Node.js 和 UWP 构建环境。
3. updater 私钥、证书和用户记录未进入仓库；正式发版仍需本机配置。
4. 完成功能和真机验证后，再恢复所需 Release，并取消 Vercel 项目暂停。
5. 不要自动恢复 Microsoft Store 上架；目前下载渠道为 GitHub Releases。
