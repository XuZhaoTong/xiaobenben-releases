$ErrorActionPreference = "Stop"

$state = @{
  gameId = "sample-gamebar-validation"
  gameTime = "自定义验证局 · 9 人"
  status = "样例数据：用于验证 Win+G 小本本面板。"
  hitCount = 4
  totalPlayers = 9
  players = @(
    @{
      name = "示例玩家甲"
      tag = "#10001"
      riotId = "示例玩家甲#10001"
      champion = "Talon"
      avatarSource = "ms-appx:///Assets/Champions/Talon.png"
      team = "ally"
      teamLabel = "我方"
      likes = 2
      dislikes = 3
      historyCount = 10
      latestText = "团战沟通舒服，但前期容易独。"
      history = @(
        @{ rating = -1; label = "拉"; gameLabel = "对局 1783521600000"; text = "资源团不来，容易把队友心态带歪。" },
        @{ rating = -1; label = "拉"; gameLabel = "对局 1783262400000"; text = "补位也认真，残局处理不错。" },
        @{ rating = -1; label = "拉"; gameLabel = "对局 1782916800000"; text = "前期有点独，没跟第一波团，后面可以再观察。" },
        @{ rating = -1; label = "拉"; gameLabel = "对局 1782830400000"; text = "沟通正常，但容易反复点信号。" },
        @{ rating = 1; label = "夯"; gameLabel = "对局 1782744000000"; text = "这局开团很稳。" },
        @{ rating = -1; label = "拉"; gameLabel = "对局 1782657600000"; text = "劣势局心态一般。" },
        @{ rating = -1; label = "拉"; gameLabel = "对局 1782571200000"; text = "视野做得少。" },
        @{ rating = 1; label = "夯"; gameLabel = "对局 1782484800000"; text = "愿意让资源，配合不错。" },
        @{ rating = -1; label = "拉"; gameLabel = "对局 1782398400000"; text = "打字太多。" },
        @{ rating = -1; label = "拉"; gameLabel = "手动添加"; text = "样例里的第 10 条长历史，测试滚动区域。" }
      )
    },
    @{
      name = "示例玩家乙"
      tag = "#10002"
      riotId = "示例玩家乙#10002"
      champion = "Jinx"
      avatarSource = "ms-appx:///Assets/Champions/Jinx.png"
      team = "ally"
      teamLabel = "我方"
      likes = 1
      dislikes = 1
      historyCount = 1
      latestText = "容易上头。"
      history = @(
        @{ rating = -1; label = "拉"; gameLabel = "对局 1783521600000"; text = "没有写评价。" }
      )
    },
    @{
      name = "SamplePlayerC"
      tag = "#10003"
      riotId = "SamplePlayerC#10003"
      champion = "Riven"
      avatarSource = "ms-appx:///Assets/Champions/Riven.png"
      team = "enemy"
      teamLabel = "敌方"
      likes = 0
      dislikes = 2
      historyCount = 2
      latestText = "对线压迫感强。"
      history = @(
        @{ rating = -1; label = "拉"; gameLabel = "对局 1783435200000"; text = "对线很凶，别硬碰。" },
        @{ rating = -1; label = "拉"; gameLabel = "对局 1783348800000"; text = "团战切后排很准。" }
      )
    },
    @{
      name = "示例玩家丁"
      tag = "#10004"
      riotId = "示例玩家丁#10004"
      champion = "Senna"
      avatarSource = "ms-appx:///Assets/Champions/Senna.png"
      team = "enemy"
      teamLabel = "敌方"
      likes = 2
      dislikes = 0
      historyCount = 1
      latestText = "这人还行。"
      history = @(
        @{ rating = 1; label = "夯"; gameLabel = "手动添加"; text = "补位不摆。" }
      )
    }
  )
}

for ($i = 5; $i -le 9; $i++) {
  $champions = @("Ahri", "LeeSin", "Lux", "Thresh", "Teemo")
  $champion = $champions[$i - 5]
  $state.players += @{
    name = "样例玩家$i"
    tag = "#10$i$i$i"
    riotId = "样例玩家$i#10$i$i$i"
    champion = $champion
    avatarSource = "ms-appx:///Assets/Champions/$champion.png"
    team = if ($i -le 6) { "ally" } else { "enemy" }
    teamLabel = if ($i -le 6) { "我方" } else { "敌方" }
    likes = 0
    dislikes = 0
    historyCount = 0
    latestText = ""
    history = @()
  }
}

$json = $state | ConvertTo-Json -Depth 8
$paths = New-Object System.Collections.Generic.List[string]
$paths.Add((Join-Path $env:LOCALAPPDATA "小本本\gamebar-state.json"))
$packages = Join-Path $env:LOCALAPPDATA "Packages"
if (Test-Path $packages) {
  Get-ChildItem -Path $packages -Directory -Filter "XiaoBenBen.GameBarWidget_*" | ForEach-Object {
    $paths.Add((Join-Path $_.FullName "LocalState\gamebar-state.json"))
  }
}

foreach ($path in $paths) {
  $parent = Split-Path -Parent $path
  if (!(Test-Path $parent)) {
    New-Item -ItemType Directory -Path $parent | Out-Null
  }
  Set-Content -Path $path -Value $json -Encoding UTF8
  Write-Host "Wrote $path"
}
