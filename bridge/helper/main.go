// plug-mcp is the small helper AI apps start. It takes their messages on its input, hands them to Plug Browser, and gives the answers back.
// When the browser is closed it still says what the tools are, and opens the browser the first time one is used.
package main

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"time"
)

type socket struct {
	Port     int               `json:"port"`
	Launcher string            `json:"launcher"`
	Info     json.RawMessage   `json:"info"`
	How      string            `json:"how"`
	Tools    json.RawMessage   `json:"tools"`
	Keys     map[string]string `json:"keys"`
}
type message struct {
	ID     json.RawMessage `json:"id"`
	Method string          `json:"method"`
	Params struct {
		Name            string          `json:"name"`
		ProtocolVersion string          `json:"protocolVersion"`
		RequestID       json.RawMessage `json:"requestId"`
		Meta            map[string]any  `json:"_meta"`
	} `json:"params"`
}

const newest = "2026-07-28"

var older = []string{"2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"}

var (
	ai      = "own"
	out     sync.Mutex
	state   sync.Mutex
	version string // what an older kind of AI settled on
	going   = map[string]context.CancelFunc{}
	opening sync.Mutex
	client  = &http.Client{Transport: &http.Transport{Proxy: nil, MaxIdleConnsPerHost: 8}}
)

func dataDir() string {
	if d := os.Getenv("PLUG_DATA"); d != "" {
		return d
	}
	d, _ := os.UserConfigDir()
	return filepath.Join(d, "Plug Browser")
}
func read() (s socket, err error) {
	b, err := os.ReadFile(filepath.Join(dataDir(), "socket.json"))
	if err == nil {
		err = json.Unmarshal(b, &s)
	}
	return
}
func say(b []byte) {
	b = bytes.TrimSpace(b)
	if len(b) == 0 {
		return
	}
	var one bytes.Buffer
	if json.Compact(&one, b) == nil {
		b = one.Bytes()
	}
	out.Lock()
	defer out.Unlock()
	os.Stdout.Write(append(b, '\n'))
}
func answer(id json.RawMessage, result any) {
	b, _ := json.Marshal(map[string]any{"jsonrpc": "2.0", "id": id, "result": result})
	say(b)
}
func fail(m message, text string) {
	if m.Method == "tools/call" {
		r := map[string]any{"isError": true, "content": []any{map[string]string{"type": "text", "text": text}}}
		if modern(m) {
			r["resultType"] = "complete"
		}
		answer(m.ID, r)
		return
	}
	b, _ := json.Marshal(map[string]any{"jsonrpc": "2.0", "id": m.ID, "error": map[string]any{"code": -32000, "message": text}})
	say(b)
}
func modern(m message) bool { return asked(m) != "" }
func asked(m message) string {
	v, _ := m.Params.Meta["io.modelcontextprotocol/protocolVersion"].(string)
	return v
}

// send hands one message to the browser. shut means the browser isn't there to take it.
func send(ctx context.Context, s socket, m message, line []byte) (shut bool, err error) {
	q, err := http.NewRequestWithContext(ctx, "POST", fmt.Sprintf("http://127.0.0.1:%d/mcp", s.Port), bytes.NewReader(line))
	if err != nil {
		return false, err
	}
	q.Header.Set("Content-Type", "application/json")
	q.Header.Set("Accept", "application/json, text/event-stream")
	q.Header.Set("Authorization", "Bearer "+s.Keys[ai])
	if v := asked(m); v != "" {
		q.Header.Set("MCP-Protocol-Version", v)
		q.Header.Set("Mcp-Method", m.Method)
		if m.Params.Name != "" {
			q.Header.Set("Mcp-Name", m.Params.Name)
		}
	} else if m.Method != "initialize" {
		state.Lock()
		if version != "" {
			q.Header.Set("MCP-Protocol-Version", version)
		}
		state.Unlock()
	}
	r, err := client.Do(q)
	if err != nil {
		return ctx.Err() == nil, err
	}
	defer r.Body.Close()
	if r.StatusCode == 401 {
		return false, fmt.Errorf("Plug Browser doesn't have this AI plugged in any more. Tell the person to press \"Plug in an AI\" in Plug Browser")
	}
	if strings.HasPrefix(r.Header.Get("Content-Type"), "text/event-stream") {
		in := bufio.NewReaderSize(r.Body, 1<<20)
		var data []byte
		for {
			l, e := in.ReadBytes('\n')
			t := bytes.TrimRight(l, "\r\n")
			if bytes.HasPrefix(t, []byte("data:")) {
				if len(data) > 0 {
					data = append(data, '\n')
				}
				data = append(data, bytes.TrimPrefix(t[5:], []byte(" "))...)
			} else if len(t) == 0 && len(data) > 0 {
				note(m, data)
				say(data)
				data = nil
			}
			if e != nil {
				if len(data) > 0 {
					say(data)
				}
				return false, nil
			}
		}
	}
	b, err := io.ReadAll(r.Body)
	if err != nil {
		return false, err
	}
	note(m, b)
	if m.ID != nil {
		say(b)
	}
	return false, nil
}
func note(m message, b []byte) {
	if m.Method != "initialize" {
		return
	}
	var r struct {
		Result struct {
			ProtocolVersion string `json:"protocolVersion"`
		} `json:"result"`
	}
	if json.Unmarshal(b, &r) == nil && r.Result.ProtocolVersion != "" {
		state.Lock()
		version = r.Result.ProtocolVersion
		state.Unlock()
	}
}

