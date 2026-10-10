package main

import (
	"fmt"
	"sort"
	"strings"
	"sync"
	"syscall"
	"time"
	"unsafe"
)

const (
	mainClass    = "XiaoBenBenMainWindow"
	overlayClass = "XiaoBenBenOverlayWindow"

	wmSnapshotReady = WM_APP + 1
	wmRefreshNotes  = WM_APP + 2

	idHotkeyShow = 0x5801

	idStatus            = 100
	idPlayerList        = 101
	idNoteList          = 102
	idNameEdit          = 103
	idTagEdit           = 104
	idRatingEdit        = 105
	idLabelEdit         = 106
	idTextEdit          = 107
	idSaveButton        = 108
	idClearButton       = 109
	idDeleteButton      = 110
	idUsePlayerButton   = 111
	idRefreshButton     = 112
	idShowOverlayButton = 113
)

var (
	colorBg        = rgb(10, 13, 18)
	colorBg2       = rgb(15, 19, 27)
	colorPanel     = rgb(20, 25, 34)
	colorPanel2    = rgb(34, 41, 53)
	colorField     = rgb(14, 18, 25)
	colorButton    = rgb(52, 39, 20)
	colorGold      = rgb(222, 177, 93)
	colorGoldDark  = rgb(88, 64, 30)
	colorText      = rgb(238, 231, 213)
	colorTextSoft  = rgb(206, 214, 226)
	colorMuted     = rgb(151, 163, 180)
	colorTeal      = rgb(43, 219, 206)
	colorRed       = rgb(238, 82, 100)
	colorLine      = rgb(65, 74, 92)
	colorFieldText = rgb(232, 237, 244)
)

type overlayMode int

const (
	overlayNone overlayMode = iota
	overlayRoster
	overlayMatches
	overlayMessage
)

type overlayRow struct {
	Player Player
	Note   *Note
	Reason string
	Top    int32
	Bottom int32
}

type App struct {
	instance HINSTANCE
	store    *Store
	reader   *RiotReader

	mainHWND    HWND
	overlayHWND HWND

	status            HWND
	playerList        HWND
	noteList          HWND
	nameEdit          HWND
	tagEdit           HWND
	ratingEdit        HWND
	labelEdit         HWND
	textEdit          HWND
	saveButton        HWND
	clearButton       HWND
	deleteButton      HWND
	usePlayerButton   HWND
	refreshButton     HWND
	showOverlayButton HWND

	font        HFONT
	smallFont   HFONT
	boldFont    HFONT
	titleFont   HFONT
	brushBg     HBRUSH
	brushPanel  HBRUSH
	brushEdit   HBRUSH
	brushButton HBRUSH

	notes            []Note
	noteIDs          []string
	players          []Player
	playerRows       []Player
	lastRoster       []Player
	matches          []Match
	currentNoteID    string
	selectedPlayer   *Player
	selfPlayer       Player
	lastAutoMatchSig string
	lastRosterSig    string
	postgameShownSig string
	currentGameID    string

	overlayMode    overlayMode
	overlayTitle   string
	overlayMessage string
	overlayRows    []overlayRow

	pendingMu  sync.Mutex
	pending    Snapshot
	pendingSet bool
	polling    bool
}

var app *App

func runApp() int {
	setProcessDPIAware()
	instance := getModuleHandle()
	store, err := loadStore(defaultStorePath())
	if err != nil {
		messageBox(0, "加载 notes.json 失败: "+err.Error(), "小本本")
		return 1
	}
	app = &App{
		instance:    instance,
		store:       store,
		reader:      newRiotReader(),
		brushBg:     createBrush(colorBg),
		brushPanel:  createBrush(colorPanel),
		brushEdit:   createBrush(colorField),
		brushButton: createBrush(colorButton),
	}
	app.font = createUIFont(-16, FW_NORMAL)
	app.smallFont = createUIFont(-14, FW_NORMAL)
	app.boldFont = createUIFont(-17, FW_SEMIBOLD)
	app.titleFont = createUIFont(-30, FW_BOLD)
	if app.font == 0 {
		app.font = HFONT(getStockObject(DEFAULT_GUI_FONT))
		app.smallFont = app.font
		app.boldFont = app.font
		app.titleFont = app.font
	}

	if !registerWindowClasses(instance) {
		messageBox(0, "注册窗口失败", "小本本")
		return 1
	}
	if !app.createMainWindow() {
		messageBox(0, "创建窗口失败", "小本本")
		return 1
	}

	app.refreshNotes()
	app.startPolling()
	app.requestSnapshot()

	var msg MSG
	for {
		ret, _, _ := procGetMessageW.Call(uintptr(unsafe.Pointer(&msg)), 0, 0, 0)
		if int32(ret) <= 0 {
			break
		}
		procTranslateMessage.Call(uintptr(unsafe.Pointer(&msg)))
		procDispatchMessageW.Call(uintptr(unsafe.Pointer(&msg)))
	}
	return 0
}

func registerWindowClasses(instance HINSTANCE) bool {
	icon := loadIcon(instance, IDI_APP)
	cursor := loadCursor(IDC_ARROW)
	mainName := utf16Ptr(mainClass)
	overlayName := utf16Ptr(overlayClass)

	wc := WNDCLASSEX{
		Size:       uint32(unsafe.Sizeof(WNDCLASSEX{})),
		WndProc:    syscall.NewCallback(mainWndProc),
		Instance:   instance,
		Icon:       icon,
		Cursor:     cursor,
		Background: app.brushBg,
		ClassName:  mainName,
		IconSm:     icon,
	}
	ret, _, _ := procRegisterClassExW.Call(uintptr(unsafe.Pointer(&wc)))
	if ret == 0 {
		return false
	}

	owc := WNDCLASSEX{
		Size:       uint32(unsafe.Sizeof(WNDCLASSEX{})),
		WndProc:    syscall.NewCallback(overlayWndProc),
		Instance:   instance,
		Icon:       icon,
		Cursor:     cursor,
		Background: app.brushBg,
		ClassName:  overlayName,
		IconSm:     icon,
	}
	ret, _, _ = procRegisterClassExW.Call(uintptr(unsafe.Pointer(&owc)))
	return ret != 0
}

