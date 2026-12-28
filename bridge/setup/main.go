// get-chromium is run once by the installer: it fetches Electron (which carries Chromium), checks it against the sum the installer came with,
// puts Plug Browser's own code in it, and has it dress itself as Plug Browser. An engine that is already there is only replaced once the new one is whole.
package main

import (
	"archive/zip"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"
)

func main() {
	if len(os.Args) < 3 {
		os.Exit(1)
	}
	self, err := os.Executable()
	if err == nil {
		root := filepath.Dir(self)
		if v := keep(filepath.Join(root, "engine"), os.Args[1], len(os.Args) > 3 && os.Args[3] == "1"); v != "" {
			fmt.Println("Keeping the Chromium that is here.")
			err = into(root, filepath.Join(root, "engine", v))
		} else {
			err = run(root, os.Args[1], os.Args[2])
		}
	}
	if err != nil {
		fmt.Println("Problem: " + err.Error())
		os.Exit(2)
	}
	fmt.Println("Chromium is in.")
}

// keep says which engine that is already here to go on using. Plug Browser replaces its Chromium by itself, so an update leaves it alone,
// and a setup run by hand never puts an older one over a newer one: Chromium can't read what a newer one has saved.
func keep(engine, version string, update bool) string {
	b, _ := os.ReadFile(filepath.Join(engine, "current"))
	have := strings.TrimSpace(string(b))
	if have == "" || strings.ContainsAny(have, `/\`) {
		return ""
	}
	if _, err := os.Stat(filepath.Join(engine, have, "Plug Browser.exe")); err != nil {
		return ""
	}
	if update || newer(have, version) {
		return have
	}
	return ""
}

var shape = regexp.MustCompile(`^(\d+)\.(\d+)\.(\d+)(?:-(alpha|beta|nightly)\.(\d+))?$`)

func newer(a, b string) bool {
	x, y := shape.FindStringSubmatch(a), shape.FindStringSubmatch(b)
	if x == nil || y == nil {
		return false
	}
	rank := map[string]int{"nightly": 0, "alpha": 1, "beta": 2, "": 3}
	for i := 1; i < 6; i++ {
		p, _ := strconv.Atoi(x[i])
		q, _ := strconv.Atoi(y[i])
		if i == 4 {
			p, q = rank[x[4]], rank[y[4]]
		}
		if p != q {
			return p > q
		}
	}
	return false
}

// into puts Plug Browser's own code in an engine, each file whole or not at all.
func into(root, dir string) error {
	res := filepath.Join(dir, "resources")
	for _, f := range []string{"plug.ico", "app.asar"} {
		to := filepath.Join(res, f)
		if err := copyFile(filepath.Join(root, f), to+".new"); err != nil {
			return err
		}
		if err := again(func() error { return os.Rename(to+".new", to) }); err != nil {
			os.Remove(to + ".new")
			return err
		}
	}
	return nil
}

func run(root, version, sum string) (err error) {
	engine := filepath.Join(root, "engine")
	work, pack := filepath.Join(engine, "new-"+version), filepath.Join(engine, "new.zip")
	os.RemoveAll(work)
	if err := os.MkdirAll(work, 0o755); err != nil {
		return err
	}
	name := "electron-v" + version + "-win32-x64.zip"
	url := "https://github.com/electron/electron/releases/download/v" + version + "/" + name
	if u := os.Getenv("PLUG_ENGINE_URL"); u != "" {
		url = u
	}
	for try := 1; ; try++ {
		if err = fetch(url, pack, sum); err == nil {
			break
		}
		if try == 4 {
			return err
		}
		fmt.Printf("That didn't work (%v). Trying again.\n", err)
		time.Sleep(time.Duration(try*2) * time.Second)
	}
	fmt.Println("Unpacking.")
	if err := unpack(pack, work); err != nil {
		return err
	}
	os.Remove(pack)
	res := filepath.Join(work, "resources")
	os.Remove(filepath.Join(res, "default_app.asar"))
	if err := into(root, work); err != nil {
		return err
	}
	fmt.Println("Setting it up.")
	c := exec.Command(filepath.Join(work, "electron.exe"), "--dress")
	c.Dir = work
	if err := c.Start(); err != nil {
		return err
	}
	done := make(chan error, 1)
	go func() { done <- c.Wait() }()
	select {
	case err = <-done:
	case <-time.After(3 * time.Minute):
		c.Process.Kill()
		err = fmt.Errorf("it took too long to set up")
	}
	if err != nil {
		return err
	}
	if _, err := os.Stat(filepath.Join(work, "Plug Browser.exe")); err != nil {
		return err
	}
	if err := again(func() error { return os.Remove(filepath.Join(work, "electron.exe")) }); err != nil {
		return err
	}
	// everything is ready: out with the old, in with the new
	old, _ := os.ReadDir(engine)
	for _, d := range old {
		if d.Name() != filepath.Base(work) {
			p := filepath.Join(engine, d.Name())
			if err := again(func() error { return os.RemoveAll(p) }); err != nil {
				return err
			}
		}
	}
	if err := again(func() error { return os.Rename(work, filepath.Join(engine, version)) }); err != nil {
		return err
	}
	return os.WriteFile(filepath.Join(engine, "current"), []byte(version), 0o644)
}

// Windows, or its virus check, can hold on to a file for a moment.
func again(f func() error) (err error) {
	for i := 0; i < 40; i++ {
		if err = f(); err == nil {
			return
		}
		time.Sleep(500 * time.Millisecond)
	}
	return
}

func fetch(url, to, sum string) error {
	r, err := http.Get(url)
	if err != nil {
		return err
	}
	defer r.Body.Close()
	if r.StatusCode != 200 {
		return fmt.Errorf("the download answered %d", r.StatusCode)
	}
	f, err := os.Create(to)
	if err != nil {
		return err
	}
	defer f.Close()
	h, b := sha256.New(), make([]byte, 1<<18)
	var got, said int64
	for {
		n, e := r.Body.Read(b)
		if n > 0 {
			h.Write(b[:n])
			if _, err := f.Write(b[:n]); err != nil {
				return err
			}
			got += int64(n)
			if p := got * 10 / max(r.ContentLength, 1); p > said && r.ContentLength > 0 {
				said = p
				fmt.Printf("%d%% of %d MB\n", p*10, r.ContentLength/1e6)
			}
		}
		if e == io.EOF {
			break
		}
		if e != nil {
			return e
		}
	}
	if hex.EncodeToString(h.Sum(nil)) != sum {
		return fmt.Errorf("the download arrived damaged")
	}
	return nil
}

func unpack(pack, to string) error {
	z, err := zip.OpenReader(pack)
	if err != nil {
		return err
	}
	defer z.Close()
	for _, e := range z.File {
		p := filepath.Join(to, filepath.FromSlash(e.Name))
		if !strings.HasPrefix(p, filepath.Clean(to)+string(os.PathSeparator)) {
			return fmt.Errorf("a file in the download has a bad name")
		}
		if e.FileInfo().IsDir() {
			os.MkdirAll(p, 0o755)
			continue
		}
		if strings.HasPrefix(e.Name, "locales/") && !strings.HasPrefix(e.Name, "locales/en-") {
			continue // the app's own words are English; pages in any language still show
		}
		os.MkdirAll(filepath.Dir(p), 0o755)
		if err := one(e, p); err != nil {
			return err
		}
	}
	return nil
}
func one(e *zip.File, p string) error {
	r, err := e.Open()
	if err != nil {
		return err
	}
	defer r.Close()
	f, err := os.Create(p)
	if err != nil {
		return err
	}
	if _, err = io.Copy(f, r); err != nil {
		f.Close()
		return err
	}
	return f.Close()
}
func copyFile(a, b string) error {
	d, err := os.ReadFile(a)
	if err == nil {
		err = os.WriteFile(b, d, 0o644)
	}
	return err
}
