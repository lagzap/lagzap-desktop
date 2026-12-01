package localproxy

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"
)

func tempConfigDir(t *testing.T) {
	dir := t.TempDir()
	t.Setenv("APPDATA", dir)
	t.Setenv("XDG_CONFIG_HOME", dir)
}

func TestKnownStartsFromTheLastListFound(t *testing.T) {
	tempConfigDir(t)
	if got, saved := Known("0.2.0-beta.1"); saved || len(got.Targets) != 1 || got.Targets[0] != "https://beta.lagzap-network.ir" {
		t.Fatalf("nothing saved: want the channel's domain, got %v (saved %v)", got.Targets, saved)
	}
	saveEndpoints("0.2.0-beta.1", []string{"https://a.example.com", "https://b.example.com"})
	known, saved := Known("0.2.0-beta.1")
	if !saved || len(known.Targets) != 2 || known.Targets[0] != "https://a.example.com" || known.Hosts[1] != "b.example.com" {
		t.Fatalf("saved list not used: %+v", known)
	}
	if got, saved := Known("0.2.0"); saved || got.Targets[0] != "https://prod.lagzap-network.ir" {
		t.Fatalf("another channel's list used: %v", got.Targets)
	}
}

func TestEveryUpstreamFailingAsksForANewList(t *testing.T) {
	shortWaits(t)
	down := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusBadGateway)
	}))
	t.Cleanup(down.Close)
	var asked atomic.Int32
	proxy := httptest.NewServer(newHandler(handlerConfig{
		targets:     parseURLs(t, down.URL, down.URL+"/x"),
		onAllFailed: func() { asked.Add(1) },
	}))
	t.Cleanup(proxy.Close)
	res, err := http.Get(proxy.URL + "/data")
	if err != nil {
		t.Fatal(err)
	}
	_ = res.Body.Close()
	deadline := time.Now().Add(time.Second)
	for asked.Load() == 0 && time.Now().Before(deadline) {
		time.Sleep(10 * time.Millisecond)
	}
	if asked.Load() == 0 {
		t.Fatal("every upstream failed and no new list was asked for")
	}
}

func TestNewListSwapsUpstreamsWithoutARestart(t *testing.T) {
	serve := func(body string) *httptest.Server {
		s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			_, _ = io.WriteString(w, body)
		}))
		t.Cleanup(s.Close)
		return s
	}
	oldUp, newUp := serve("old"), serve("new")
	p := New()
	cfg := Config{Listen: "127.0.0.1:0", Targets: []string{oldUp.URL}, Context: context.Background()}
	if err := p.Start(cfg); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = p.Stop() })
	server := p.server
	cfg.Targets = []string{newUp.URL}
	if err := p.Start(cfg); err != nil {
		t.Fatal(err)
	}
	if p.server != server {
		t.Fatal("the proxy restarted for a new list")
	}
	rec := httptest.NewRecorder()
	p.handler.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/data", nil))
	if rec.Body.String() != "new" {
		t.Fatalf("answered by %q, want the new upstream", rec.Body.String())
	}
}
