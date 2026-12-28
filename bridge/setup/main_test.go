package main

import (
	"os"
	"path/filepath"
	"testing"
)

func TestKeep(t *testing.T) {
	d := t.TempDir()
	put := func(v string) {
		os.MkdirAll(filepath.Join(d, v), 0o755)
		os.WriteFile(filepath.Join(d, v, "Plug Browser.exe"), nil, 0o644)
		os.WriteFile(filepath.Join(d, "current"), []byte(v), 0o644)
	}
	is := func(v, want string, update bool) {
		t.Helper()
		if got := keep(d, v, update); got != want {
			t.Errorf("setup with %s: keeps %q, not %q", v, got, want)
		}
	}
	is("46.0.0", "", true) // nothing here yet
	put("46.0.0-beta.8")
	is("46.0.0-beta.8", "", false) // by hand: a fresh copy
	is("46.0.0-beta.8", "46.0.0-beta.8", true)
	is("46.0.0", "", false) // by hand, with a newer one
	is("46.0.0", "46.0.0-beta.8", true)
	put("46.0.1")
	is("46.0.0", "46.0.1", false) // never back
	put("46.0.0-beta.10")
	is("46.0.0-beta.9", "46.0.0-beta.10", false)
	os.WriteFile(filepath.Join(d, "current"), []byte(`..\x`), 0o644)
	is("46.0.0", "", true)
	os.WriteFile(filepath.Join(d, "current"), []byte("47.0.0"), 0o644)
	is("46.0.0", "", true) // the note points at nothing
}