func (a *App) createMainWindow() bool {
	a.mainHWND = createWindowEx(
		WS_EX_APPWINDOW,
		mainClass,
		"小本本",
		WS_OVERLAPPEDWINDOW|WS_VISIBLE|WS_CLIPCHILDREN,
		20, 40, 960, 720,
		0,
		0,
		a.instance,
	)
	if a.mainHWND == 0 {
		return false
	}
	a.createControls()
	a.registerHotkey()
	showWindow(a.mainHWND, SW_SHOW)
	procUpdateWindow.Call(uintptr(a.mainHWND))
	return true
}

func (a *App) createControls() {
	a.status = createControl("STATIC", "单机本地版：等待 League 客户端。F8 可在游戏中弹出名单。", SS_ENDELLIPSIS, idStatus)
	a.refreshButton = createControl("BUTTON", "立即刷新", BS_PUSHBUTTON|BS_FLAT, idRefreshButton)
	a.showOverlayButton = createControl("BUTTON", "弹出名单", BS_PUSHBUTTON|BS_FLAT, idShowOverlayButton)
	a.playerList = createControlEx(WS_EX_CLIENTEDGE, "LISTBOX", "", LBS_NOTIFY|WS_VSCROLL, idPlayerList)
	a.noteList = createControlEx(WS_EX_CLIENTEDGE, "LISTBOX", "", LBS_NOTIFY|WS_VSCROLL, idNoteList)
	a.nameEdit = createControlEx(WS_EX_CLIENTEDGE, "EDIT", "", ES_LEFT|ES_AUTOHSCROLL, idNameEdit)
	a.tagEdit = createControlEx(WS_EX_CLIENTEDGE, "EDIT", "", ES_LEFT|ES_AUTOHSCROLL, idTagEdit)
	a.ratingEdit = createControlEx(WS_EX_CLIENTEDGE, "EDIT", "0", ES_LEFT|ES_AUTOHSCROLL, idRatingEdit)
	a.labelEdit = createControlEx(WS_EX_CLIENTEDGE, "EDIT", "", ES_LEFT|ES_AUTOHSCROLL, idLabelEdit)
	a.textEdit = createControlEx(WS_EX_CLIENTEDGE, "EDIT", "", ES_MULTILINE|ES_AUTOVSCROLL|ES_WANTRETURN|WS_VSCROLL, idTextEdit)
	a.saveButton = createControl("BUTTON", "保存本次评分", BS_DEFPUSHBUTTON|BS_FLAT, idSaveButton)
	a.clearButton = createControl("BUTTON", "新建", BS_PUSHBUTTON|BS_FLAT, idClearButton)
	a.deleteButton = createControl("BUTTON", "删除", BS_PUSHBUTTON|BS_FLAT, idDeleteButton)
	a.usePlayerButton = createControl("BUTTON", "用选中玩家", BS_PUSHBUTTON|BS_FLAT, idUsePlayerButton)

	for _, hwnd := range []HWND{
		a.status, a.refreshButton, a.showOverlayButton, a.playerList, a.noteList, a.nameEdit,
		a.tagEdit, a.ratingEdit, a.labelEdit, a.textEdit, a.saveButton, a.clearButton,
		a.deleteButton, a.usePlayerButton,
	} {
		sendMessage(hwnd, WM_SETFONT, uintptr(a.font), 1)
	}
	sendMessage(a.status, WM_SETFONT, uintptr(a.smallFont), 1)
	sendMessage(a.playerList, LB_SETITEMHEIGHT, 0, 34)
	sendMessage(a.noteList, LB_SETITEMHEIGHT, 0, 34)
	a.layout()
}

func createControl(class, title string, style uint32, id int) HWND {
	return createControlEx(0, class, title, style, id)
}

func createControlEx(exStyle uint32, class, title string, style uint32, id int) HWND {
	return createWindowEx(
		exStyle,
		class,
		title,
		WS_CHILD|WS_VISIBLE|WS_TABSTOP|style,
		0, 0, 10, 10,
		app.mainHWND,
		HMENU(uintptr(id)),
		app.instance,
	)
}

func (a *App) layout() {
	if a.mainHWND == 0 {
		return
	}
	rc := getClientRect(a.mainHWND)
	w := rc.Right - rc.Left
	h := rc.Bottom - rc.Top
	if w < 880 || h < 620 {
		return
	}
	pad := int32(24)
	top := int32(240)
	statusW := w - pad*2 - 248
	moveWindow(a.status, pad, 88, statusW, 24, true)
	moveWindow(a.refreshButton, w-pad-228, 34, 104, 34, true)
	moveWindow(a.showOverlayButton, w-pad-112, 34, 112, 34, true)

	leftW := int32(330)
	midW := int32(354)
	if w < 1050 {
		leftW = 260
		midW = 280
	} else if w < 1180 {
		leftW = 300
		midW = 318
	}
	gap := int32(18)
	rightX := pad + leftW + gap + midW + gap
	rightW := w - rightX - pad
	panelH := h - top - pad

	moveWindow(a.playerList, pad+16, top+56, leftW-32, panelH-118, true)
	moveWindow(a.usePlayerButton, pad+16, h-pad-48, leftW-32, 36, true)
	moveWindow(a.noteList, pad+leftW+gap+16, top+56, midW-32, panelH-62, true)

	labelW := int32(78)
	editX := rightX + labelW + 18
	rowY := top + 62
	moveWindow(a.nameEdit, editX, rowY, rightW-labelW-34, 32, true)
	rowY += 48
	moveWindow(a.tagEdit, editX, rowY, 128, 32, true)
	moveWindow(a.ratingEdit, editX+146, rowY, 74, 32, true)
	rowY += 48
	moveWindow(a.labelEdit, editX, rowY, rightW-labelW-34, 32, true)
	rowY += 48
	moveWindow(a.textEdit, editX, rowY, rightW-labelW-34, h-rowY-pad-62, true)
	buttonX := rightX + 18
	saveW := int32(140)
	smallW := int32(80)
	buttonGap := int32(10)
	if rightW < 390 {
		saveW = 132
		smallW = 72
		buttonGap = 8
	}
	if rightW < 340 {
		saveW = 120
		smallW = 64
		buttonGap = 6
	}
	moveWindow(a.saveButton, buttonX, h-pad-48, saveW, 36, true)
	moveWindow(a.clearButton, buttonX+saveW+buttonGap, h-pad-48, smallW, 36, true)
	moveWindow(a.deleteButton, buttonX+saveW+buttonGap+smallW+buttonGap, h-pad-48, smallW, 36, true)
}

