package main

import (
	"context"
	_ "embed"
	"errors"
	"log/slog"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/lagzap/lagzap-desktop/constant"
	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
	"github.com/wailsapp/wails/v3/pkg/updater"
	"github.com/wailsapp/wails/v3/pkg/updater/providers/endpoint"
	"github.com/wailsapp/wails/v3/pkg/updater/providers/github"
)

// Updates run in the background and show in the main window only: no
// window of their own, and the app starts and works as usual meanwhile. At
// start and on a timer the updater checks; a found update downloads,
// verifies and is staged at once, and the main window offers Restart &
// apply (with the release notes). The app follows the updater's own events
// ("wails:updater:*") and reads GetUpdateStatus for where it is.

//go:embed updater.key.pub
var updaterPublicKey []byte

var (
	// updaterReady: Init succeeded (release builds with a releases repo).
	updaterReady   atomic.Bool
	startMinimized bool
	// updateFlow: one check-and-download at a time.
	updateFlow sync.Mutex
	// The release found and the last error, for GetUpdateStatus.
	updateInfoMu  sync.Mutex
	updateRelease *updater.Release
	updateErr     string
)

// UpdateStatus is where the updater is, for the main window.
type UpdateStatus struct {
	// State: idle, checking, up-to-date, available, downloading, verifying,
	// installing, ready (Restart & apply), error, or disabled (dev builds).
	State   string `json:"state"`
	Current string `json:"current"`
	Version string `json:"version"`
	Notes   string `json:"notes"`
	Error   string `json:"error"`
}

// errUpdatesDisabled: dev builds, or no releases repo configured.
var errUpdatesDisabled = errors.New("updates are not available in this build")

func initUpdater(app *application.App) {
	if !constant.UpdaterEnabled() {
		slog.Info("updater: skipped in dev build")
		return
	}
	repo := strings.TrimSpace(constant.ReleasesRepo)
	if repo == "" {
		slog.Warn("updater: ReleasesRepo empty; skipping init")
		return
	}
	gh, err := github.New(github.Config{
		Repository:    repo,
		Prerelease:    constant.IsPrerelease(),
		ChecksumAsset: "SHA256SUMS",
		AssetMatcher:  preferUpdateZip,
		// No 30s cap on the whole download (updater_http.go).
		HTTPClient: updateHTTPClient(),
	})
	if err != nil {
		slog.Error("updater: github provider", "error", err)
		return
	}
	if err := app.Updater.Init(updater.Config{
		CurrentVersion: constant.SemVer(),
		Providers:      append(mirrorProviders(), gh),
		PublicKey:      updaterPublicKey,
		Channel:        constant.Channel(),
		// Headless: the main window shows everything.
		Window: updater.WindowNone,
		// Our own timer (startUpdatePoll) checks and downloads.
		CheckInterval: 0,
	}); err != nil {
		slog.Error("updater: init", "error", err)
		return
	}
	updaterReady.Store(true)
	app.Event.On(updater.EventError, func(e *application.CustomEvent) {
		updateInfoMu.Lock()
		updateErr = updateErrorMessage(e.Data)
		updateInfoMu.Unlock()
	})
	app.Event.OnApplicationEvent(events.Common.ApplicationStarted, func(*application.ApplicationEvent) {
		go func() { _ = checkAndDownloadUpdate(app) }()
		startUpdatePoll(app)
	})
	slog.Info("updater: ready",
		"version", constant.SemVer(),
		"repo", repo,
		"prerelease", constant.IsPrerelease(),
		"channel", constant.Channel(),
		"check_interval", constant.UpdateCheckInterval(),
	)
}

func updateErrorMessage(data any) string {
	if list, ok := data.([]any); ok && len(list) > 0 {
		data = list[0]
	}
	switch v := data.(type) {
	case updater.ErrorInfo:
		return v.Message
	case *updater.ErrorInfo:
		return v.Message
	case map[string]any:
		if m, ok := v["message"].(string); ok {
			return m
		}
	}
	return "update failed"
}

