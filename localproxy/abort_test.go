package localproxy

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestServeAbortableRecoversAbort(t *testing.T) {
	h := http.HandlerFunc(func(http.ResponseWriter, *http.Request) {
		panic(http.ErrAbortHandler)
	})
	req := httptest.NewRequest(http.MethodGet, "/", nil)
	if !serveAbortable(h, httptest.NewRecorder(), req) {
		t.Fatal("abort not reported")
	}
}

func TestServeAbortableKeepsOtherPanics(t *testing.T) {
	defer func() {
		if recover() == nil {
			t.Fatal("other panic swallowed")
		}
	}()
	h := http.HandlerFunc(func(http.ResponseWriter, *http.Request) { panic("boom") })
	serveAbortable(h, httptest.NewRecorder(), httptest.NewRequest(http.MethodGet, "/", nil))
}

func TestServeAbortableNormal(t *testing.T) {
	h := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusNoContent) })
	rec := httptest.NewRecorder()
	if serveAbortable(h, rec, httptest.NewRequest(http.MethodGet, "/", nil)) || rec.Code != http.StatusNoContent {
		t.Fatal("normal request mishandled")
	}
}
