(function initI18n() {
  const base = {
    appName: "XiaoBenBen", minimize: "Minimize", maximize: "Maximize", close: "Close",
    navPlayers: "Player records", navGames: "Match records", settings: "Settings",
    postgameLabel: "Post-game review", postgameHelp: "Open the post-game review window after each match.",
    notificationLabel: "Match reminder", notificationHelp: "Send a Windows notification only when the current match contains a player you recorded before.",
    language: "Language", softwareUpdate: "Software update", check: "Check", privacy: "Privacy and disclaimer",
    gamesTitle: "Match records", playersTitle: "Player records", subtitle: "Keep local notes about players you meet and recognize them next time.",
    searchPlaceholder: "Search player name / ID", addRecord: "Add record", historyGames: "Match history", recordedPlayers: "Recorded players",
    noRiotId: "No Riot ID", voteUp: "Good", voteDown: "Avoid", unrated: "Not rated", stats: "{up} Good · {down} Avoid",
    identityPending: "Riot ID is not available yet",
    identityHiddenTitle: "This player's Riot ID is hidden",
    identityHiddenBody: "The player cannot be identified reliably. After the match, copy the full Name#ID from WeGame and add the record manually.",
    identityManualAdd: "Add manually",
    unknownTime: "Unknown time", unknownMatch: "Unknown match", manualAdd: "Manually added", preview: "Preview",
    clipboardUnavailable: "Clipboard permission is unavailable", copyFailed: "Copy failed: {error}",
    gameCount: "{count} matches", noGames: "No match records yet. A real match is recorded automatically while the League Client is available.",
    rated: "{rated}/{total} rated", selectGame: "Select a match.", ally: "Allied team", enemy: "Enemy team", unknownPlayer: "Unknown player",
    copyRiotId: "Copy Riot ID", selectPlayerRate: "Select a player to review.", rating: "Review", commentPlaceholder: "Write a note about this encounter...",
    selectPlayer: "Select a player to review", history: "Previous notes", itemCount: "{count} notes", currentMatch: "Current match", noComment: "No text note.",
    selectVote: "Choose Good or Avoid first.", saveFailed: "Save failed: {error}", cancelFailed: "Cancel failed: {error}",
    playerCount: "{count} players", noPlayerRecords: "No player records yet.", selectPlayerShort: "Select a player.",
    editRecord: "Edit record", addRecordTitle: "Add record", nickname: "Name", cancel: "Cancel", saveChanges: "Save changes", saveRecord: "Save record", saving: "Saving...",
    local: "Local", nameRequired: "Enter a player name.", idInvalid: "The ID must contain 5 letters or digits.", sourceGame: "Match details", sourceManual: "Manually added",
    matchAt: "Match {time}", jumped: "Opened the matching game.",
    updateRestart: "Restart to update", updateReady: "Ready", updatePrepare: "Prepare update", updateDownloading: "Downloading", updateCheck: "Check for updates",
    updateChecking: "Checking", updateRestarting: "Restarting", updateWait: "Please wait", updateRetry: "Retry", updateCurrent: "Up to date",
    openOverlayFailed: "Could not open review: {error}", settingsSaveFailed: "Could not save settings: {error}", refreshFailed: "Refresh failed: {error}",
    windowFailed: "Window action failed: {error}", bootFailed: "Startup failed: {error}", browserNoUpdate: "Updates cannot be installed in browser preview.",
    aboutTitle: "Privacy and disclaimer", aboutLocalTitle: "Data stays on this PC",
    aboutLocalBody: "XiaoBenBen needs no account and does not upload player records. It reads local League Client / Live Client APIs and stores Riot IDs, matches and your notes locally.",
    aboutRiotTitle: "Riot Games disclaimer",
    aboutRiotBody: "XiaoBenBen is not endorsed by Riot Games and does not reflect the views of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games and all associated properties are trademarks or registered trademarks of Riot Games, Inc.",
    aboutFull: "Full policy: xiaobenben.vercel.app/en/privacy.html",
  };

  const messages = {
    en: base,
    "zh-CN": {
      ...base, appName: "小本本", minimize: "最小化", maximize: "最大化", close: "关闭", navPlayers: "玩家记录", navGames: "对局记录", settings: "设置",
      postgameLabel: "赛后评价", postgameHelp: "每局结束后自动弹出本局评价窗口。", notificationLabel: "开局提醒", notificationHelp: "本局出现你记录过的玩家时发送 Windows 系统通知。",
      language: "语言", softwareUpdate: "软件更新", check: "检查", privacy: "隐私与免责声明", gamesTitle: "对局记录", playersTitle: "玩家记录", subtitle: "本地记录每一局遇到的人，下次碰到时提醒。",
      searchPlaceholder: "搜索玩家名字/ID", addRecord: "添加记录", historyGames: "历史对局", recordedPlayers: "已记录玩家", noRiotId: "无 Riot ID", voteUp: "夯", voteDown: "拉", unrated: "未评", stats: "{up}夯 · {down}拉",
      identityPending: "Riot ID 暂未公开，无法可靠记录",
      unknownTime: "未知时间", unknownMatch: "未知对局", manualAdd: "手动添加", preview: "预览", clipboardUnavailable: "当前窗口没有剪贴板权限", copyFailed: "复制失败：{error}",
      gameCount: "{count} 局", noGames: "还没有对局记录。进入真人对局后会自动记录。", rated: "{rated}/{total} 已评价", selectGame: "选择一局对局。", ally: "己方队伍", enemy: "敌方队伍", unknownPlayer: "未知玩家",
      copyRiotId: "复制昵称和ID", selectPlayerRate: "选择一个玩家后评价。", rating: "评价", commentPlaceholder: "写下这次遇到他的表现...", selectPlayer: "选择一个玩家评价", history: "历史评价", itemCount: "{count} 条", currentMatch: "本局", noComment: "没有写评价。",
      selectVote: "先选择夯或拉。", saveFailed: "保存失败：{error}", cancelFailed: "取消失败：{error}", playerCount: "{count} 人", noPlayerRecords: "还没有玩家记录。", selectPlayerShort: "选择一个玩家。",
      editRecord: "编辑记录", addRecordTitle: "添加记录", nickname: "昵称", cancel: "取消", saveChanges: "保存修改", saveRecord: "保存记录", saving: "保存中...", local: "本地", nameRequired: "先输入昵称。", idInvalid: "ID 需要是 5 位字母或数字。", sourceGame: "对局详情", sourceManual: "手动添加", matchAt: "对局 {time}", jumped: "已跳转到对应对局。",
      updateRestart: "重启并更新", updateReady: "已就绪", updatePrepare: "准备更新", updateDownloading: "下载中", updateCheck: "检查更新", updateChecking: "检查中", updateRestarting: "正在重启", updateWait: "请稍候", updateRetry: "重试", updateCurrent: "已是最新版本",
      openOverlayFailed: "打开浮层失败：{error}", settingsSaveFailed: "设置保存失败：{error}", refreshFailed: "刷新失败：{error}", windowFailed: "窗口操作失败：{error}", bootFailed: "启动失败：{error}", browserNoUpdate: "浏览器预览中不能安装更新",
      aboutTitle: "隐私与免责声明", aboutLocalTitle: "数据保存在本机", aboutLocalBody: "小本本不需要账号，不上传玩家记录。它只读取本机 League Client / Live Client 接口，并把 Riot ID、对局和评价保存在本机。", aboutRiotTitle: "Riot Games 免责声明", aboutRiotBody: "小本本并非 Riot Games 官方认可的产品，也不代表 Riot Games 或任何参与制作、管理 Riot Games 资产人员的观点。Riot Games 及其相关资产是 Riot Games, Inc. 的商标或注册商标。", aboutFull: "完整说明：xiaobenben.vercel.app/privacy.html",
    },
    "zh-TW": {
      ...base, appName: "小本本", minimize: "最小化", maximize: "最大化", close: "關閉", navPlayers: "玩家記錄", navGames: "對局記錄", settings: "設定", postgameLabel: "賽後評價", postgameHelp: "每局結束後開啟本局評價視窗。", notificationLabel: "開局提醒", notificationHelp: "本局出現記錄過的玩家時發送 Windows 通知。", language: "語言", softwareUpdate: "軟體更新", check: "檢查", privacy: "隱私與免責聲明", gamesTitle: "對局記錄", playersTitle: "玩家記錄", subtitle: "在本機記住遇過的玩家，下次相遇時提醒。", searchPlaceholder: "搜尋玩家名稱/ID", addRecord: "新增記錄", historyGames: "歷史對局", recordedPlayers: "已記錄玩家", noRiotId: "無 Riot ID", voteUp: "讚", voteDown: "踩", unrated: "未評", stats: "{up}讚 · {down}踩", unknownTime: "未知時間", unknownMatch: "未知對局", manualAdd: "手動新增", preview: "預覽", clipboardUnavailable: "無法使用剪貼簿", copyFailed: "複製失敗：{error}", gameCount: "{count} 局", noGames: "尚無對局記錄。進入真人對局後會自動記錄。", rated: "{rated}/{total} 已評價", selectGame: "選擇一場對局。", ally: "我方隊伍", enemy: "敵方隊伍", unknownPlayer: "未知玩家", copyRiotId: "複製 Riot ID", selectPlayerRate: "選擇一名玩家後評價。", rating: "評價", commentPlaceholder: "寫下這次相遇的表現...", selectPlayer: "選擇一名玩家評價", history: "歷史評價", itemCount: "{count} 筆", currentMatch: "本局", noComment: "沒有文字評價。", selectVote: "請先選擇讚或踩。", saveFailed: "儲存失敗：{error}", cancelFailed: "取消失敗：{error}", playerCount: "{count} 人", noPlayerRecords: "尚無玩家記錄。", selectPlayerShort: "選擇一名玩家。", editRecord: "編輯記錄", addRecordTitle: "新增記錄", nickname: "暱稱", cancel: "取消", saveChanges: "儲存修改", saveRecord: "儲存記錄", local: "本機", nameRequired: "請輸入暱稱。", idInvalid: "ID 必須是 5 位英數字。", sourceGame: "對局詳情", sourceManual: "手動新增", matchAt: "對局 {time}", jumped: "已開啟對應對局。", updateRestart: "重新啟動更新", updateReady: "已就緒", updatePrepare: "準備更新", updateDownloading: "下載中", updateCheck: "檢查更新", updateChecking: "檢查中", updateRestarting: "重新啟動中", updateWait: "請稍候", updateRetry: "重試", openOverlayFailed: "無法開啟評價：{error}", settingsSaveFailed: "設定儲存失敗：{error}", refreshFailed: "重新整理失敗：{error}", windowFailed: "視窗操作失敗：{error}", bootFailed: "啟動失敗：{error}", aboutTitle: "隱私與免責聲明", aboutLocalTitle: "資料留在本機", aboutLocalBody: "小本本不需要帳號，也不上傳玩家記錄。Riot ID、對局與評價只儲存在本機。", aboutRiotTitle: "Riot Games 免責聲明", aboutRiotBody: "小本本未獲 Riot Games 認可，亦不代表 Riot Games 的觀點。相關商標屬 Riot Games, Inc.。", aboutFull: "完整說明：xiaobenben.vercel.app/zh-tw/privacy.html",
    },
    "ko-KR": {
      ...base, minimize: "최소화", maximize: "최대화", close: "닫기", navPlayers: "플레이어 기록", navGames: "경기 기록", settings: "설정", postgameLabel: "경기 후 평가", postgameHelp: "경기 종료 후 평가 창을 엽니다.", notificationLabel: "경기 알림", notificationHelp: "기록한 플레이어가 현재 경기에 있을 때만 Windows 알림을 보냅니다.", language: "언어", softwareUpdate: "소프트웨어 업데이트", check: "확인", privacy: "개인정보 및 면책", gamesTitle: "경기 기록", playersTitle: "플레이어 기록", subtitle: "만난 플레이어를 PC에 기록하고 다음에 다시 알아보세요.", searchPlaceholder: "플레이어 이름 / ID 검색", addRecord: "기록 추가", historyGames: "경기 기록", recordedPlayers: "기록한 플레이어", noRiotId: "Riot ID 없음", voteUp: "좋음", voteDown: "피함", unrated: "미평가", stats: "좋음 {up} · 피함 {down}", unknownTime: "시간 알 수 없음", unknownMatch: "경기 알 수 없음", manualAdd: "수동 추가", preview: "미리보기", clipboardUnavailable: "클립보드 권한이 없습니다", copyFailed: "복사 실패: {error}", gameCount: "{count}경기", noGames: "경기 기록이 없습니다. 실제 경기에 들어가면 자동으로 기록합니다.", rated: "{rated}/{total} 평가", selectGame: "경기를 선택하세요.", ally: "아군", enemy: "적군", unknownPlayer: "알 수 없는 플레이어", copyRiotId: "Riot ID 복사", selectPlayerRate: "평가할 플레이어를 선택하세요.", rating: "평가", commentPlaceholder: "이번 만남에 대한 메모...", selectPlayer: "평가할 플레이어 선택", history: "이전 메모", itemCount: "{count}개", currentMatch: "현재 경기", noComment: "텍스트 메모 없음.", selectVote: "좋음 또는 피함을 먼저 선택하세요.", saveFailed: "저장 실패: {error}", cancelFailed: "취소 실패: {error}", playerCount: "{count}명", noPlayerRecords: "플레이어 기록이 없습니다.", selectPlayerShort: "플레이어를 선택하세요.", editRecord: "기록 편집", addRecordTitle: "기록 추가", nickname: "이름", cancel: "취소", saveChanges: "변경 저장", saveRecord: "기록 저장", local: "로컬", nameRequired: "이름을 입력하세요.", idInvalid: "ID는 5자리 영문 또는 숫자여야 합니다.", sourceGame: "경기 상세", sourceManual: "수동 추가", matchAt: "경기 {time}", jumped: "해당 경기를 열었습니다.", updateRestart: "재시작 후 업데이트", updateReady: "준비됨", updatePrepare: "업데이트 준비", updateDownloading: "다운로드 중", updateCheck: "업데이트 확인", updateChecking: "확인 중", updateRestarting: "재시작 중", updateWait: "잠시만요", updateRetry: "재시도", openOverlayFailed: "평가 창 열기 실패: {error}", settingsSaveFailed: "설정 저장 실패: {error}", refreshFailed: "새로 고침 실패: {error}", windowFailed: "창 작업 실패: {error}", bootFailed: "시작 실패: {error}", aboutTitle: "개인정보 및 면책", aboutLocalTitle: "데이터는 PC에 저장됩니다", aboutLocalBody: "계정이 필요 없고 플레이어 기록을 업로드하지 않습니다.", aboutRiotTitle: "Riot Games 면책", aboutRiotBody: "XiaoBenBen은 Riot Games의 공식 승인 제품이 아니며 관련 상표는 Riot Games, Inc.에 귀속됩니다.", aboutFull: "전체 정책: xiaobenben.vercel.app/ko/privacy.html",
    },
    "vi-VN": {
      ...base, minimize: "Thu nhỏ", maximize: "Phóng to", close: "Đóng", navPlayers: "Hồ sơ người chơi", navGames: "Lịch sử trận", settings: "Cài đặt", postgameLabel: "Đánh giá sau trận", postgameHelp: "Mở cửa sổ đánh giá khi trận đấu kết thúc.", notificationLabel: "Nhắc đầu trận", notificationHelp: "Chỉ gửi thông báo khi có người chơi đã ghi chú.", language: "Ngôn ngữ", softwareUpdate: "Cập nhật", check: "Kiểm tra", privacy: "Quyền riêng tư", gamesTitle: "Lịch sử trận", playersTitle: "Hồ sơ người chơi", subtitle: "Lưu ghi chú cục bộ về người chơi bạn gặp.", searchPlaceholder: "Tìm tên / ID", addRecord: "Thêm hồ sơ", historyGames: "Các trận trước", recordedPlayers: "Người chơi đã lưu", noRiotId: "Không có Riot ID", voteUp: "Tốt", voteDown: "Tránh", unrated: "Chưa đánh giá", stats: "{up} Tốt · {down} Tránh", unknownTime: "Không rõ thời gian", unknownMatch: "Không rõ trận", manualAdd: "Thêm thủ công", preview: "Xem trước", clipboardUnavailable: "Không có quyền clipboard", copyFailed: "Sao chép thất bại: {error}", gameCount: "{count} trận", noGames: "Chưa có lịch sử. Trận thật sẽ được ghi tự động.", rated: "{rated}/{total} đã đánh giá", selectGame: "Chọn một trận.", ally: "Đội mình", enemy: "Đội địch", unknownPlayer: "Người chơi không rõ", copyRiotId: "Sao chép Riot ID", selectPlayerRate: "Chọn người chơi để đánh giá.", rating: "Đánh giá", commentPlaceholder: "Viết ghi chú về lần gặp này...", selectPlayer: "Chọn người chơi để đánh giá", history: "Ghi chú trước", itemCount: "{count} ghi chú", currentMatch: "Trận này", noComment: "Không có ghi chú.", selectVote: "Hãy chọn Tốt hoặc Tránh.", saveFailed: "Lưu thất bại: {error}", cancelFailed: "Hủy thất bại: {error}", playerCount: "{count} người", noPlayerRecords: "Chưa có hồ sơ người chơi.", selectPlayerShort: "Chọn người chơi.", editRecord: "Sửa hồ sơ", addRecordTitle: "Thêm hồ sơ", nickname: "Tên", cancel: "Hủy", saveChanges: "Lưu thay đổi", saveRecord: "Lưu hồ sơ", local: "Cục bộ", nameRequired: "Nhập tên người chơi.", idInvalid: "ID phải có 5 chữ cái hoặc số.", sourceGame: "Chi tiết trận", sourceManual: "Thêm thủ công", matchAt: "Trận {time}", jumped: "Đã mở trận tương ứng.", updateRestart: "Khởi động lại để cập nhật", updateReady: "Sẵn sàng", updatePrepare: "Chuẩn bị cập nhật", updateDownloading: "Đang tải", updateCheck: "Kiểm tra cập nhật", updateChecking: "Đang kiểm tra", updateRestarting: "Đang khởi động lại", updateWait: "Vui lòng chờ", updateRetry: "Thử lại", openOverlayFailed: "Không mở được đánh giá: {error}", settingsSaveFailed: "Không lưu được cài đặt: {error}", refreshFailed: "Làm mới thất bại: {error}", windowFailed: "Thao tác cửa sổ thất bại: {error}", bootFailed: "Khởi động thất bại: {error}", aboutTitle: "Quyền riêng tư", aboutLocalTitle: "Dữ liệu ở trên PC", aboutLocalBody: "Không cần tài khoản và không tải hồ sơ người chơi lên.", aboutRiotTitle: "Tuyên bố Riot Games", aboutRiotBody: "XiaoBenBen không được Riot Games chứng thực. Nhãn hiệu liên quan thuộc Riot Games, Inc.", aboutFull: "Chính sách: xiaobenben.vercel.app/vi/privacy.html",
    },
    "pt-BR": {
      ...base, minimize: "Minimizar", maximize: "Maximizar", close: "Fechar", navPlayers: "Jogadores", navGames: "Partidas", settings: "Configurações", postgameLabel: "Avaliação pós-jogo", postgameHelp: "Abre a avaliação ao fim da partida.", notificationLabel: "Alerta de partida", notificationHelp: "Notifica apenas quando houver um jogador já registrado.", language: "Idioma", softwareUpdate: "Atualização", check: "Verificar", privacy: "Privacidade", gamesTitle: "Partidas", playersTitle: "Jogadores", subtitle: "Guarde notas locais sobre jogadores que você encontrou.", searchPlaceholder: "Buscar nome / ID", addRecord: "Adicionar", historyGames: "Histórico", recordedPlayers: "Jogadores registrados", noRiotId: "Sem Riot ID", voteUp: "Bom", voteDown: "Evitar", unrated: "Sem avaliação", stats: "{up} Bom · {down} Evitar", unknownTime: "Horário desconhecido", unknownMatch: "Partida desconhecida", manualAdd: "Adicionado manualmente", preview: "Prévia", clipboardUnavailable: "Sem permissão para a área de transferência", copyFailed: "Falha ao copiar: {error}", gameCount: "{count} partidas", noGames: "Ainda não há partidas. Partidas reais são registradas automaticamente.", rated: "{rated}/{total} avaliados", selectGame: "Selecione uma partida.", ally: "Aliados", enemy: "Inimigos", unknownPlayer: "Jogador desconhecido", copyRiotId: "Copiar Riot ID", selectPlayerRate: "Selecione um jogador para avaliar.", rating: "Avaliação", commentPlaceholder: "Escreva uma nota sobre este encontro...", selectPlayer: "Selecione um jogador", history: "Notas anteriores", itemCount: "{count} notas", currentMatch: "Partida atual", noComment: "Sem nota de texto.", selectVote: "Escolha Bom ou Evitar primeiro.", saveFailed: "Falha ao salvar: {error}", cancelFailed: "Falha ao cancelar: {error}", playerCount: "{count} jogadores", noPlayerRecords: "Ainda não há jogadores registrados.", selectPlayerShort: "Selecione um jogador.", editRecord: "Editar registro", addRecordTitle: "Adicionar registro", nickname: "Nome", cancel: "Cancelar", saveChanges: "Salvar alterações", saveRecord: "Salvar registro", local: "Local", nameRequired: "Digite o nome.", idInvalid: "O ID deve ter 5 letras ou números.", sourceGame: "Detalhes da partida", sourceManual: "Adicionado manualmente", matchAt: "Partida {time}", jumped: "A partida correspondente foi aberta.", updateRestart: "Reiniciar e atualizar", updateReady: "Pronto", updatePrepare: "Preparar atualização", updateDownloading: "Baixando", updateCheck: "Verificar atualização", updateChecking: "Verificando", updateRestarting: "Reiniciando", updateWait: "Aguarde", updateRetry: "Tentar novamente", openOverlayFailed: "Não foi possível abrir: {error}", settingsSaveFailed: "Falha ao salvar configurações: {error}", refreshFailed: "Falha ao atualizar: {error}", windowFailed: "Falha na janela: {error}", bootFailed: "Falha ao iniciar: {error}", aboutTitle: "Privacidade", aboutLocalTitle: "Dados ficam neste PC", aboutLocalBody: "Não exige conta e não envia registros de jogadores.", aboutRiotTitle: "Aviso Riot Games", aboutRiotBody: "XiaoBenBen não é endossado pela Riot Games. Marcas relacionadas pertencem à Riot Games, Inc.", aboutFull: "Política: xiaobenben.vercel.app/pt-br/privacy.html",
    },
    "ja-JP": {
      ...base, minimize: "最小化", maximize: "最大化", close: "閉じる", navPlayers: "プレイヤー記録", navGames: "試合記録", settings: "設定", postgameLabel: "試合後の評価", postgameHelp: "試合終了後に評価画面を開きます。", notificationLabel: "試合開始通知", notificationHelp: "記録済みプレイヤーがいる場合のみ通知します。", language: "言語", softwareUpdate: "ソフトウェア更新", check: "確認", privacy: "プライバシー", gamesTitle: "試合記録", playersTitle: "プレイヤー記録", subtitle: "出会ったプレイヤーのメモを PC に保存します。", searchPlaceholder: "名前 / ID を検索", addRecord: "記録を追加", historyGames: "試合履歴", recordedPlayers: "記録済みプレイヤー", noRiotId: "Riot ID なし", voteUp: "良い", voteDown: "避ける", unrated: "未評価", stats: "良い {up} · 避ける {down}", unknownTime: "時刻不明", unknownMatch: "試合不明", manualAdd: "手動追加", preview: "プレビュー", clipboardUnavailable: "クリップボード権限がありません", copyFailed: "コピー失敗: {error}", gameCount: "{count} 試合", noGames: "試合記録はまだありません。対人戦は自動記録されます。", rated: "{rated}/{total} 評価済み", selectGame: "試合を選択してください。", ally: "味方チーム", enemy: "敵チーム", unknownPlayer: "不明なプレイヤー", copyRiotId: "Riot ID をコピー", selectPlayerRate: "評価するプレイヤーを選択してください。", rating: "評価", commentPlaceholder: "今回のメモを書く...", selectPlayer: "評価するプレイヤーを選択", history: "過去のメモ", itemCount: "{count} 件", currentMatch: "今回", noComment: "テキストメモなし。", selectVote: "良いまたは避けるを選択してください。", saveFailed: "保存失敗: {error}", cancelFailed: "取消失敗: {error}", playerCount: "{count} 人", noPlayerRecords: "プレイヤー記録はまだありません。", selectPlayerShort: "プレイヤーを選択してください。", editRecord: "記録を編集", addRecordTitle: "記録を追加", nickname: "名前", cancel: "キャンセル", saveChanges: "変更を保存", saveRecord: "記録を保存", local: "ローカル", nameRequired: "名前を入力してください。", idInvalid: "ID は5文字の英数字です。", sourceGame: "試合詳細", sourceManual: "手動追加", matchAt: "試合 {time}", jumped: "該当試合を開きました。", updateRestart: "再起動して更新", updateReady: "準備完了", updatePrepare: "更新を準備", updateDownloading: "ダウンロード中", updateCheck: "更新を確認", updateChecking: "確認中", updateRestarting: "再起動中", updateWait: "お待ちください", updateRetry: "再試行", openOverlayFailed: "評価を開けません: {error}", settingsSaveFailed: "設定を保存できません: {error}", refreshFailed: "更新失敗: {error}", windowFailed: "ウィンドウ操作失敗: {error}", bootFailed: "起動失敗: {error}", aboutTitle: "プライバシー", aboutLocalTitle: "データは PC に保存", aboutLocalBody: "アカウント不要で、プレイヤー記録をアップロードしません。", aboutRiotTitle: "Riot Games 免責事項", aboutRiotBody: "XiaoBenBen は Riot Games の公式承認製品ではありません。関連商標は Riot Games, Inc. に帰属します。", aboutFull: "全文: xiaobenben.vercel.app/ja/privacy.html",
    },
  };

  const savingMessages = {
    en: "Saving...",
    "zh-CN": "保存中...",
    "zh-TW": "儲存中...",
    "ko-KR": "저장 중...",
    "vi-VN": "Đang lưu...",
    "pt-BR": "Salvando...",
    "ja-JP": "保存中...",
  };
  for (const [localeId, value] of Object.entries(savingMessages)) messages[localeId].saving = value;

  const gameBarMessages = {
    en: { gameBarLabel: "Game Bar widget", gameBarHelp: "When enabled, press Win+G in game and open or pin XiaoBenBen from the Widgets list to see the current roster and previous notes. When disabled, XiaoBenBen in Win+G no longer shows the current roster or previous notes. The widget stays installed and can be enabled again at any time." },
    "zh-CN": { gameBarLabel: "Game Bar 小组件", gameBarHelp: "开启后，游戏中按 Win+G，在小组件列表打开并固定“小本本”，即可查看本局玩家和历史评价。关闭后，Win+G 中的小本本将不再显示本局玩家和历史评价。小组件不会被卸载，可随时重新开启。" },
    "zh-TW": { gameBarLabel: "Game Bar 小工具", gameBarHelp: "開啟後，在遊戲中按 Win+G，從小工具清單開啟或釘選「小本本」，即可查看本局玩家和歷史評價。關閉後，Win+G 中的小本本將不再顯示本局玩家和歷史評價。小工具不會被解除安裝，可隨時重新開啟。" },
    "ko-KR": { gameBarLabel: "Game Bar 위젯", gameBarHelp: "켜면 게임에서 Win+G를 누르고 위젯 목록의 XiaoBenBen을 열거나 고정하여 현재 플레이어와 이전 메모를 볼 수 있습니다. 끄면 Win+G의 XiaoBenBen에 현재 플레이어와 이전 메모가 표시되지 않습니다. 위젯은 제거되지 않으며 언제든 다시 켤 수 있습니다." },
    "vi-VN": { gameBarLabel: "Tiện ích Game Bar", gameBarHelp: "Khi bật, nhấn Win+G trong game rồi mở hoặc ghim XiaoBenBen từ danh sách tiện ích để xem người chơi và ghi chú trước. Khi tắt, XiaoBenBen trong Win+G sẽ không hiển thị người chơi hiện tại hoặc ghi chú trước. Tiện ích không bị gỡ và có thể bật lại bất cứ lúc nào." },
    "pt-BR": { gameBarLabel: "Widget do Game Bar", gameBarHelp: "Quando ativado, pressione Win+G no jogo e abra ou fixe o XiaoBenBen na lista de widgets para ver os jogadores e notas anteriores. Quando desativado, o XiaoBenBen no Win+G deixa de mostrar os jogadores da partida e as notas anteriores. O widget não é removido e pode ser reativado a qualquer momento." },
    "ja-JP": { gameBarLabel: "Game Bar ウィジェット", gameBarHelp: "オンにすると、ゲーム中に Win+G を押し、ウィジェット一覧から XiaoBenBen を開くか固定して、今回のプレイヤーと過去のメモを確認できます。オフにすると、Win+G の XiaoBenBen には今回のプレイヤーと過去のメモが表示されなくなります。ウィジェットはアンインストールされず、いつでも再度オンにできます。" },
  };
  for (const [localeId, values] of Object.entries(gameBarMessages)) Object.assign(messages[localeId], values);

  const identityMessages = {
    en: { identityHiddenTitle: "This player's Riot ID is hidden", identityHiddenBody: "The player cannot be identified reliably. After the match, copy the full Name#ID from WeGame and add the record manually.", identityManualAdd: "Add manually" },
    "zh-CN": { identityHiddenTitle: "该玩家隐藏了 Riot ID", identityHiddenBody: "暂时无法可靠识别和评价。请在赛后从 WeGame 复制完整的“昵称#ID”，再到玩家记录中手动添加。", identityManualAdd: "去手动添加" },
    "zh-TW": { identityHiddenTitle: "該玩家隱藏了 Riot ID", identityHiddenBody: "暫時無法可靠識別和評價。請在賽後從 WeGame 複製完整的「暱稱#ID」，再到玩家記錄中手動新增。", identityManualAdd: "手動新增" },
    "ko-KR": { identityHiddenTitle: "이 플레이어의 Riot ID가 숨겨져 있습니다", identityHiddenBody: "안정적으로 식별하거나 평가할 수 없습니다. 경기 후 WeGame에서 전체 이름#ID를 복사해 플레이어 기록에 직접 추가하세요.", identityManualAdd: "직접 추가" },
    "vi-VN": { identityHiddenTitle: "Riot ID của người chơi đang bị ẩn", identityHiddenBody: "Không thể nhận diện hoặc đánh giá chính xác. Sau trận, hãy sao chép Tên#ID đầy đủ từ WeGame rồi thêm thủ công vào hồ sơ người chơi.", identityManualAdd: "Thêm thủ công" },
    "pt-BR": { identityHiddenTitle: "O Riot ID deste jogador está oculto", identityHiddenBody: "Não é possível identificar ou avaliar com segurança. Após a partida, copie o Nome#ID completo no WeGame e adicione manualmente ao registro.", identityManualAdd: "Adicionar manualmente" },
    "ja-JP": { identityHiddenTitle: "このプレイヤーの Riot ID は非公開です", identityHiddenBody: "正確に識別・評価できません。試合後に WeGame から完全な名前#IDをコピーし、プレイヤー記録へ手動で追加してください。", identityManualAdd: "手動で追加" },
  };
  for (const [localeId, values] of Object.entries(identityMessages)) Object.assign(messages[localeId], values);

  const currentVersionMessages = {
    en: "Up to date",
    "zh-CN": "已是最新版本",
    "zh-TW": "已是最新版本",
    "ko-KR": "최신 버전",
    "vi-VN": "Đã cập nhật",
    "pt-BR": "Atualizado",
    "ja-JP": "最新版です",
  };
  for (const [localeId, value] of Object.entries(currentVersionMessages)) messages[localeId].updateCurrent = value;

  const overlayMessages = {
    en: { currentPlayers: "Current players", noCurrentRoster: "No current roster.", loadingName: "Loading-screen name" },
    "zh-CN": { currentPlayers: "当前玩家", noCurrentRoster: "没有当前玩家名单。", loadingName: "Loading 显示名" },
    "zh-TW": { currentPlayers: "目前玩家", noCurrentRoster: "沒有目前玩家名單。", loadingName: "Loading 顯示名稱" },
    "ko-KR": { currentPlayers: "현재 플레이어", noCurrentRoster: "현재 명단이 없습니다.", loadingName: "로딩 화면 이름" },
    "vi-VN": { currentPlayers: "Người chơi hiện tại", noCurrentRoster: "Không có danh sách hiện tại.", loadingName: "Tên màn hình tải" },
    "pt-BR": { currentPlayers: "Jogadores atuais", noCurrentRoster: "Sem equipe atual.", loadingName: "Nome da tela de carregamento" },
    "ja-JP": { currentPlayers: "現在のプレイヤー", noCurrentRoster: "現在の名簿がありません。", loadingName: "ロード画面の名前" },
  };
  for (const [localeId, values] of Object.entries(overlayMessages)) Object.assign(messages[localeId], values);

  const supported = Object.keys(messages);
  const aliases = { "zh-hans": "zh-CN", "zh-sg": "zh-CN", "zh-hant": "zh-TW", "zh-hk": "zh-TW", "zh-mo": "zh-TW", "zh-tw": "zh-TW", "ko": "ko-KR", "vi": "vi-VN", "pt": "pt-BR", "pt-br": "pt-BR", "ja": "ja-JP", "ja-jp": "ja-JP" };
  function resolveLocale(value) {
    const input = String(value || "").trim();
    if (supported.includes(input)) return input;
    const lower = input.toLowerCase();
    if (aliases[lower]) return aliases[lower];
    if (lower.startsWith("zh")) return "zh-CN";
    if (lower.startsWith("ko")) return "ko-KR";
    if (lower.startsWith("vi")) return "vi-VN";
    if (lower.startsWith("pt")) return "pt-BR";
    if (lower.startsWith("ja")) return "ja-JP";
    return "en";
  }
  const requestedLocale = new URLSearchParams(location.search).get("lang");
  let locale = resolveLocale(requestedLocale || localStorage.getItem("xiaobenben-locale") || navigator.language);
  function t(key, values = {}) {
    const template = messages[locale]?.[key] ?? base[key] ?? key;
    return String(template).replace(/\{(\w+)\}/g, (_, name) => values[name] ?? "");
  }
  function applyStatic(root = document) {
    document.documentElement.lang = locale;
    document.title = t("appName");
    root.querySelectorAll("[data-i18n]").forEach((node) => { node.textContent = t(node.dataset.i18n); });
    root.querySelectorAll("[data-i18n-placeholder]").forEach((node) => { node.placeholder = t(node.dataset.i18nPlaceholder); });
    root.querySelectorAll("[data-i18n-aria]").forEach((node) => { node.setAttribute("aria-label", t(node.dataset.i18nAria)); });
  }
  function setLocale(value) {
    locale = resolveLocale(value);
    localStorage.setItem("xiaobenben-locale", locale);
    applyStatic();
    window.dispatchEvent(new CustomEvent("xiaobenben-locale-changed", { detail: { locale } }));
  }
  window.XBB_I18N = { t, applyStatic, setLocale, getLocale: () => locale, supported, labels: { "zh-CN": "简体中文", "zh-TW": "繁體中文", en: "English", "ko-KR": "한국어", "vi-VN": "Tiếng Việt", "pt-BR": "Português (Brasil)", "ja-JP": "日本語" } };
})();
