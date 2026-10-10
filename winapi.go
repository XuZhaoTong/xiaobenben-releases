package main

import (
	"syscall"
	"unsafe"
)

type (
	HWND      uintptr
	HINSTANCE uintptr
	HICON     uintptr
	HCURSOR   uintptr
	HBRUSH    uintptr
	HFONT     uintptr
	HDC       uintptr
	HMENU     uintptr
	HPEN      uintptr
)

type POINT struct {
	X int32
	Y int32
}

type RECT struct {
	Left   int32
	Top    int32
	Right  int32
	Bottom int32
}

type MSG struct {
	Hwnd    HWND
	Message uint32
	WParam  uintptr
	LParam  uintptr
	Time    uint32
	Pt      POINT
}

type WNDCLASSEX struct {
	Size       uint32
	Style      uint32
	WndProc    uintptr
	ClsExtra   int32
	WndExtra   int32
	Instance   HINSTANCE
	Icon       HICON
	Cursor     HCURSOR
	Background HBRUSH
	MenuName   *uint16
	ClassName  *uint16
	IconSm     HICON
}

type PAINTSTRUCT struct {
	Hdc         HDC
	Erase       int32
	RcPaint     RECT
	Restore     int32
	IncUpdate   int32
	RgbReserved [32]byte
}

const (
	CW_USEDEFAULT = ^uintptr(0x7fffffff)

	WS_OVERLAPPED       = 0x00000000
	WS_POPUP            = 0x80000000
	WS_CHILD            = 0x40000000
	WS_MINIMIZE         = 0x20000000
	WS_VISIBLE          = 0x10000000
	WS_DISABLED         = 0x08000000
	WS_CLIPSIBLINGS     = 0x04000000
	WS_CLIPCHILDREN     = 0x02000000
	WS_MAXIMIZE         = 0x01000000
	WS_CAPTION          = 0x00C00000
	WS_BORDER           = 0x00800000
	WS_DLGFRAME         = 0x00400000
	WS_VSCROLL          = 0x00200000
	WS_HSCROLL          = 0x00100000
	WS_SYSMENU          = 0x00080000
	WS_THICKFRAME       = 0x00040000
	WS_GROUP            = 0x00020000
	WS_TABSTOP          = 0x00010000
	WS_MINIMIZEBOX      = 0x00020000
	WS_MAXIMIZEBOX      = 0x00010000
	WS_OVERLAPPEDWINDOW = WS_OVERLAPPED | WS_CAPTION | WS_SYSMENU | WS_THICKFRAME | WS_MINIMIZEBOX | WS_MAXIMIZEBOX

	WS_EX_TOPMOST    = 0x00000008
	WS_EX_TOOLWINDOW = 0x00000080
	WS_EX_APPWINDOW  = 0x00040000
	WS_EX_CLIENTEDGE = 0x00000200

	BS_PUSHBUTTON    = 0x00000000
	BS_DEFPUSHBUTTON = 0x00000001
	BS_FLAT          = 0x00008000
	LBS_NOTIFY       = 0x00000001
	SS_ENDELLIPSIS   = 0x00004000
	ES_LEFT          = 0x00000000
	ES_MULTILINE     = 0x00000004
	ES_AUTOVSCROLL   = 0x00000040
	ES_AUTOHSCROLL   = 0x00000080
	ES_WANTRETURN    = 0x00001000

	WM_CREATE          = 0x0001
	WM_DESTROY         = 0x0002
	WM_MOVE            = 0x0003
	WM_SIZE            = 0x0005
	WM_PAINT           = 0x000F
	WM_CLOSE           = 0x0010
	WM_COMMAND         = 0x0111
	WM_TIMER           = 0x0113
	WM_HOTKEY          = 0x0312
	WM_LBUTTONDOWN     = 0x0201
	WM_CTLCOLORMSGBOX  = 0x0132
	WM_CTLCOLOREDIT    = 0x0133
	WM_CTLCOLORLISTBOX = 0x0134
	WM_CTLCOLORBTN     = 0x0135
	WM_CTLCOLORSTATIC  = 0x0138
	WM_SETFONT         = 0x0030
	WM_SETTEXT         = 0x000C
	WM_GETTEXT         = 0x000D
	WM_GETTEXTLENGTH   = 0x000E
	WM_USER            = 0x0400
	WM_APP             = 0x8000

	LB_ADDSTRING     = 0x0180
	LB_RESETCONTENT  = 0x0184
	LB_SETCURSEL     = 0x0186
	LB_GETCURSEL     = 0x0188
	LB_GETCOUNT      = 0x018B
	LB_SETITEMHEIGHT = 0x01A0
	LBN_SELCHANGE    = 1
	LBN_DBLCLK       = 2
	BN_CLICKED       = 0

	SW_HIDE       = 0
	SW_SHOWNORMAL = 1
	SW_SHOW       = 5

	SWP_NOSIZE     = 0x0001
	SWP_NOMOVE     = 0x0002
	SWP_NOZORDER   = 0x0004
	SWP_NOACTIVATE = 0x0010
	HWND_TOPMOST   = ^uintptr(0)
	HWND_NOTOPMOST = ^uintptr(1)

	MOD_ALT     = 0x0001
	MOD_CONTROL = 0x0002
	MOD_SHIFT   = 0x0004

	COLOR_WINDOW = 5
	IDC_ARROW    = 32512
	IDI_APP      = 1

	DT_TOP          = 0x00000000
	DT_LEFT         = 0x00000000
	DT_CENTER       = 0x00000001
	DT_RIGHT        = 0x00000002
	DT_VCENTER      = 0x00000004
	DT_SINGLELINE   = 0x00000020
	DT_WORDBREAK    = 0x00000010
	DT_END_ELLIPSIS = 0x00008000
	TRANSPARENT     = 1

	DEFAULT_GUI_FONT = 17
	NULL_BRUSH       = 5
	PS_SOLID         = 0
	FW_NORMAL        = 400
	FW_SEMIBOLD      = 600
	FW_BOLD          = 700
)