func (a *App) registerHotkey() {
	ret, _, _ := procRegisterHotKey.Call(uintptr(a.mainHWND), idHotkeyShow, 0, 0x77)
	if ret == 0 {
		a.setStatus("F8 注册失败，可能被其他软件占用。")
	}
}

func (a *App) startPolling() {
	if a.polling {
		return
	}
	a.polling = true
	go func() {
		ticker := time.NewTicker(3 * time.Second)
		defer ticker.Stop()
		for range ticker.C {
			a.requestSnapshot()
		}
	}()
}

func (a *App) requestSnapshot() {
	go func() {
		snapshot := a.reader.CurrentSnapshot()
		a.pendingMu.Lock()
		a.pending = snapshot
		a.pendingSet = true
		a.pendingMu.Unlock()
		procPostMessageW.Call(uintptr(a.mainHWND), wmSnapshotReady, 0, 0)
	}()
}

func (a *App) takePendingSnapshot() (Snapshot, bool) {
	a.pendingMu.Lock()
	defer a.pendingMu.Unlock()
	if !a.pendingSet {
		return Snapshot{}, false
	}
	s := a.pending
	a.pendingSet = false
	return s, true
}

func (a *App) applySnapshot(snapshot Snapshot) {
	previousHadPlayers := len(a.players) > 0
	if snapshot.Self.DisplayName != "" {
		a.selfPlayer = snapshot.Self
	}
	if len(snapshot.Players) > 0 {
		a.players = snapshot.Players
		a.lastRoster = snapshot.Players
		a.currentGameID = snapshot.GameID
		a.lastRosterSig = rosterSignature(snapshot.Players)
	}
	a.refreshPlayers()

	notes := a.store.All()
	a.matches = matchNotes(notes, snapshot.Players)
	for _, match := range a.matches {
		_ = a.store.AttachIdentity(match.Note.ID, match.Player)
	}

	phase := snapshot.Phase
	if phase == "" {
		phase = "未知"
	}
	if len(snapshot.Players) > 0 {
		loginText := ""
		if a.selfPlayer.DisplayName != "" {
			loginText = " | 当前账号: " + playerRiotID(a.selfPlayer)
		}
		a.setStatus(fmt.Sprintf("阶段: %s | 当前玩家: %d | 命中记录: %d | 数据源: %s%s", phase, len(snapshot.Players), len(a.matches), snapshot.Source, loginText))
	} else if a.selfPlayer.DisplayName != "" {
		a.setStatus(fmt.Sprintf("已识别当前账号: %s | 等待进入选人/加载/游戏", playerRiotID(a.selfPlayer)))
	} else if snapshot.Error != "" {
		a.setStatus("未检测到当前对局。启动并登录 League 客户端后会自动连接；特殊安装路径可配置 lockfile_path。")
	} else {
		a.setStatus("未检测到当前对局。")
	}

	matchSig := matchesSignature(a.matches)
	if len(a.matches) > 0 && matchSig != "" && matchSig != a.lastAutoMatchSig && shouldAutoShowMatches(phase, snapshot.Players) {
		a.lastAutoMatchSig = matchSig
		title := "Loading 0-100% 命中提示"
		if strings.EqualFold(phase, "InProgress") {
			title = "游戏中命中提示"
		}
		a.showMatchesOverlay(a.matches, title)
	}
	if len(snapshot.Players) == 0 && previousHadPlayers && len(a.lastRoster) > 0 {
		a.players = nil
		a.refreshPlayers()
		if a.lastRosterSig != "" && a.postgameShownSig != a.lastRosterSig {
			a.postgameShownSig = a.lastRosterSig
			a.showRosterOverlay(a.lastRoster, "上一局 10 人名单", true)
		}
	}
}

func (a *App) refreshPlayers() {
	sendMessage(a.playerList, LB_RESETCONTENT, 0, 0)
	a.playerRows = nil
	source := a.players
	if len(source) == 0 {
		source = a.lastRoster
	}
	for _, p := range source {
		a.playerRows = append(a.playerRows, p)
		note, ok := a.store.FindForPlayer(p)
		prefix := "  "
		if ok {
			prefix = "* "
		}
		line := prefix + playerRiotID(p)
		if p.Champion != "" {
			line += "  " + p.Champion
		}
		if ok {
			line += "  " + a.noteSummary(note)
		}
		listBoxAdd(a.playerList, line)
	}
}

func (a *App) refreshNotes() {
	a.notes = a.store.All()
	a.noteIDs = nil
	sendMessage(a.noteList, LB_RESETCONTENT, 0, 0)
	for _, n := range a.notes {
		a.noteIDs = append(a.noteIDs, n.ID)
		line := fmt.Sprintf("%s  %s", noteRiotID(n), a.noteSummary(n))
		listBoxAdd(a.noteList, line)
	}
	a.refreshPlayers()
}