// checkAndDownloadUpdate checks, and when there is an update downloads,
// verifies and stages it, so the main window offers Restart & apply. A
// check already running, or an update already staged, is left alone.
func checkAndDownloadUpdate(app *application.App) error {
	if !updaterReady.Load() || app == nil || app.Updater == nil {
		return errUpdatesDisabled
	}
	if !updateFlow.TryLock() {
		return nil
	}
	defer updateFlow.Unlock()
	if app.Updater.State() == updater.StateReady {
		return nil
	}
	updateInfoMu.Lock()
	updateErr = ""
	updateInfoMu.Unlock()
	ctx := context.Background()
	rel, err := app.Updater.Check(ctx)
	if err != nil {
		slog.Warn("updater: check", "error", err)
		return err
	}
	if rel == nil {
		return nil
	}
	updateInfoMu.Lock()
	updateRelease = rel
	updateInfoMu.Unlock()
	if err := app.Updater.DownloadAndInstall(ctx); err != nil && !errors.Is(err, updater.ErrDownloadInProgress) {
		slog.Error("updater: download", "error", err)
		return err
	}
	return nil
}

// startUpdatePoll checks again on an interval (silent unless an update is
// found, which then downloads and shows in the main window).
func startUpdatePoll(app *application.App) {
	interval := constant.UpdateCheckInterval()
	if interval <= 0 || app == nil || app.Updater == nil {
		return
	}
	go func() {
		t := time.NewTicker(interval)
		defer t.Stop()
		for range t.C {
			_ = checkAndDownloadUpdate(app)
		}
	}()
}

// updateStatus is GetUpdateStatus.
func updateStatus(app *application.App) UpdateStatus {
	status := UpdateStatus{State: "disabled", Current: constant.SemVer()}
	if !updaterReady.Load() || app == nil || app.Updater == nil {
		return status
	}
	status.State = string(app.Updater.State())
	updateInfoMu.Lock()
	if updateRelease != nil {
		status.Version = updateRelease.Version
		status.Notes = updateRelease.Notes
	}
	status.Error = updateErr
	updateInfoMu.Unlock()
	return status
}

// preferUpdateZip picks the auto-update zip and ignores NSIS setup installers.
func preferUpdateZip(req updater.CheckRequest, assets []github.ReleaseAsset) int {
	plat := strings.ToLower(req.Platform)
	arch := strings.ToLower(req.Arch)
	best := -1
	for i, a := range assets {
		name := strings.ToLower(a.Name)
		if strings.Contains(name, "setup") || strings.Contains(name, "installer") {
			continue
		}
		if strings.HasSuffix(name, ".sig") || strings.HasSuffix(name, ".asc") {
			continue
		}
		if name == "sha256sums" || strings.HasPrefix(name, "sha256sums.") {
			continue
		}
		if plat != "" && !strings.Contains(name, plat) {
			continue
		}
		if arch != "" && !(strings.Contains(name, arch) ||
			(arch == "amd64" && (strings.Contains(name, "x86_64") || strings.Contains(name, "x64")))) {
			continue
		}
		if strings.HasSuffix(name, ".zip") {
			return i
		}
		if best < 0 {
			best = i
		}
	}
	return best
}

// mirrorProviders are the update mirrors (constant.UpdateMirrors), tried in
// order before GitHub. Each serves the signed update.manifest.json with the
// update zip next to it; the pinned updaterPublicKey verifies whatever they
// serve, so a mirror cannot ship a tampered update.
func mirrorProviders() []updater.Provider {
	var out []updater.Provider
	for _, u := range constant.UpdateMirrorURLs() {
		p, err := endpoint.New(endpoint.Config{URL: u, Channel: constant.UpdateChannel(), HTTPClient: updateHTTPClient()})
		if err != nil {
			slog.Warn("updater: mirror skipped", "url", u, "error", err)
			continue
		}
		out = append(out, p)
	}
	return out
}

// quitting: LagZap is really exiting (tray Quit, or Restart & apply); the
// tray guard otherwise turns every quit into hiding the window.
var quitting atomic.Bool

// updateStaged: an update is downloaded and applies when LagZap exits. The
// tray guard (ShouldQuit in main) lets LagZap quit then: Restart & apply
// starts a helper that waits for this process to exit, swaps the new version
// in and relaunches it.
func updateStaged(app *application.App) bool {
	return app != nil && app.Updater != nil && app.Updater.DownloadedPath() != ""
}

// restartForUpdate is Restart & apply: the staged update is swapped in and
// LagZap starts again.
func restartForUpdate(app *application.App) error {
	if !updateStaged(app) {
		return updater.ErrNotReady
	}
	return app.Updater.Restart(context.Background())
}