// alone answers what can be answered with the browser closed, so an AI app that is only starting up doesn't open it.
func alone(m message, s socket) bool {
	r := map[string]any{}
	can := map[string]any{"tools": map[string]any{}}
	switch m.Method {
	case "initialize":
		v := older[0]
		for _, o := range older {
			if o == m.Params.ProtocolVersion {
				v = o
			}
		}
		state.Lock()
		version = v
		state.Unlock()
		r = map[string]any{"protocolVersion": v, "capabilities": can, "serverInfo": s.Info, "instructions": s.How}
	case "server/discover":
		r = map[string]any{"supportedVersions": append([]string{newest}, older...), "capabilities": can, "serverInfo": s.Info, "instructions": s.How, "ttlMs": 0, "cacheScope": "private"}
	case "tools/list":
		r = map[string]any{"tools": s.Tools}
		if modern(m) {
			r["ttlMs"], r["cacheScope"] = 0, "private"
		}
	case "ping":
	default:
		return false
	}
	if v := asked(m); v != "" && v != newest {
		b, _ := json.Marshal(map[string]any{"jsonrpc": "2.0", "id": m.ID, "error": map[string]any{"code": -32022, "message": "Unsupported protocol version", "data": map[string]any{"supported": append([]string{newest}, older...), "requested": v}}})
		say(b)
		return true
	}
	if modern(m) || m.Method == "server/discover" {
		r["resultType"] = "complete"
		r["_meta"] = map[string]any{"io.modelcontextprotocol/serverInfo": s.Info}
	}
	answer(m.ID, r)
	return true
}

func open(launcher string) error {
	if launcher == "" {
		return fmt.Errorf("Plug Browser is closed. Ask the person to open it")
	}
	var c *exec.Cmd
	if runtime.GOOS == "windows" {
		// Explorer starts it, so the browser belongs to the desktop and not to the AI app: it stays when that app closes and keeps its own files
		c = exec.Command("explorer.exe", launcher)
	} else if strings.HasSuffix(launcher, ".app") {
		// the same on a Mac. What the tests set goes along, since an app opened this way starts fresh
		var a []string
		for _, k := range []string{"PLUG_DATA", "PLUG_ARGS"} {
			if v := os.Getenv(k); v != "" {
				a = append(a, "--env", k+"="+v)
			}
		}
		a = append(a, launcher)
		if v := os.Getenv("PLUG_ARGS"); v != "" {
			a = append(append(a, "--args"), strings.Fields(v)...)
		}
		c = exec.Command("/usr/bin/open", a...)
	} else {
		c = exec.Command(launcher)
	}
	return c.Start()
}

// reach gives where the browser is listening, opening it when it's closed.
func reach(ctx context.Context) (socket, error) {
	opening.Lock()
	defer opening.Unlock()
	started := false
	for end := time.Now().Add(45 * time.Second); ; {
		s, err := read()
		if err == nil && s.Port > 0 {
			c, stop := context.WithTimeout(ctx, 2*time.Second)
			q, _ := http.NewRequestWithContext(c, "GET", fmt.Sprintf("http://127.0.0.1:%d/", s.Port), nil)
			r, e := client.Do(q)
			stop()
			if e == nil {
				r.Body.Close()
				return s, nil
			}
		}
		if !started {
			if err != nil {
				return s, fmt.Errorf("Plug Browser hasn't been opened on this PC yet. Ask the person to open it once")
			}
			if e := open(s.Launcher); e != nil {
				return s, e
			}
			started = true
		}
		if time.Now().After(end) || ctx.Err() != nil {
			return s, fmt.Errorf("Plug Browser didn't open in time. Ask the person to open it, then try again")
		}
		time.Sleep(300 * time.Millisecond)
	}
}

func handle(line []byte) {
	var m message
	if json.Unmarshal(line, &m) != nil || m.Method == "" {
		return
	}
	if m.Method == "notifications/cancelled" {
		state.Lock()
		if stop := going[string(m.Params.RequestID)]; stop != nil {
			stop()
		}
		state.Unlock()
		return
	}
	s, err := read()
	if m.ID == nil {
		return // the other notices need no passing on: every message stands alone
	}
	ctx, stop := context.WithCancel(context.Background())
	defer stop()
	state.Lock()
	going[string(m.ID)] = stop
	state.Unlock()
	defer func() { state.Lock(); delete(going, string(m.ID)); state.Unlock() }()
	if err == nil && s.Port > 0 {
		shut, e := send(ctx, s, m, line)
		if e == nil || ctx.Err() != nil {
			return
		}
		if !shut {
			fail(m, e.Error()+".")
			return
		}
	}
	if err == nil && alone(m, s) {
		return
	}
	s, e := reach(ctx)
	if e == nil {
		_, e = send(ctx, s, m, line)
	}
	if e != nil && ctx.Err() == nil {
		fail(m, e.Error()+".")
	}
}

func main() {
	for i, a := range os.Args {
		if a == "--ai" && i+1 < len(os.Args) {
			ai = os.Args[i+1]
		}
	}
	in := bufio.NewReaderSize(os.Stdin, 1<<20)
	var all sync.WaitGroup
	for {
		line, err := in.ReadBytes('\n')
		if t := bytes.TrimSpace(line); len(t) > 0 {
			var peek message
			if json.Unmarshal(t, &peek) == nil && peek.Method == "initialize" {
				handle(t) // the greeting settles which version the rest use
			} else {
				all.Add(1)
				go func() { defer all.Done(); handle(t) }()
			}
		}
		if err != nil {
			break
		}
	}
	done := make(chan struct{})
	go func() { all.Wait(); close(done) }()
	select {
	case <-done:
	case <-time.After(3 * time.Second):
	}
}
