//go:build windows

// plug-desk.exe reads and works other programs' windows for Plug Browser, which starts it when desktop control is on. It takes no pictures: Windows tells it
// what is in a window, the way it tells a screen reader. One line of JSON in, one line out:  {"id":1,"do":"read","w":1234}
package main

import (
	"bufio"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"
	"unsafe"
)

type ask struct {
	Id    int    `json:"id"`
	Do    string `json:"do"`
	W     uint64 `json:"w"`
	Ref   string `json:"ref"`
	Text  string `json:"text"`
	Key   string `json:"key"`
	Add   bool   `json:"add"`
	Enter bool   `json:"enter"`
	Open  bool   `json:"open"`
	Right bool   `json:"right"`
	Mouse bool   `json:"mouse"`
	Times int    `json:"times"`
	Down  int    `json:"down"`
}
type part struct {
	Ref    string `json:"ref"`
	Role   string `json:"role"`
	Name   string `json:"name"`
	In     string `json:"in,omitempty"`     // the name of the list, bar or box it is in
	Around string `json:"around,omitempty"` // the words of the dialog it is in
	Row    string `json:"row,omitempty"`    // what else is on its row of a list, such as Type: Application
	Secret bool   `json:"secret,omitempty"`
	Box    bool   `json:"box,omitempty"`
	el     *obj
	w      uintptr
	has    map[int]bool
	kind   int
	value  string
}

const (
	pFrame                                                        = 30024
	pName, pType, pEnabled, pOff, pFocus, pAuto, pHelp, pPassword = 30005, 30003, 30010, 30022, 30008, 30011, 30013, 30019
	pValue, pReadOnly, pToggled, pExpanded, pSelected, pBox       = 30045, 30046, 30086, 30070, 30079, 30001
	hasExpand, hasInvoke, hasScroll, hasItem, hasText, hasToggle  = 30028, 30031, 30034, 30036, 30040, 30041
	hasValue, hasRange, hasScrollItem, pRange, hasSelect          = 30043, 30033, 30035, 30047, 30037
)

var props = []int{pFrame, pName, pType, pEnabled, pOff, pFocus, pHelp, pPassword, pValue, pReadOnly, pToggled, pExpanded, pSelected, pBox, hasExpand, hasInvoke, hasScroll, hasItem, hasText, hasToggle, hasValue, hasRange, hasScrollItem, pRange}
var roles = map[int]string{50000: "button", 50001: "calendar", 50002: "tick box", 50003: "drop-down", 50004: "box", 50005: "link", 50006: "picture", 50007: "item", 50008: "list", 50009: "menu", 50010: "menu bar", 50011: "menu item", 50012: "progress", 50013: "choice", 50014: "scroll bar", 50015: "slider", 50016: "number box", 50017: "status bar", 50018: "tabs", 50019: "tab", 50020: "text", 50021: "bar", 50022: "tip", 50023: "tree", 50024: "branch", 50025: "part", 50026: "group", 50027: "handle", 50028: "table", 50029: "row", 50030: "document", 50031: "button", 50032: "window", 50033: "pane", 50034: "heading row", 50035: "column", 50036: "table", 50037: "title bar", 50038: "line"}

var (
	uia, cache *obj
	parts      = map[string]*part{}
	byId       = map[string]string{}
	next       = 0
	lock       sync.Mutex
)

func prop(e *obj, p int) (v variant) { e.call(12, uintptr(p), uintptr(unsafe.Pointer(&v))); return }
func str(e *obj, p int) string {
	v := prop(e, p)
	defer variantClear.Call(uintptr(unsafe.Pointer(&v)))
	if v.vt != 8 {
		return ""
	}
	return unbstr(v.val)
}
func num(e *obj, p int) int {
	v := prop(e, p)
	defer variantClear.Call(uintptr(unsafe.Pointer(&v)))
	if v.vt == 3 {
		return int(int32(v.val))
	}
	if v.vt == 11 {
		return int(uint16(v.val) & 1)
	}
	return -1
}
func on(e *obj, p int) bool { return num(e, p) == 1 }