var (
	kernel32 = syscall.NewLazyDLL("kernel32.dll")
	user32   = syscall.NewLazyDLL("user32.dll")
	gdi32    = syscall.NewLazyDLL("gdi32.dll")

	procGetModuleHandleW = kernel32.NewProc("GetModuleHandleW")

	procRegisterClassExW     = user32.NewProc("RegisterClassExW")
	procCreateWindowExW      = user32.NewProc("CreateWindowExW")
	procDefWindowProcW       = user32.NewProc("DefWindowProcW")
	procDestroyWindow        = user32.NewProc("DestroyWindow")
	procShowWindow           = user32.NewProc("ShowWindow")
	procUpdateWindow         = user32.NewProc("UpdateWindow")
	procGetMessageW          = user32.NewProc("GetMessageW")
	procTranslateMessage     = user32.NewProc("TranslateMessage")
	procDispatchMessageW     = user32.NewProc("DispatchMessageW")
	procPostQuitMessage      = user32.NewProc("PostQuitMessage")
	procPostMessageW         = user32.NewProc("PostMessageW")
	procLoadCursorW          = user32.NewProc("LoadCursorW")
	procLoadIconW            = user32.NewProc("LoadIconW")
	procSendMessageW         = user32.NewProc("SendMessageW")
	procSetWindowTextW       = user32.NewProc("SetWindowTextW")
	procGetWindowTextW       = user32.NewProc("GetWindowTextW")
	procGetWindowTextLengthW = user32.NewProc("GetWindowTextLengthW")
	procMoveWindow           = user32.NewProc("MoveWindow")
	procGetClientRect        = user32.NewProc("GetClientRect")
	procSetWindowPos         = user32.NewProc("SetWindowPos")
	procInvalidateRect       = user32.NewProc("InvalidateRect")
	procBeginPaint           = user32.NewProc("BeginPaint")
	procEndPaint             = user32.NewProc("EndPaint")
	procRegisterHotKey       = user32.NewProc("RegisterHotKey")
	procUnregisterHotKey     = user32.NewProc("UnregisterHotKey")
	procMessageBoxW          = user32.NewProc("MessageBoxW")
	procSetTimer             = user32.NewProc("SetTimer")
	procKillTimer            = user32.NewProc("KillTimer")
	procGetSystemMetrics     = user32.NewProc("GetSystemMetrics")
	procSetFocus             = user32.NewProc("SetFocus")
	procSetProcessDPIAware   = user32.NewProc("SetProcessDPIAware")

	procCreateSolidBrush = gdi32.NewProc("CreateSolidBrush")
	procCreatePen        = gdi32.NewProc("CreatePen")
	procCreateFontW      = gdi32.NewProc("CreateFontW")
	procDeleteObject     = gdi32.NewProc("DeleteObject")
	procSetBkMode        = gdi32.NewProc("SetBkMode")
	procSetBkColor       = gdi32.NewProc("SetBkColor")
	procSetTextColor     = gdi32.NewProc("SetTextColor")
	procGetStockObject   = gdi32.NewProc("GetStockObject")
	procSelectObject     = gdi32.NewProc("SelectObject")
	procRectangle        = gdi32.NewProc("Rectangle")
	procRoundRect        = gdi32.NewProc("RoundRect")
	procMoveToEx         = gdi32.NewProc("MoveToEx")
	procLineTo           = gdi32.NewProc("LineTo")
	procFillRect         = user32.NewProc("FillRect")
	procDrawTextW        = user32.NewProc("DrawTextW")
)

