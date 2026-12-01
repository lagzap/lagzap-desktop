package main

import (
	"sync"

	"github.com/lagzap/lagzap-desktop/constant"
	"github.com/lagzap/lagzap/adapter"
	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
)

const adminToolsWindowName = "admin-tools"

var (
	adminToolsMu     sync.Mutex
	adminToolsWindow application.Window
)

// AdminToolsEnabled reports whether Admin Tools are available: on dev and
// alpha builds, and for admin accounts on any build (to debug production).
func (s *Service) AdminToolsEnabled() bool {
	coord := s.coord()
	return constant.AdminToolsEnabled() || (coord != nil && coord.IsAdmin())
}

// GetDNSQueries returns the DNS lookups LagZap captured newer than after
// (a record id; 0 for all kept), for the Admin Tools DNS page.
func (s *Service) GetDNSQueries(after uint64) []adapter.DNSQueryRecord {
	if s.dnsRouter == nil || !s.AdminToolsEnabled() {
		return []adapter.DNSQueryRecord{}
	}
	return s.dnsRouter.QueryLog(after)
}

// GetDeadServers lists what LagZap avoids right now (dropped relays, servers
// whose paths as an edge come last, dead entries), for the Admin Tools Dead
// Servers page.
func (s *Service) GetDeadServers() []adapter.DeadServerRecord {
	coord := s.coord()
	if coord == nil || !s.AdminToolsEnabled() {
		return []adapter.DeadServerRecord{}
	}
	return coord.DeadServers()
}

// ClearDeadServer ends one of them (Admin Tools, to test): its paths are used
// again, a dropped relay is measured again.
func (s *Service) ClearDeadServer(kind, key string) bool {
	coord := s.coord()
	if coord == nil || !s.AdminToolsEnabled() {
		return false
	}
	return coord.ClearDeadServer(kind, key)
}

// OpenAdminTools opens (or focuses) the Admin Tools window. No-op unless
// AdminToolsEnabled.
func (s *Service) OpenAdminTools() {
	if s.app == nil || !s.AdminToolsEnabled() {
		return
	}

	adminToolsMu.Lock()
	defer adminToolsMu.Unlock()

	if win, ok := s.app.Window.GetByName(adminToolsWindowName); ok && win != nil {
		adminToolsWindow = win
		win.Show()
		focusWindow(win)
		s.app.Event.Emit("admin-tools-opened", nil)
		return
	}

	win := s.app.Window.NewWithOptions(application.WebviewWindowOptions{
		Name:               adminToolsWindowName,
		Title:              "Admin Tools",
		Width:              1100,
		Height:             800,
		MinWidth:           800,
		MinHeight:          600,
		ZoomControlEnabled: false,
		Frameless:          true,
		BackgroundColour:   application.NewRGBA(10, 10, 10, 255),
		URL:                "/#/admin/connections",
		Windows: application.WindowsWindow{
			DisableIcon:             true,
			BackdropType:            application.Mica,
			Theme:                   application.SystemDefault,
			GeneralAutofillEnabled:  false,
			PasswordAutosaveEnabled: false,
			CustomTheme: application.ThemeSettings{
				DarkModeActive: &application.WindowTheme{
					BorderColour:    func() *uint32 { v := uint32(0x002D2D2D); return &v }(),
					TitleBarColour:  func() *uint32 { v := uint32(0x00050a09); return &v }(),
					TitleTextColour: func() *uint32 { v := uint32(0x00FFFFFF); return &v }(),
				},
				DarkModeInactive: &application.WindowTheme{
					BorderColour:    func() *uint32 { v := uint32(0x00171717); return &v }(),
					TitleBarColour:  func() *uint32 { v := uint32(0x00050a09); return &v }(),
					TitleTextColour: func() *uint32 { v := uint32(0x00C8C8C8); return &v }(),
				},
				LightModeActive: &application.WindowTheme{
					BorderColour:    func() *uint32 { v := uint32(0x00FFFFFF); return &v }(),
					TitleBarColour:  func() *uint32 { v := uint32(0x00FFFFFF); return &v }(),
					TitleTextColour: func() *uint32 { v := uint32(0x00000000); return &v }(),
				},
				LightModeInactive: &application.WindowTheme{
					BorderColour:    func() *uint32 { v := uint32(0x00FFFFFF); return &v }(),
					TitleBarColour:  func() *uint32 { v := uint32(0x00FFFFFF); return &v }(),
					TitleTextColour: func() *uint32 { v := uint32(0x00000000); return &v }(),
				},
			},
		},
		Linux: application.LinuxWindow{
			WebviewGpuPolicy: application.WebviewGpuPolicyAlways,
		},
	})

	trackWindowReady(win)
	adminToolsWindow = win
	win.OnWindowEvent(events.Common.WindowClosing, func(e *application.WindowEvent) {
		adminToolsMu.Lock()
		adminToolsWindow = nil
		adminToolsMu.Unlock()
		// Closed any other way than CloseAdminTools (Alt+F4, the taskbar):
		// the drafter's capture and live edits end too.
		s.endDrafting()
		s.app.Event.Emit("admin-tools-closed", nil)
	})

	win.Show()
	focusWindow(win)
	s.app.Event.Emit("admin-tools-opened", nil)
}

// CloseAdminTools closes the Admin Tools window.
func (s *Service) CloseAdminTools() {
	if s.app == nil {
		return
	}
	// The drafter's capture and live edits live only while Admin Tools is open.
	s.endDrafting()

	adminToolsMu.Lock()
	win := adminToolsWindow
	if win == nil {
		if existing, ok := s.app.Window.GetByName(adminToolsWindowName); ok {
			win = existing
		}
	}
	adminToolsMu.Unlock()

	if win != nil {
		win.Close()
	}
}

// IsAdminToolsOpen reports whether the Admin Tools window is visible.
func (s *Service) IsAdminToolsOpen() bool {
	if s.app == nil {
		return false
	}
	win, ok := s.app.Window.GetByName(adminToolsWindowName)
	return ok && win != nil && win.IsVisible()
}