func start() error {
	coInit.Call(0, 0)
	if r, _, _ := coCreate.Call(uintptr(unsafe.Pointer(&clsUIA)), 0, 1, uintptr(unsafe.Pointer(&iidUIA)), uintptr(unsafe.Pointer(&uia))); int32(r) < 0 {
		return hr(r)
	}
	uia.call(59, 0)    // working a part doesn't pull its window to the front
	uia.call(61, 4000) // how long an app may take to answer
	uia.call(63, 6000)
	c, err := uia.get(20)
	if err != nil {
		return err
	}
	for _, p := range props {
		c.call(3, uintptr(p))
	}
	c.call(7, 7) // the element, its children and all below
	cache = c
	return nil
}

var marks = strings.NewReplacer("\u200e", "", "\u200f", "", "\u202a", "", "\u202c", "", "\ufeff", "")

func clean(s string) string { return strings.Join(strings.Fields(marks.Replace(s)), " ") }
func cut(s string, n int) string {
	if r := []rune(s); len(r) > n {
		return string(r[:n]) + "…"
	}
	return s
}

type reading struct {
	seen  map[string]bool
	lines []string
	all   []*part
	n     int
	focus string
}

func kids(e *obj) (out []*obj) {
	a, err := e.get(19)
	if err != nil {
		return nil
	}
	defer a.free()
	var n int32
	a.call(3, uintptr(unsafe.Pointer(&n)))
	for i := 0; i < int(n); i++ {
		if k, err := a.get(4, uintptr(i)); err == nil {
			out = append(out, k)
		}
	}
	return
}

// / Refs stay the same for as long as the thing does.
func refOf(id string) string {
	if r, ok := byId[id]; ok && id != "" {
		return r
	}
	next++
	r := "w" + strconv.Itoa(next)
	if id != "" {
		byId[id] = r
	}
	return r
}
func idOf(e *obj) string {
	var p uintptr
	e.call(4, uintptr(unsafe.Pointer(&p)))
	if p == 0 {
		return ""
	}
	defer arrayDestroy.Call(p)
	return fmt.Sprint(ints(p))
}

