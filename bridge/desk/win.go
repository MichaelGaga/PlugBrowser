//go:build windows

package main

// Windows' own side: which windows are open, whose they are, and keys and clicks for apps that take nothing else.

import (
	"errors"
	"path/filepath"
	"strings"
	"syscall"
	"time"
	"unsafe"
)

var (
	user32      = syscall.NewLazyDLL("user32.dll")
	kernel32    = syscall.NewLazyDLL("kernel32.dll")
	dwm         = syscall.NewLazyDLL("dwmapi.dll")
	version     = syscall.NewLazyDLL("version.dll")
	enumWindows = user32.NewProc("EnumWindows")
	isVisible   = user32.NewProc("IsWindowVisible")
	isIconic    = user32.NewProc("IsIconic")
	isWindow    = user32.NewProc("IsWindow")
	getText     = user32.NewProc("GetWindowTextW")
	getClass    = user32.NewProc("GetClassNameW")
	getPid      = user32.NewProc("GetWindowThreadProcessId")
	getWin      = user32.NewProc("GetWindow")
	getAncestor = user32.NewProc("GetAncestor")
	getLong     = user32.NewProc("GetWindowLongPtrW")
	getFront    = user32.NewProc("GetForegroundWindow")
	setFront    = user32.NewProc("SetForegroundWindow")
	showWindow  = user32.NewProc("ShowWindow")
	showAsync   = user32.NewProc("ShowWindowAsync")
	postMessage = user32.NewProc("PostMessageW")
	sendInput   = user32.NewProc("SendInput")
	getCursor   = user32.NewProc("GetCursorPos")
	setCursor   = user32.NewProc("SetCursorPos")
	fromPoint   = user32.NewProc("WindowFromPoint")
	dpiAware    = user32.NewProc("SetProcessDpiAwarenessContext")
	attach      = user32.NewProc("AttachThreadInput")
	keyScan     = user32.NewProc("VkKeyScanW")
	dwmGet      = dwm.NewProc("DwmGetWindowAttribute")
	openProcess = kernel32.NewProc("OpenProcess")
	imageName   = kernel32.NewProc("QueryFullProcessImageNameW")
	thisThread  = kernel32.NewProc("GetCurrentThreadId")
	infoSize    = version.NewProc("GetFileVersionInfoSizeW")
	infoGet     = version.NewProc("GetFileVersionInfoW")
	infoQuery   = version.NewProc("VerQueryValueW")
)

type window struct {
	Id        uint64 `json:"id"`
	Title     string `json:"title"`
	App       string `json:"app"`
	Exe       string `json:"exe"`
	Path      string `json:"path"`
	Pid       uint32 `json:"pid"`
	Class     string `json:"class"`
	Minimised bool   `json:"minimised,omitempty"`
	Front     bool   `json:"front,omitempty"`
	owner     uintptr
}

func text(p *syscall.LazyProc, w uintptr) string {
	var b [512]uint16
	n, _, _ := p.Call(w, uintptr(unsafe.Pointer(&b[0])), 512)
	return syscall.UTF16ToString(b[:n])
}
func yes(p *syscall.LazyProc, a ...uintptr) bool { r, _, _ := p.Call(a...); return r != 0 }
func cloaked(w uintptr) bool { // on another desktop, or a Store app that isn't really there
	var c uint32
	dwmGet.Call(w, 14, uintptr(unsafe.Pointer(&c)), 4)
	return c != 0
}
func pidOf(w uintptr) uint32 {
	var p uint32
	getPid.Call(w, uintptr(unsafe.Pointer(&p)))
	return p
}

var paths, names = map[uint32]string{}, map[string]string{}

func pathOf(pid uint32) string {
	h, _, _ := openProcess.Call(0x1000, 0, uintptr(pid))
	if h == 0 {
		return ""
	}
	defer syscall.CloseHandle(syscall.Handle(h))
	var b [1024]uint16
	n := uint32(1024)
	imageName.Call(h, 0, uintptr(unsafe.Pointer(&b[0])), uintptr(unsafe.Pointer(&n)))
	return syscall.UTF16ToString(b[:n])
}

