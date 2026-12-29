// Plug Browser.exe, the one the person opens. It starts the newest good Chromium in engine/, and goes back to the one before if a new one won't start twice in a row.
package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
)

func main() {
	self, err := os.Executable()
	if err != nil {
		return
	}
	if real, e := filepath.EvalSymlinks(self); e == nil {
		self = real
	}
	dir := filepath.Dir(self)
	if filepath.Base(dir) != "engine" { // a second copy lives in engine/, where Windows' notifications look for the program to open
		dir = filepath.Join(dir, "engine")
	}
	name := "plug-browser"
	if runtime.GOOS == "windows" {
		name = "Plug Browser.exe"
	}
	read := func(f string) string { b, _ := os.ReadFile(filepath.Join(dir, f)); return strings.TrimSpace(string(b)) }
	write := func(f, s string) { os.WriteFile(filepath.Join(dir, f), []byte(s), 0o644) }
	there := func(v string) bool {
		if v == "" || strings.ContainsAny(v, `/\`) {
			return false
		}
		_, e := os.Stat(filepath.Join(dir, v, name))
		return e == nil
	}
	now, before := read("current"), read("previous")
	tries := 0
	if p := strings.Fields(read("starting")); len(p) == 2 && p[0] == now {
		tries, _ = strconv.Atoi(p[1])
	}
	if (tries >= 2 || !there(now)) && before != now && there(before) {
		f, e := os.OpenFile(filepath.Join(dir, "bad"), os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o644)
		if e == nil {
			f.WriteString(now + "\n")
			f.Close()
		}
		now, tries = before, 0
		write("current", now)
		os.Remove(filepath.Join(dir, "previous"))
	}
	if !there(now) { // the note is lost: any whole one will do
		all, _ := os.ReadDir(dir)
		for _, d := range all {
			if d.IsDir() && !strings.HasPrefix(d.Name(), "new-") && there(d.Name()) {
				now = d.Name()
			}
		}
	}
	write("starting", now+" "+strconv.Itoa(tries+1))
	args := os.Args[1:]
	if a := os.Getenv("PLUG_ARGS"); a != "" {
		args = append(strings.Fields(a), args...)
	}
	c := exec.Command(filepath.Join(dir, now, name), args...)
	c.Dir = filepath.Join(dir, now)
	c.Start()
}