func (r *reading) walk(e *obj, w uintptr, depth int, in, around string, above string) {
	if r.n++; r.n > 4000 {
		return
	}
	id := idOf(e)
	if id != "" && r.seen[id] { // an open menu can show up both by itself and inside its window
		return
	}
	r.seen[id] = true
	kind, name := num(e, pType), clean(str(e, pName))
	if kind == 50037 || kind == 50014 || kind == 50027 || kind == 50038 { // title bar, scroll bars and lines say nothing new
		return
	}
	children := kids(e)
	defer func() {
		for _, k := range children {
			k.free()
		}
	}()
	has := map[int]bool{}
	for _, p := range []int{hasExpand, hasInvoke, hasScroll, hasItem, hasText, hasToggle, hasValue, hasRange, hasScrollItem} {
		has[p] = on(e, p)
	}
	secret, readonly := on(e, pPassword), on(e, pReadOnly)
	value := ""
	if has[hasValue] && !secret {
		value = str(e, pValue)
	}
	role := roles[kind]
	if role == "" {
		role = "part"
	}
	box := (kind == 50004 || kind == 50030 || kind == 50003 && has[hasValue]) && !(has[hasValue] && readonly)
	if box && kind == 50030 && !has[hasValue] {
		box = !readonly && len(children) == 0
	}
	if kind == 50030 && box {
		role = "box"
	}
	if value == "" && has[hasText] && !secret && (kind == 50004 || kind == 50030) {
		value = textOf(e, 20000)
	}
	press := has[hasInvoke] || has[hasToggle] || has[hasItem] || has[hasExpand] || box || has[hasRange]
	if kind == 50008 || kind == 50023 || kind == 50028 || kind == 50036 || kind == 50026 && !has[hasToggle] {
		press = has[hasExpand]
	}
	if kind == 50006 || kind == 50032 || kind == 50033 || kind == 50012 || kind == 50025 && name == "" && str(e, pFrame) == "Qt" || kind == 50020 && str(e, pFrame) == "Qt" || len(children) > 0 && name == "" && (kind == 50025 || kind == 50021 || roles[kind] == "") {
		press = false // Qt says every label can be pressed, and unnamed frames hold the things worth pressing
	}
	line, shown := "", false
	if press || name != "" && name != above && kind != 50033 && kind != 50032 {
		line = "- " + role
		if name != "" {
			line += " " + strconv.Quote(cut(name, 160))
		} else if h := clean(str(e, pHelp)); h != "" {
			line += " (" + cut(h, 80) + ")"
		}
		shown = true
	}
	if kind == 50020 && !press {
		line = "- " + cut(name, 600)
		shown = name != "" && name != above
	}
	if kind == 50006 && !press && name == "" {
		shown = false
	}
	if press {
		p := &part{Ref: refOf(id), Role: role, Name: name, In: in, Around: around, Secret: secret, Box: box, el: e, w: w, has: has, kind: kind, value: value}
		if p.Name == "" {
			p.Name = clean(str(e, pHelp))
		}
		e.keep()
		lock.Lock()
		if old := parts[p.Ref]; old != nil {
			old.el.free()
		}
		parts[p.Ref] = p
		lock.Unlock()
		r.all = append(r.all, p)
		line += " [" + p.Ref + "]"
		if on(e, pFocus) {
			r.focus = p.Ref
			line += " (typing here)"
		}
	}
	if has[hasToggle] {
		line += map[int]string{0: " off", 1: " on", 2: " partly on"}[num(e, pToggled)]
	}
	if has[hasItem] && on(e, pSelected) {
		line += " picked"
	}
	if x := num(e, pExpanded); has[hasExpand] && x != 3 {
		line += map[int]string{0: " closed", 1: " open", 2: " partly open"}[x]
	}
	if !on(e, pEnabled) {
		line += " (greyed out)"
	}
	if secret {
		line += " (a password box)"
	}
	if (box || kind == 50003 || kind == 50004 || kind == 50030 || kind == 50012 || kind == 50015) && value != "" {
		if strings.Contains(strings.TrimSpace(value), "\n") || strings.Contains(strings.TrimSpace(value), "\r") {
			line += ", with this in it:"
			for _, l := range strings.Split(strings.ReplaceAll(strings.ReplaceAll(cut(value, 20000), "\r\n", "\n"), "\r", "\n"), "\n") {
				line += "\n" + strings.Repeat("  ", depth+2) + "| " + l
			}
		} else {
			line += ": " + strconv.Quote(cut(value, 2000))
		}
	}
	if box && value == "" && !secret {
		line += " (empty)"
	}
	from := len(line)
	row := kind == 50007 || kind == 50029 || kind == 50024 // a row of a list: what is in its columns goes on the same line
	if row {
		for _, k := range children {
			kk := num(k, pType)
			if (kk == 50004 || kk == 50020) && !on(k, hasInvoke) {
				n, v := clean(str(k, pName)), clean(str(k, pValue))
				if v == "" {
					v, n = n, ""
				}
				if v != "" && v != name {
					line += " · "
					if n != "" {
						line += n + ": "
					}
					line += cut(v, 120)
				}
			}
		}
	}
	if row && press && len(line) > from {
		r.all[len(r.all)-1].Row = line[from:]
	}
	if shown {
		r.lines = append(r.lines, strings.Repeat("  ", depth)+line)
		depth++
	}
	if name != "" && kind != 50020 && kind != 50000 {
		in = name
	}
	if box && kind != 50003 {
		return
	}
	for _, k := range children {
		kk := num(k, pType)
		if row && (kk == 50004 || kk == 50020 || kk == 50006) {
			continue
		}
		r.walk(k, w, depth, in, around, name)
	}
}

// / The words of a document that has no simple value, through its text pattern.
func textOf(e *obj, most int) string {
	d, err := way(e, 10014)
	if err != nil {
		return ""
	}
	defer d.free()
	r, err := d.get(7)
	if err != nil {
		return ""
	}
	defer r.free()
	var s uintptr
	if r.call(12, uintptr(most), uintptr(unsafe.Pointer(&s))) != nil {
		return ""
	}
	defer bstrFree.Call(s)
	return unbstr(s)
}