// / The name a program gives itself, such as "Windows Explorer", or its file's name.
func nameOf(path string) string {
	if n, ok := names[path]; ok {
		return n
	}
	n := strings.TrimSuffix(filepath.Base(path), filepath.Ext(path))
	p, _ := syscall.UTF16PtrFromString(path)
	if size, _, _ := infoSize.Call(uintptr(unsafe.Pointer(p)), 0); size > 0 {
		b := make([]byte, size)
		if yes(infoGet, uintptr(unsafe.Pointer(p)), 0, size, uintptr(unsafe.Pointer(&b[0]))) {
			var at uintptr
			var l uint32
			ask := func(s string) bool {
				q, _ := syscall.UTF16PtrFromString(s)
				return yes(infoQuery, uintptr(unsafe.Pointer(&b[0])), uintptr(unsafe.Pointer(q)), uintptr(unsafe.Pointer(&at)), uintptr(unsafe.Pointer(&l))) && l > 0
			}
			lang := "040904b0"
			if ask(`\VarFileInfo\Translation`) && l >= 4 {
				t := unsafe.Slice((*uint16)(unsafe.Pointer(at)), 2)
				lang = hex4(t[0]) + hex4(t[1])
			}
			if ask(`\StringFileInfo\` + lang + `\FileDescription`) {
				if s := strings.TrimSpace(syscall.UTF16ToString(unsafe.Slice((*uint16)(unsafe.Pointer(at)), int(l)))); s != "" {
					n = s
				}
			}
		}
	}
	if n == "Windows Explorer" { // what people call it
		n = "File Explorer"
	}
	names[path] = n
	return n
}
func hex4(v uint16) string {
	const d = "0123456789abcdef"
	return string([]byte{d[v>>12], d[v>>8&15], d[v>>4&15], d[v&15]})
}

// / Every window that shows, front to back, with the ones that belong to another (dialogs, menus) kept apart by owner.
func windows() []window {
	var all []uintptr
	cb := syscall.NewCallback(func(w, _ uintptr) uintptr { all = append(all, w); return 1 })
	enumWindows.Call(cb, 0)
	front, _, _ := getFront.Call()
	var out []window
	for _, w := range all {
		if !yes(isVisible, w) || cloaked(w) {
			continue
		}
		c := text(getClass, w)
		if c == "Progman" || c == "WorkerW" || c == "Shell_TrayWnd" || c == "Shell_SecondaryTrayWnd" || c == "Windows.UI.Core.CoreWindow" {
			continue
		}
		pid := pidOf(w)
		path := pathOf(pid)
		o, _, _ := getWin.Call(w, 4)
		out = append(out, window{Id: uint64(w), Title: text(getText, w), Class: c, Pid: pid, Path: path, Exe: strings.ToLower(filepath.Base(path)), App: nameOf(path), Minimised: yes(isIconic, w), Front: w == front, owner: o})
	}
	return out
}

// / The main windows a person would count, without tips and helper windows.
func open() []window {
	var out []window
	for _, w := range windows() {
		ex, _, _ := getLong.Call(uintptr(w.Id), ^uintptr(19)) // GWL_EXSTYLE
		if w.Title == "" || w.owner != 0 && ex&0x40000 == 0 || ex&0x80 != 0 {
			continue
		}
		out = append(out, w)
	}
	return out
}

// / A window with its dialogs and open menus, the newest first.
func family(w uintptr) []uintptr {
	pid, out := pidOf(w), []uintptr{}
	for _, x := range windows() {
		h := uintptr(x.Id)
		if h == w || x.Pid != pid {
			continue
		}
		up := x.owner
		for up != 0 && up != w {
			up, _, _ = getWin.Call(up, 4)
		}
		if up == w || x.Class == "#32768" {
			out = append(out, h)
		}
	}
	return append(out, w)
}

var errFront = errors.New("Windows wouldn't bring that window to the front, so nothing was pressed. The person may be typing somewhere else. Try again in a moment, or use click_app or type_in_app, which don't need it")

// / Brings a window to the front, and says which one was there.
func bring(w uintptr) (uintptr, error) {
	was, _, _ := getFront.Call()
	if yes(isIconic, w) {
		showWindow.Call(w, 9)
		time.Sleep(250 * time.Millisecond)
	}
	for i := 0; i < 6; i++ {
		if f, _, _ := getFront.Call(); related(f, w) {
			return was, nil
		}
		me, _, _ := thisThread.Call()
		f, _, _ := getFront.Call()
		other, _, _ := getPid.Call(f, 0)
		if other != 0 && other != me {
			attach.Call(me, other, 1)
		}
		if i > 1 { // Windows lets a program take the front after a key of its own
			press([]uint16{0x87}, true)
			press([]uint16{0x87}, false)
		}
		setFront.Call(w)
		if other != 0 && other != me {
			attach.Call(me, other, 0)
		}
		time.Sleep(120 * time.Millisecond)
	}
	return was, errFront
}
func related(f, w uintptr) bool {
	if f == 0 {
		return false
	}
	for _, h := range family(w) {
		if h == f {
			return true
		}
	}
	return false
}

type input struct {
	kind uint32
	_    uint32
	b    [32]byte
}
type key struct {
	vk, scan    uint16
	flags, time uint32
	extra       uintptr
}
type mouse struct {
	x, y              int32
	data, flags, time uint32
	extra             uintptr
}

func send(in []input) bool {
	if len(in) == 0 {
		return true
	}
	n, _, _ := sendInput.Call(uintptr(len(in)), uintptr(unsafe.Pointer(&in[0])), unsafe.Sizeof(in[0]))
	return int(n) == len(in)
}

var far = map[uint16]bool{0x21: true, 0x22: true, 0x23: true, 0x24: true, 0x25: true, 0x26: true, 0x27: true, 0x28: true, 0x2d: true, 0x2e: true, 0x5b: true, 0x5d: true}

func press(vks []uint16, down bool) bool {
	var in []input
	for _, v := range vks {
		i := input{kind: 1}
		k := (*key)(unsafe.Pointer(&i.b[0]))
		k.vk = v
		if far[v] {
			k.flags |= 1
		}
		if !down {
			k.flags |= 2
		}
		in = append(in, i)
	}
	return send(in)
}
func write(s string) bool {
	for _, r := range syscall.StringToUTF16(s) {
		if r == 0 {
			break
		}
		if r == '\r' {
			continue
		}
		if r == '\n' {
			if !press([]uint16{13}, true) || !press([]uint16{13}, false) {
				return false
			}
			continue
		}
		var in []input
		for _, f := range []uint32{4, 6} {
			i := input{kind: 1}
			k := (*key)(unsafe.Pointer(&i.b[0]))
			k.scan, k.flags = r, f
			in = append(in, i)
		}
		if !send(in) {
			return false
		}
		time.Sleep(2 * time.Millisecond)
	}
	return true
}

var keys = map[string]uint16{"enter": 13, "return": 13, "escape": 27, "esc": 27, "tab": 9, "space": 32, "backspace": 8, "delete": 46, "del": 46, "insert": 45, "home": 36, "end": 35, "pageup": 33, "pagedown": 34, "arrowleft": 37, "left": 37, "arrowup": 38, "up": 38, "arrowright": 39, "right": 39, "arrowdown": 40, "down": 40, "menu": 0x5d, "ctrl": 17, "control": 17, "alt": 18, "shift": 16}

// / Turns "Ctrl+Shift+S" into Windows' key numbers.
func chord(s string) ([]uint16, error) {
	var out []uint16
	parts := strings.Split(s, "+")
	if strings.HasSuffix(s, "++") || s == "+" {
		parts = append(strings.Split(strings.TrimSuffix(strings.TrimSuffix(s, "+"), "+"), "+"), "+")
	}
	for i, p := range parts {
		p = strings.TrimSpace(p)
		if p == "" && len(parts) > 1 {
			continue
		}
		if p == "" {
			p = "space"
		}
		l := strings.ToLower(p)
		if v, ok := keys[l]; ok {
			out = append(out, v)
			continue
		}
		if len(l) > 1 && l[0] == 'f' {
			n := 0
			for _, c := range l[1:] {
				if c < '0' || c > '9' {
					n = 99
					break
				}
				n = n*10 + int(c-'0')
			}
			if n >= 1 && n <= 12 {
				out = append(out, uint16(0x6f+n))
				continue
			}
		}
		if r := []rune(p); len(r) == 1 && i == len(parts)-1 {
			v, _, _ := keyScan.Call(uintptr(r[0]))
			if len(parts) > 1 {
				v, _, _ = keyScan.Call(uintptr([]rune(l)[0]))
			}
			if int16(v) != -1 {
				if v>>8&1 == 1 {
					out = append(out, 16)
				}
				out = append(out, uint16(v&0xff))
				continue
			}
		}
		return nil, errors.New("there's no key called " + p)
	}
	if len(out) == 0 {
		return nil, errors.New("say which key")
	}
	return out, nil
}

type point struct{ x, y int32 }

// / A real click, for things that take nothing else. The mouse goes back to where it was.
func click(w uintptr, x, y int32, right bool, times int) error {
	at, _, _ := fromPoint.Call(uintptr(uint32(x)) | uintptr(uint32(y))<<32)
	top, _, _ := getAncestor.Call(at, 2)
	if !related(top, w) {
		return errors.New("something else is on top of it")
	}
	var old point
	getCursor.Call(uintptr(unsafe.Pointer(&old)))
	setCursor.Call(uintptr(x), uintptr(y))
	time.Sleep(60 * time.Millisecond)
	d, u := uint32(2), uint32(4)
	if right {
		d, u = 8, 16
	}
	good := true
	for ; times > 0; times-- {
		for _, f := range []uint32{d, u} {
			i := input{kind: 0}
			(*mouse)(unsafe.Pointer(&i.b[0])).flags = f
			good = send([]input{i}) && good
			time.Sleep(30 * time.Millisecond)
		}
	}
	time.Sleep(80 * time.Millisecond)
	setCursor.Call(uintptr(old.x), uintptr(old.y))
	if !good {
		return errors.New("Windows didn't take the click")
	}
	return nil
}