func (a *App) saveCurrentNote() {
	note := Note{
		ID:       a.currentNoteID,
		GameName: getWindowText(a.nameEdit),
		TagLine:  getWindowText(a.tagEdit),
		Rating:   parseIntDefault(getWindowText(a.ratingEdit), 0),
		Label:    getWindowText(a.labelEdit),
		Text:     getWindowText(a.textEdit),
	}
	if a.selectedPlayer != nil {
		note.PUUID = a.selectedPlayer.PUUID
		note.SummonerID = a.selectedPlayer.SummonerID
		if note.GameName == "" {
			note.GameName = a.selectedPlayer.GameName
		}
		if note.TagLine == "" {
			note.TagLine = a.selectedPlayer.TagLine
		}
	}
	eventPlayer := noteRiotID(note)
	eventSource := "手动记录"
	if a.selectedPlayer != nil {
		eventPlayer = playerRiotID(*a.selectedPlayer)
		eventSource = a.selectedPlayer.Source
	}
	event := &RatingEvent{
		GameID:     a.currentGameID,
		Player:     eventPlayer,
		AuthorID:   a.store.OwnerID,
		AuthorName: a.store.OwnerName,
		Rating:     note.Rating,
		Label:      note.Label,
		Text:       note.Text,
		Source:     eventSource,
	}
	saved, err := a.store.Upsert(note, event)
	if err != nil {
		messageBox(a.mainHWND, err.Error(), "保存失败")
		return
	}
	a.currentNoteID = saved.ID
	a.refreshNotes()
	a.selectNoteByID(saved.ID)
	a.setStatus("已保存 " + noteRiotID(saved))
}

func (a *App) clearEditor() {
	a.currentNoteID = ""
	a.selectedPlayer = nil
	setWindowText(a.nameEdit, "")
	setWindowText(a.tagEdit, "")
	setWindowText(a.ratingEdit, "0")
	setWindowText(a.labelEdit, "")
	setWindowText(a.textEdit, "")
	sendMessage(a.noteList, LB_SETCURSEL, ^uintptr(0), 0)
}

func (a *App) deleteCurrentNote() {
	if a.currentNoteID == "" {
		return
	}
	if messageBoxYesNo(a.mainHWND, "确定删除当前评价？", "删除") {
		_ = a.store.Delete(a.currentNoteID)
		a.clearEditor()
		a.refreshNotes()
		a.setStatus("已删除评价")
	}
}

func (a *App) loadNote(note Note) {
	a.currentNoteID = note.ID
	a.selectedPlayer = nil
	setWindowText(a.nameEdit, note.GameName)
	setWindowText(a.tagEdit, note.TagLine)
	setWindowText(a.ratingEdit, fmt.Sprint(note.Rating))
	setWindowText(a.labelEdit, note.Label)
	setWindowText(a.textEdit, note.Text)
}

func (a *App) selectNoteByID(id string) {
	for i, noteID := range a.noteIDs {
		if noteID == id {
			sendMessage(a.noteList, LB_SETCURSEL, uintptr(i), 0)
			return
		}
	}
}

func (a *App) loadSelectedNote() {
	index := int(sendMessage(a.noteList, LB_GETCURSEL, 0, 0))
	if index < 0 || index >= len(a.noteIDs) {
		return
	}
	if note, ok := a.store.FindByID(a.noteIDs[index]); ok {
		a.loadNote(note)
	}
}

func (a *App) useSelectedPlayer() {
	index := int(sendMessage(a.playerList, LB_GETCURSEL, 0, 0))
	if index < 0 || index >= len(a.playerRows) {
		return
	}
	player := a.playerRows[index]
	a.editPlayer(player)
}

func (a *App) editPlayer(player Player) {
	a.selectedPlayer = &player
	if note, ok := a.store.FindForPlayer(player); ok {
		a.loadNote(note)
		a.selectedPlayer = &player
		a.selectNoteByID(note.ID)
	} else {
		a.currentNoteID = ""
		setWindowText(a.nameEdit, player.GameName)
		setWindowText(a.tagEdit, player.TagLine)
		setWindowText(a.ratingEdit, "0")
		setWindowText(a.labelEdit, "")
		setWindowText(a.textEdit, "")
	}
	showWindow(a.mainHWND, SW_SHOW)
	procSetWindowPos.Call(uintptr(a.mainHWND), uintptr(HWND_TOPMOST), 0, 0, 0, 0, SWP_NOMOVE|SWP_NOSIZE)
	procSetWindowPos.Call(uintptr(a.mainHWND), uintptr(HWND_NOTOPMOST), 0, 0, 0, 0, SWP_NOMOVE|SWP_NOSIZE)
	procSetFocus.Call(uintptr(a.ratingEdit))
}

func (a *App) setStatus(text string) {
	setWindowText(a.status, text)
}

func (a *App) noteSummary(note Note) string {
	event, ok := latestEventForAuthor(note, a.store.OwnerID)
	if ok {
		friendAuthors, friendEvents := friendStats(note, a.store.OwnerID)
		summary := fmt.Sprintf("%s [%s] %s", authorDisplay(event.AuthorName, a.store.OwnerName), ratingText(event.Rating), event.Label)
		if friendEvents > 0 {
			summary += fmt.Sprintf(" | 朋友%d人%d条", friendAuthors, friendEvents)
		}
		return summary
	}
	if event, ok := latestAnyEvent(note); ok {
		return fmt.Sprintf("%s [%s] %s | %d条", authorDisplay(event.AuthorName, a.store.OwnerName), ratingText(event.Rating), event.Label, ratingCount(note))
	}
	return fmt.Sprintf("[%s] %s  %d次", ratingText(note.Rating), note.Label, ratingCount(note))
}