func getModuleHandle() HINSTANCE {
	ret, _, _ := procGetModuleHandleW.Call(0)
	return HINSTANCE(ret)
}

func setProcessDPIAware() {
	procSetProcessDPIAware.Call()
}

func loadIcon(instance HINSTANCE, id uintptr) HICON {
	ret, _, _ := procLoadIconW.Call(uintptr(instance), id)
	return HICON(ret)
}

func loadCursor(id uintptr) HCURSOR {
	ret, _, _ := procLoadCursorW.Call(0, id)
	return HCURSOR(ret)
}

func utf16Ptr(s string) *uint16 {
	p, _ := syscall.UTF16PtrFromString(s)
	return p
}

func createWindowEx(exStyle uint32, class, title string, style uint32, x, y, w, h int32, parent HWND, menu HMENU, instance HINSTANCE) HWND {
	ret, _, _ := procCreateWindowExW.Call(
		uintptr(exStyle),
		uintptr(unsafe.Pointer(utf16Ptr(class))),
		uintptr(unsafe.Pointer(utf16Ptr(title))),
		uintptr(style),
		uintptr(x), uintptr(y), uintptr(w), uintptr(h),
		uintptr(parent),
		uintptr(menu),
		uintptr(instance),
		0,
	)
	return HWND(ret)
}

func defWindowProc(hwnd HWND, msg uint32, wParam, lParam uintptr) uintptr {
	ret, _, _ := procDefWindowProcW.Call(uintptr(hwnd), uintptr(msg), wParam, lParam)
	return ret
}

func setWindowText(hwnd HWND, text string) {
	procSetWindowTextW.Call(uintptr(hwnd), uintptr(unsafe.Pointer(utf16Ptr(text))))
}

func getWindowText(hwnd HWND) string {
	length, _, _ := procGetWindowTextLengthW.Call(uintptr(hwnd))
	if length == 0 {
		return ""
	}
	buf := make([]uint16, length+1)
	procGetWindowTextW.Call(uintptr(hwnd), uintptr(unsafe.Pointer(&buf[0])), length+1)
	return syscall.UTF16ToString(buf)
}

func sendMessage(hwnd HWND, msg uint32, wParam, lParam uintptr) uintptr {
	ret, _, _ := procSendMessageW.Call(uintptr(hwnd), uintptr(msg), wParam, lParam)
	return ret
}

func showWindow(hwnd HWND, cmd int32) {
	procShowWindow.Call(uintptr(hwnd), uintptr(cmd))
}

func moveWindow(hwnd HWND, x, y, w, h int32, repaint bool) {
	var rp uintptr
	if repaint {
		rp = 1
	}
	procMoveWindow.Call(uintptr(hwnd), uintptr(x), uintptr(y), uintptr(w), uintptr(h), rp)
}

func getClientRect(hwnd HWND) RECT {
	var r RECT
	procGetClientRect.Call(uintptr(hwnd), uintptr(unsafe.Pointer(&r)))
	return r
}

func invalidate(hwnd HWND) {
	procInvalidateRect.Call(uintptr(hwnd), 0, 1)
}

func rgb(r, g, b byte) uintptr {
	return uintptr(r) | uintptr(g)<<8 | uintptr(b)<<16
}

func createBrush(color uintptr) HBRUSH {
	ret, _, _ := procCreateSolidBrush.Call(color)
	return HBRUSH(ret)
}

func createPen(width int32, color uintptr) HPEN {
	ret, _, _ := procCreatePen.Call(PS_SOLID, uintptr(width), color)
	return HPEN(ret)
}

func createUIFont(height int32, weight int32) HFONT {
	ret, _, _ := procCreateFontW.Call(
		uintptr(height),
		0, 0, 0,
		uintptr(weight),
		0, 0, 0,
		1,
		0, 0, 5, 0,
		uintptr(unsafe.Pointer(utf16Ptr("Microsoft YaHei UI"))),
	)
	return HFONT(ret)
}

func loword(v uintptr) uint16 {
	return uint16(v & 0xffff)
}

func hiword(v uintptr) uint16 {
	return uint16((v >> 16) & 0xffff)
}

func signedLoword(v uintptr) int32 {
	return int32(int16(v & 0xffff))
}

func signedHiword(v uintptr) int32 {
	return int32(int16((v >> 16) & 0xffff))
}