// / The ways a part can be worked, each by Windows' own number for it.
var ways = map[int]guid{
	10000: {0xfb377fbe, 0x8ea6, 0x46d5, [8]byte{0x9c, 0x73, 0x64, 0x99, 0x64, 0x2d, 0x30, 0x59}}, // press
	10002: {0xa94cd8b1, 0x0844, 0x4cd6, [8]byte{0x9d, 0x2d, 0x64, 0x05, 0x37, 0xab, 0x39, 0xe9}}, // put a value in
	10004: {0x88f4d42a, 0xe881, 0x459d, [8]byte{0xa7, 0x7c, 0x73, 0xbb, 0xbb, 0x7e, 0x02, 0xdc}}, // scroll
	10005: {0x619be086, 0x1f4e, 0x4ee4, [8]byte{0xba, 0xfa, 0x21, 0x01, 0x28, 0x73, 0x87, 0x30}}, // open and close
	10010: {0xa8efa66a, 0x0fda, 0x421a, [8]byte{0x91, 0x94, 0x38, 0x02, 0x1f, 0x35, 0x78, 0xea}}, // pick
	10014: {0x32eba289, 0x3583, 0x42c9, [8]byte{0x9c, 0x59, 0x3b, 0x6d, 0x9a, 0x1e, 0x9b, 0x6a}}, // words
	10015: {0x94cf8058, 0x9b8d, 0x4ab9, [8]byte{0x8b, 0xfd, 0x4c, 0xd0, 0xa3, 0x3c, 0x8c, 0x70}}, // switch
	10017: {0xb488300f, 0xd015, 0x4f19, [8]byte{0x9c, 0x29, 0xbb, 0x59, 0x5e, 0x36, 0x45, 0xef}}, // scroll to it
	10018: {0x828055ad, 0x355b, 0x4435, [8]byte{0x86, 0xd5, 0x3b, 0x51, 0xc1, 0x4a, 0x9b, 0x1b}}, // the older way
}

func way(e *obj, n int) (*obj, error) {
	id := ways[n]
	return e.get(14, uintptr(n), uintptr(unsafe.Pointer(&id)))
}

func read(w uintptr) (map[string]any, error) {
	if !yes(isWindow, w) {
		return nil, errors.New("That window is closed. list_windows shows the ones that are open.")
	}
	r := &reading{seen: map[string]bool{}}
	var all []*part
	for _, h := range family(w) {
		e, err := uia.get(10, h, uintptr(unsafe.Pointer(cache)))
		if err != nil {
			if h == w {
				return nil, fmt.Errorf("Windows couldn't read that window (%v).", err)
			}
			continue
		}
		from, words := len(r.all), len(r.lines)
		title := clean(text(getText, h))
		if h != w {
			r.lines = append(r.lines, "", "On top of it: "+map[bool]string{true: "a menu", false: "a box called " + strconv.Quote(title)}[text(getClass, h) == "#32768" || title == ""])
		} else if words > 0 {
			r.lines = append(r.lines, "", "The window itself:")
		}
		had := len(r.lines)
		r.walk(e, h, 0, title, "", title)
		if h != w && len(r.lines) == had {
			r.lines = r.lines[:words]
			e.free()
			continue
		}
		if h != w { // yes and no in a box mean what the box is about
			about := title
			for _, l := range r.lines[words:] {
				if t := strings.TrimSpace(l); strings.HasPrefix(t, "- ") && !strings.Contains(t, "[w") {
					about += " " + t[2:]
				}
			}
			for _, p := range r.all[from:] {
				p.Around = cut(about, 400)
			}
		}
		e.free()
	}
	all = r.all
	if all == nil {
		all = []*part{}
	}
	return map[string]any{"title": text(getText, w), "app": nameOf(pathOf(pidOf(w))), "lines": r.lines, "parts": all, "focus": r.focus, "minimised": yes(isIconic, w)}, nil
}

func find(ref string) (*part, error) {
	lock.Lock()
	defer lock.Unlock()
	if p := parts[strings.Trim(ref, "[]")]; p != nil {
		return p, nil
	}
	return nil, errors.New("There's nothing with the ref " + ref + ". Read the window again and use the refs it gives.")
}