func (a *App) noteOverlayDetail(note Note) string {
	events := latestEventsByAuthor(note)
	if len(events) == 0 {
		return fmt.Sprintf("已记录 [%s] %s | %d次", ratingText(note.Rating), note.Label, ratingCount(note))
	}
	parts := make([]string, 0, len(events))
	for i, event := range events {
		if i >= 3 {
			parts = append(parts, fmt.Sprintf("另有%d人", len(events)-i))
			break
		}
		part := fmt.Sprintf("%s[%s] %s", authorDisplay(event.AuthorName, a.store.OwnerName), ratingText(event.Rating), event.Label)
		if event.Text != "" {
			part += " - " + strings.ReplaceAll(event.Text, "\r\n", " ")
		}
		parts = append(parts, part)
	}
	return strings.Join(parts, " ; ")
}

func latestEventForAuthor(note Note, authorID string) (RatingEvent, bool) {
	var best RatingEvent
	ok := false
	for _, event := range note.History {
		if event.AuthorID != authorID {
			continue
		}
		if !ok || event.Time >= best.Time {
			best = event
			ok = true
		}
	}
	return best, ok
}

func latestAnyEvent(note Note) (RatingEvent, bool) {
	var best RatingEvent
	ok := false
	for _, event := range note.History {
		if !ok || event.Time >= best.Time {
			best = event
			ok = true
		}
	}
	return best, ok
}

func latestEventsByAuthor(note Note) []RatingEvent {
	byAuthor := map[string]RatingEvent{}
	for _, event := range note.History {
		key := firstNonEmpty(event.AuthorID, event.AuthorName, "unknown")
		if old, ok := byAuthor[key]; !ok || event.Time >= old.Time {
			byAuthor[key] = event
		}
	}
	events := make([]RatingEvent, 0, len(byAuthor))
	for _, event := range byAuthor {
		events = append(events, event)
	}
	sort.SliceStable(events, func(i, j int) bool {
		return events[i].Time > events[j].Time
	})
	return events
}

func friendStats(note Note, ownerID string) (int, int) {
	authors := map[string]bool{}
	events := 0
	for _, event := range note.History {
		if event.AuthorID == ownerID {
			continue
		}
		key := firstNonEmpty(event.AuthorID, event.AuthorName, "unknown")
		authors[key] = true
		events++
	}
	return len(authors), events
}

func authorDisplay(authorName, ownerName string) string {
	if authorName == "" {
		return "未知"
	}
	if authorName == ownerName {
		return "我"
	}
	return authorName
}

func (a *App) showCurrentOverlay() {
	if len(a.players) > 0 {
		a.showRosterOverlay(a.players, "当前 10 人名单", false)
		return
	}
	if len(a.lastRoster) > 0 {
		a.showRosterOverlay(a.lastRoster, "上一局 10 人名单", true)
		return
	}
	a.showMessageOverlay("还没有检测到对局名单。")
}

func shouldAutoShowMatches(phase string, players []Player) bool {
	if len(players) < 2 {
		return false
	}
	return strings.EqualFold(phase, "GameStart") || strings.EqualFold(phase, "InProgress")
}

func (a *App) showMatchesOverlay(matches []Match, title string) {
	rows := make([]overlayRow, 0, len(matches))
	for _, m := range matches {
		n := m.Note
		rows = append(rows, overlayRow{Player: m.Player, Note: &n, Reason: m.Reason})
	}
	a.overlayMode = overlayMatches
	if title == "" {
		title = fmt.Sprintf("遇到已记录玩家 (%d)", len(matches))
	} else {
		title = fmt.Sprintf("%s (%d)", title, len(matches))
	}
	a.overlayTitle = title
	a.overlayRows = rows
	a.overlayMessage = ""
	a.showOverlayWindow(false)
}

func (a *App) showRosterOverlay(players []Player, title string, bottomLeft bool) {
	rows := make([]overlayRow, 0, len(players))
	for _, p := range players {
		var notePtr *Note
		if note, ok := a.store.FindForPlayer(p); ok {
			n := note
			notePtr = &n
		}
		rows = append(rows, overlayRow{Player: p, Note: notePtr})
	}
	a.overlayMode = overlayRoster
	a.overlayTitle = title
	a.overlayRows = rows
	a.overlayMessage = ""
	a.showOverlayWindow(bottomLeft)
}

func (a *App) showMessageOverlay(message string) {
	a.overlayMode = overlayMessage
	a.overlayTitle = "小本本"
	a.overlayMessage = message
	a.overlayRows = nil
	a.showOverlayWindow(false)
}

func (a *App) showOverlayWindow(bottomLeft bool) {
	if a.overlayHWND == 0 {
		a.overlayHWND = createWindowEx(
			WS_EX_TOPMOST|WS_EX_TOOLWINDOW,
			overlayClass,
			"小本本",
			WS_POPUP,
			0, 0, 680, 420,
			0,
			0,
			a.instance,
		)
	}
	width := int32(720)
	height := int32(112 + len(a.overlayRows)*58)
	if a.overlayMode == overlayMessage {
		height = 150
	}
	maxHeight := int32(systemMetric(1)) - 96
	if maxHeight > 860 {
		maxHeight = 860
	}
	if height > maxHeight {
		height = maxHeight
	}
	sw := int32(systemMetric(0))
	sh := int32(systemMetric(1))
	x := (sw - width) / 2
	y := int32(72)
	if bottomLeft {
		x = 24
		y = sh - height - 58
		if y < 24 {
			y = 24
		}
	}
	procSetWindowPos.Call(uintptr(a.overlayHWND), uintptr(HWND_TOPMOST), uintptr(x), uintptr(y), uintptr(width), uintptr(height), SWP_NOACTIVATE)
	showWindow(a.overlayHWND, SW_SHOW)
	invalidate(a.overlayHWND)
	procKillTimer.Call(uintptr(a.overlayHWND), 1)
	if !bottomLeft {
		procSetTimer.Call(uintptr(a.overlayHWND), 1, 18000, 0)
	}
}

func (a *App) hideOverlay() {
	if a.overlayHWND != 0 {
		procKillTimer.Call(uintptr(a.overlayHWND), 1)
		showWindow(a.overlayHWND, SW_HIDE)
	}
}

func listBoxAdd(hwnd HWND, text string) {
	p := utf16Ptr(text)
	sendMessage(hwnd, LB_ADDSTRING, 0, uintptr(unsafe.Pointer(p)))
}

func parseIntDefault(text string, fallback int) int {
	text = strings.TrimSpace(text)
	if text == "" {
		return fallback
	}
	var value int
	_, err := fmt.Sscanf(text, "%d", &value)
	if err != nil {
		return fallback
	}
	return value
}

func messageBox(hwnd HWND, text, title string) {
	procMessageBoxW.Call(uintptr(hwnd), uintptr(unsafe.Pointer(utf16Ptr(text))), uintptr(unsafe.Pointer(utf16Ptr(title))), 0)
}

func messageBoxYesNo(hwnd HWND, text, title string) bool {
	ret, _, _ := procMessageBoxW.Call(uintptr(hwnd), uintptr(unsafe.Pointer(utf16Ptr(text))), uintptr(unsafe.Pointer(utf16Ptr(title))), 0x00000004|0x00000020)
	return ret == 6
}

func getStockObject(id int) uintptr {
	ret, _, _ := procGetStockObject.Call(uintptr(id))
	return ret
}

func systemMetric(id int) int {
	ret, _, _ := procGetSystemMetrics.Call(uintptr(id))
	return int(ret)
}

func mainWndProc(hwnd HWND, msg uint32, wParam, lParam uintptr) uintptr {
	if app == nil {
		return defWindowProc(hwnd, msg, wParam, lParam)
	}
	switch msg {
	case WM_SIZE:
		app.layout()
		return 0
	case WM_COMMAND:
		id := int(loword(wParam))
		code := int(hiword(wParam))
		switch id {
		case idSaveButton:
			if code == BN_CLICKED {
				app.saveCurrentNote()
			}
		case idClearButton:
			if code == BN_CLICKED {
				app.clearEditor()
			}
		case idDeleteButton:
			if code == BN_CLICKED {
				app.deleteCurrentNote()
			}
		case idUsePlayerButton:
			if code == BN_CLICKED {
				app.useSelectedPlayer()
			}
		case idRefreshButton:
			if code == BN_CLICKED {
				app.requestSnapshot()
			}
		case idShowOverlayButton:
			if code == BN_CLICKED {
				app.showCurrentOverlay()
			}
		case idNoteList:
			if code == LBN_SELCHANGE || code == LBN_DBLCLK {
				app.loadSelectedNote()
			}
		case idPlayerList:
			if code == LBN_DBLCLK {
				app.useSelectedPlayer()
			}
		}
		return 0
	case WM_HOTKEY:
		if wParam == idHotkeyShow {
			app.showCurrentOverlay()
			return 0
		}
	case wmSnapshotReady:
		if snapshot, ok := app.takePendingSnapshot(); ok {
			app.applySnapshot(snapshot)
		}
		return 0
	case WM_CTLCOLORSTATIC:
		procSetTextColor.Call(wParam, colorTextSoft)
		procSetBkColor.Call(wParam, colorBg)
		return uintptr(app.brushBg)
	case WM_CTLCOLOREDIT, WM_CTLCOLORLISTBOX:
		procSetTextColor.Call(wParam, colorFieldText)
		procSetBkColor.Call(wParam, colorField)
		return uintptr(app.brushEdit)
	case WM_CTLCOLORBTN:
		procSetTextColor.Call(wParam, colorText)
		procSetBkColor.Call(wParam, colorButton)
		return uintptr(app.brushButton)
	case WM_PAINT:
		app.paintMain(hwnd)
		return 0
	case WM_DESTROY:
		procUnregisterHotKey.Call(uintptr(hwnd), idHotkeyShow)
		procPostQuitMessage.Call(0)
		return 0
	}
	return defWindowProc(hwnd, msg, wParam, lParam)
}

func (a *App) paintMain(hwnd HWND) {
	var ps PAINTSTRUCT
	hdc, _, _ := procBeginPaint.Call(uintptr(hwnd), uintptr(unsafe.Pointer(&ps)))
	rc := getClientRect(hwnd)
	procFillRect.Call(hdc, uintptr(unsafe.Pointer(&rc)), uintptr(a.brushBg))
	procSetBkMode.Call(hdc, TRANSPARENT)

	w := rc.Right - rc.Left
	h := rc.Bottom - rc.Top
	pad := int32(24)
	gap := int32(18)
	top := int32(240)

	drawBackgroundLines(HDC(hdc), rc)
	titleRect := RECT{Left: pad, Top: 28, Right: 260, Bottom: 64}
	drawTextStyled(HDC(hdc), "小本本", &titleRect, DT_LEFT|DT_VCENTER|DT_SINGLELINE, a.titleFont, colorText)
	subRect := RECT{Left: pad, Top: 61, Right: w - 280, Bottom: 82}
	drawTextStyled(HDC(hdc), "本地单机玩家评分库；Loading 0-100% 命中提示，游戏中热键评分。", &subRect, DT_LEFT|DT_VCENTER|DT_SINGLELINE|DT_END_ELLIPSIS, a.smallFont, colorMuted)

	cardY := int32(132)
	cardW := (w - pad*2 - gap*2) / 3
	drawMetricCard(HDC(hdc), pad, cardY, cardW, 88, "已记录玩家", fmt.Sprint(len(a.notes)), "保存在 %APPDATA%\\小本本")
	drawMetricCard(HDC(hdc), pad+cardW+gap, cardY, cardW, 88, "负面预警", fmt.Sprint(a.negativeNoteCount()), "Loading 时自动提示")
	drawMetricCard(HDC(hdc), pad+(cardW+gap)*2, cardY, cardW, 88, "评分历史", fmt.Sprint(a.historyEventCount()), "每次保存都是一条记录")

	leftW := int32(330)
	midW := int32(354)
	if w < 1050 {
		leftW = 260
		midW = 280
	} else if w < 1180 {
		leftW = 300
		midW = 318
	}
	panelH := h - top - pad
	paintPanel(HDC(hdc), pad, top, leftW, panelH, "当前 / 上一局玩家")
	paintPanel(HDC(hdc), pad+leftW+gap, top, midW, panelH, "本地记录")
	rightX := pad + leftW + gap + midW + gap
	paintPanel(HDC(hdc), rightX, top, w-rightX-pad, panelH, "评分与评价")
	drawFieldLabel(HDC(hdc), rightX+18, top+62, "游戏名")
	drawFieldLabel(HDC(hdc), rightX+18, top+110, "Tag / 评分")
	drawFieldLabel(HDC(hdc), rightX+18, top+158, "短评")
	drawFieldLabel(HDC(hdc), rightX+18, top+206, "评价")

	procEndPaint.Call(uintptr(hwnd), uintptr(unsafe.Pointer(&ps)))
}