// / Runs one step in a thread of its own, because an app that puts up a box may not answer until the box is closed.
func soon(f func() error) error {
	done := make(chan error, 1)
	go func() {
		runtime.LockOSThread()
		coInit.Call(0, 0)
		done <- f()
	}()
	select {
	case e := <-done:
		return e
	case <-time.After(2500 * time.Millisecond):
		return nil
	}
}
func (p *part) do(pattern, n int, args ...uintptr) error {
	return soon(func() error {
		t, err := way(p.el, pattern)
		if err != nil {
			return err
		}
		return t.call(n, args...)
	})
}
func (p *part) now(id int) int {
	var v variant
	p.el.call(10, uintptr(id), uintptr(unsafe.Pointer(&v)))
	defer variantClear.Call(uintptr(unsafe.Pointer(&v)))
	if v.vt == 11 {
		return int(uint16(v.val) & 1)
	}
	return int(int32(v.val))
}
func (p *part) spot() (x, y int32, ok bool) {
	var b [4]int32
	if p.el.call(43, uintptr(unsafe.Pointer(&b[0]))) != nil || b[2] <= b[0] || b[3] <= b[1] {
		return 0, 0, false
	}
	return (b[0] + b[2]) / 2, (b[1] + b[3]) / 2, true
}

// / Presses a part the way Windows lets a program do it, without the mouse. Says how it was done.
func (p *part) press(open, right, mouse bool) (string, error) {
	if p.now(pEnabled) == 0 {
		return "", errors.New("That is greyed out, so it can't be pressed now.")
	}
	if p.has[hasScrollItem] {
		p.do(10017, 3)
	}
	if !right && !mouse {
		switch {
		case p.has[hasToggle] && (p.kind == 50002 || !p.has[hasInvoke]) && !open:
			return "switched", p.do(10015, 3)
		case p.has[hasItem] && !open && (p.kind == 50007 || p.kind == 50013 || p.kind == 50019 || p.kind == 50024 || p.kind == 50029):
			return "picked", p.do(10010, 3)
		case p.has[hasInvoke]:
			return "pressed", p.do(10000, 3)
		case p.has[hasExpand] && !open:
			if p.now(pExpanded) == 1 {
				return "closed", p.do(10005, 4)
			}
			return "opened", p.do(10005, 3)
		case p.has[hasItem] && !open:
			return "picked", p.do(10010, 3)
		}
		if t, err := way(p.el, 10018); err == nil && !open { // the older way that some apps still answer to
			var s uintptr
			t.call(15, uintptr(unsafe.Pointer(&s)))
			d := unbstr(s)
			t.free()
			if d != "" {
				return "pressed", p.do(10018, 4)
			}
		}
	}
	if _, err := bring(p.w); err != nil {
		return "", err
	}
	x, y, ok := p.spot()
	if !ok {
		return "", errors.New("It isn't showing on the screen, so it can't be clicked.")
	}
	n := 1
	if open {
		n = 2
	}
	return "clicked with the mouse", click(p.w, x, y, right, n)
}

func (p *part) typing(s string, add bool) (string, error) {
	if !p.Box && !p.has[hasValue] {
		return "", errors.New("That isn't a box to type in.")
	}
	if p.has[hasValue] && p.now(pReadOnly) != 1 {
		all := s
		if add {
			all = p.value + s
			var v variant
			if p.el.call(10, pValue, uintptr(unsafe.Pointer(&v))) == nil && v.vt == 8 {
				all = unbstr(v.val) + s
			}
		}
		b := bstr(strings.ReplaceAll(strings.ReplaceAll(all, "\r\n", "\n"), "\n", "\r\n"))
		if err := p.do(10002, 3, b); err == nil {
			return "put in", nil
		}
	}
	was, err := bring(p.w)
	if err != nil {
		return "", err
	}
	defer setFront.Call(was)
	if err := p.el.call(3); err != nil {
		return "", errors.New("Windows couldn't put the cursor in that box.")
	}
	time.Sleep(80 * time.Millisecond)
	if !add {
		press([]uint16{17, 65}, true)
		press([]uint16{65, 17}, false)
	} else {
		press([]uint16{17, 35}, true)
		press([]uint16{35, 17}, false)
	}
	if !write(s) {
		return "", errors.New("Windows didn't take the typing.")
	}
	time.Sleep(100 * time.Millisecond)
	return "typed", nil
}