func paintPanel(hdc HDC, x, y, w, h int32, title string) {
	drawRoundedRect(hdc, x, y, w, h, 18, colorPanel, colorGoldDark)
	fillRectColor(hdc, x+16, y+1, w-32, 3, colorGold)
	titleRect := RECT{Left: x + 18, Top: y + 14, Right: x + w - 18, Bottom: y + 44}
	drawTextStyled(hdc, title, &titleRect, DT_LEFT|DT_VCENTER|DT_SINGLELINE, app.boldFont, colorText)
}

func drawFieldLabel(hdc HDC, x, y int32, text string) {
	rc := RECT{Left: x, Top: y, Right: x + 92, Bottom: y + 32}
	drawTextStyled(hdc, text, &rc, DT_LEFT|DT_VCENTER|DT_SINGLELINE, app.font, colorMuted)
}

func drawMetricCard(hdc HDC, x, y, w, h int32, title, value, sub string) {
	drawRoundedRect(hdc, x, y, w, h, 16, colorPanel, colorGoldDark)
	fillRectColor(hdc, x+16, y+1, w-32, 3, colorGold)
	titleRect := RECT{Left: x + 20, Top: y + 16, Right: x + w - 20, Bottom: y + 38}
	drawTextStyled(hdc, title, &titleRect, DT_LEFT|DT_VCENTER|DT_SINGLELINE, app.smallFont, colorMuted)
	valueRect := RECT{Left: x + 20, Top: y + 40, Right: x + 108, Bottom: y + h - 14}
	drawTextStyled(hdc, value, &valueRect, DT_LEFT|DT_VCENTER|DT_SINGLELINE, app.titleFont, colorText)
	subRect := RECT{Left: x + 112, Top: y + 47, Right: x + w - 20, Bottom: y + h - 16}
	subColor := colorTeal
	if title == "负面预警" {
		subColor = colorRed
	}
	drawTextStyled(hdc, sub, &subRect, DT_LEFT|DT_VCENTER|DT_SINGLELINE|DT_END_ELLIPSIS, app.smallFont, subColor)
}

func drawBackgroundLines(hdc HDC, rc RECT) {
	pen := createPen(1, rgb(25, 31, 42))
	oldPen, _, _ := procSelectObject.Call(uintptr(hdc), uintptr(pen))
	h := rc.Bottom - rc.Top
	w := rc.Right - rc.Left
	for x := int32(0); x < w; x += 72 {
		procMoveToEx.Call(uintptr(hdc), uintptr(x), 0, 0)
		endX := x + h/3
		if endX > w {
			endX = w
		}
		procLineTo.Call(uintptr(hdc), uintptr(endX), uintptr(h))
	}
	procSelectObject.Call(uintptr(hdc), oldPen)
	procDeleteObject.Call(uintptr(pen))
}

func fillRectColor(hdc HDC, x, y, w, h int32, color uintptr) {
	brush := createBrush(color)
	rc := RECT{Left: x, Top: y, Right: x + w, Bottom: y + h}
	procFillRect.Call(uintptr(hdc), uintptr(unsafe.Pointer(&rc)), uintptr(brush))
	procDeleteObject.Call(uintptr(brush))
}

func drawRoundedRect(hdc HDC, x, y, w, h, radius int32, fill, outline uintptr) {
	brush := createBrush(fill)
	pen := createPen(1, outline)
	oldBrush, _, _ := procSelectObject.Call(uintptr(hdc), uintptr(brush))
	oldPen, _, _ := procSelectObject.Call(uintptr(hdc), uintptr(pen))
	procRoundRect.Call(uintptr(hdc), uintptr(x), uintptr(y), uintptr(x+w), uintptr(y+h), uintptr(radius), uintptr(radius))
	procSelectObject.Call(uintptr(hdc), oldPen)
	procSelectObject.Call(uintptr(hdc), oldBrush)
	procDeleteObject.Call(uintptr(pen))
	procDeleteObject.Call(uintptr(brush))
}

func drawTextStyled(hdc HDC, text string, rc *RECT, flags uint32, font HFONT, color uintptr) {
	oldFont, _, _ := procSelectObject.Call(uintptr(hdc), uintptr(font))
	procSetTextColor.Call(uintptr(hdc), color)
	drawText(hdc, text, rc, flags)
	procSelectObject.Call(uintptr(hdc), oldFont)
}

func (a *App) negativeNoteCount() int {
	count := 0
	for _, note := range a.notes {
		rating := note.Rating
		if event, ok := latestEventForAuthor(note, a.store.OwnerID); ok {
			rating = event.Rating
		}
		if rating < 0 {
			count++
		}
	}
	return count
}

func (a *App) historyEventCount() int {
	count := 0
	for _, note := range a.notes {
		if len(note.History) == 0 && ratingCount(note) > 0 {
			count++
			continue
		}
		count += len(note.History)
	}
	return count
}

func overlayWndProc(hwnd HWND, msg uint32, wParam, lParam uintptr) uintptr {
	if app == nil {
		return defWindowProc(hwnd, msg, wParam, lParam)
	}
	switch msg {
	case WM_PAINT:
		app.paintOverlay(hwnd)
		return 0
	case WM_LBUTTONDOWN:
		x, y := signedLoword(lParam), signedHiword(lParam)
		for _, row := range app.overlayRows {
			if y >= row.Top && y <= row.Bottom {
				app.hideOverlay()
				app.editPlayer(row.Player)
				return 0
			}
		}
		rc := getClientRect(hwnd)
		if y < 48 || x > rc.Right-58 {
			app.hideOverlay()
			return 0
		}
	case WM_TIMER:
		app.hideOverlay()
		return 0
	}
	return defWindowProc(hwnd, msg, wParam, lParam)
}

func (a *App) paintOverlay(hwnd HWND) {
	var ps PAINTSTRUCT
	hdc, _, _ := procBeginPaint.Call(uintptr(hwnd), uintptr(unsafe.Pointer(&ps)))
	rc := getClientRect(hwnd)
	bg := createBrush(colorBg2)
	procFillRect.Call(hdc, uintptr(unsafe.Pointer(&rc)), uintptr(bg))
	procDeleteObject.Call(uintptr(bg))
	procSetBkMode.Call(hdc, TRANSPARENT)
	drawRoundedRect(HDC(hdc), 0, 0, rc.Right, rc.Bottom, 18, colorPanel, colorGoldDark)
	fillRectColor(HDC(hdc), 18, 1, rc.Right-36, 4, colorGold)

	header := RECT{Left: 24, Top: 18, Right: rc.Right - 62, Bottom: 48}
	drawTextStyled(HDC(hdc), a.overlayTitle, &header, DT_LEFT|DT_VCENTER|DT_SINGLELINE|DT_END_ELLIPSIS, a.boldFont, colorText)
	closeRect := RECT{Left: rc.Right - 48, Top: 16, Right: rc.Right - 20, Bottom: 44}
	drawTextStyled(HDC(hdc), "X", &closeRect, DT_CENTER|DT_VCENTER|DT_SINGLELINE, a.boldFont, colorMuted)
	subtitle := "点击玩家打开评分编辑"
	if a.overlayMode == overlayMatches {
		subtitle = "本地记录命中；进入游戏后仍可按 F8 呼出"
	}
	subRect := RECT{Left: 24, Top: 48, Right: rc.Right - 24, Bottom: 70}
	drawTextStyled(HDC(hdc), subtitle, &subRect, DT_LEFT|DT_VCENTER|DT_SINGLELINE|DT_END_ELLIPSIS, a.smallFont, colorMuted)

	if a.overlayMode == overlayMessage {
		body := RECT{Left: 24, Top: 82, Right: rc.Right - 24, Bottom: rc.Bottom - 18}
		drawTextStyled(HDC(hdc), a.overlayMessage, &body, DT_LEFT|DT_WORDBREAK, a.font, colorTextSoft)
		procEndPaint.Call(uintptr(hwnd), uintptr(unsafe.Pointer(&ps)))
		return
	}

	y := int32(82)
	for i := range a.overlayRows {
		row := &a.overlayRows[i]
		row.Top = y
		row.Bottom = y + 50
		rowFill := colorPanel2
		outline := colorLine
		if row.Note != nil {
			rowFill = colorGoldDark
			outline = colorGold
		}
		drawRoundedRect(HDC(hdc), 18, y, rc.Right-36, 50, 12, rowFill, outline)

		name := playerRiotID(row.Player)
		if row.Player.Champion != "" {
			name += "  " + row.Player.Champion
		}
		nameRect := RECT{Left: 34, Top: y + 6, Right: rc.Right - 104, Bottom: y + 26}
		drawTextStyled(HDC(hdc), name, &nameRect, DT_LEFT|DT_VCENTER|DT_SINGLELINE|DT_END_ELLIPSIS, a.boldFont, colorText)

		detail := "点击评分/写评价"
		if row.Note != nil {
			detail = a.noteOverlayDetail(*row.Note)
		}
		if row.Reason != "" {
			detail += " | " + row.Reason
		}
		detailRect := RECT{Left: 34, Top: y + 27, Right: rc.Right - 104, Bottom: y + 46}
		drawTextStyled(HDC(hdc), detail, &detailRect, DT_LEFT|DT_VCENTER|DT_SINGLELINE|DT_END_ELLIPSIS, a.smallFont, colorTextSoft)
		if row.Note != nil {
			rating := noteLatestRating(*row.Note, a.store.OwnerID)
			drawScorePill(HDC(hdc), rc.Right-82, y+13, 46, 24, rating)
		}
		y += 58
	}

	procEndPaint.Call(uintptr(hwnd), uintptr(unsafe.Pointer(&ps)))
}

func noteLatestRating(note Note, ownerID string) int {
	if event, ok := latestEventForAuthor(note, ownerID); ok {
		return event.Rating
	}
	if event, ok := latestAnyEvent(note); ok {
		return event.Rating
	}
	return note.Rating
}

func drawScorePill(hdc HDC, x, y, w, h int32, rating int) {
	color := colorMuted
	fill := colorField
	if rating > 0 {
		color = colorTeal
		fill = rgb(9, 45, 40)
	} else if rating < 0 {
		color = colorRed
		fill = rgb(53, 18, 26)
	}
	drawRoundedRect(hdc, x, y, w, h, 16, fill, color)
	rc := RECT{Left: x, Top: y, Right: x + w, Bottom: y + h}
	drawTextStyled(hdc, ratingText(rating), &rc, DT_CENTER|DT_VCENTER|DT_SINGLELINE, app.smallFont, color)
}

func drawText(hdc HDC, text string, rc *RECT, flags uint32) {
	p := utf16Ptr(text)
	procDrawTextW.Call(uintptr(hdc), uintptr(unsafe.Pointer(p)), ^uintptr(0), uintptr(unsafe.Pointer(rc)), uintptr(flags))
}