func hit(w uintptr, ref, k string, times int) error {
	vks, err := chord(k)
	if err != nil {
		return err
	}
	was, err := bring(w)
	if err != nil {
		return err
	}
	if ref != "" {
		p, err := find(ref)
		if err != nil {
			return err
		}
		p.el.call(3)
		time.Sleep(80 * time.Millisecond)
	}
	back := make([]uint16, len(vks))
	for i, v := range vks {
		back[len(vks)-1-i] = v
	}
	for ; times > 0; times-- {
		if f, _, _ := getFront.Call(); !related(f, w) {
			return errors.New("Another window came to the front, so the rest of the keys were left out.")
		}
		if !press(vks, true) || !press(back, false) {
			return errors.New("Windows didn't take the key.")
		}
		time.Sleep(40 * time.Millisecond)
	}
	time.Sleep(150 * time.Millisecond)
	if was != 0 && was != w && yes(isWindow, was) && !related(was, w) {
		setFront.Call(was)
	}
	return nil
}

func scroll(p *part, down int) error {
	big := uintptr(3) // forward by a page
	if down < 0 {
		big, down = 0, -down
	}
	for ; down > 0; down-- {
		if err := p.do(10004, 3, 2, big); err != nil {
			return errors.New("That part doesn't scroll.")
		}
	}
	return nil
}

func work(a ask) (any, error) {
	w := uintptr(a.W)
	switch a.Do {
	case "windows":
		return open(), nil
	case "read":
		return read(w)
	case "about":
		p, err := find(a.Ref)
		if err != nil {
			return nil, err
		}
		return p, nil
	case "focused":
		e, err := uia.get(12, uintptr(unsafe.Pointer(cache)))
		if err != nil {
			return map[string]any{}, nil
		}
		defer e.free()
		k := num(e, pType)
		return map[string]any{"name": clean(str(e, pName)), "role": roles[k], "box": k == 50004 || k == 50030, "secret": on(e, pPassword), "value": cut(str(e, pValue), 200)}, nil
	case "press":
		p, err := find(a.Ref)
		if err != nil {
			return nil, err
		}
		how, err := p.press(a.Open, a.Right, a.Mouse)
		return map[string]any{"how": how}, err
	case "type":
		p, err := find(a.Ref)
		if err != nil {
			return nil, err
		}
		how, err := p.typing(a.Text, a.Add)
		return map[string]any{"how": how}, err
	case "key":
		return map[string]any{}, hit(w, a.Ref, a.Key, max(1, min(50, a.Times)))
	case "show":
		_, err := bring(w)
		return map[string]any{}, err
	case "minimise":
		showAsync.Call(w, 6)
		return map[string]any{}, nil
	case "close":
		postMessage.Call(w, 0x10, 0, 0)
		return map[string]any{}, nil
	}
	return nil, errors.New("plug-desk doesn't know " + a.Do)
}

func main() {
	runtime.LockOSThread()
	dpiAware.Call(^uintptr(3)) // per monitor, so spots are right on every screen
	out := json.NewEncoder(os.Stdout)
	out.SetEscapeHTML(false)
	if err := start(); err != nil {
		out.Encode(map[string]any{"id": 0, "error": "Windows' UI Automation didn't start: " + err.Error()})
		return
	}
	out.Encode(map[string]any{"id": 0, "ready": true, "pid": syscall.Getpid()})
	in := bufio.NewScanner(os.Stdin)
	in.Buffer(make([]byte, 1<<20), 1<<24)
	for in.Scan() {
		var a ask
		if json.Unmarshal(in.Bytes(), &a) != nil {
			continue
		}
		r, err := work(a)
		if err != nil {
			out.Encode(map[string]any{"id": a.Id, "error": err.Error()})
		} else {
			out.Encode(map[string]any{"id": a.Id, "got": r})
		}
	}
}
