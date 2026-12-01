package main

import (
	"strings"
	"sync"

	"github.com/lagzap/lagzap/adapter"
)

// AppInfo is how the Bandwidth Control page shows an app.
type AppInfo struct {
	// Name is the exe's file description ("" when it has none).
	Name string `json:"name"`
	// Icon is a PNG data URL ("" when the exe has none).
	Icon string `json:"icon"`
}

var appInfoCache sync.Map // lower-case path -> AppInfo

// GetAppInfo reads an exe's display name and icon (cached per path).
func (s *Service) GetAppInfo(path string) AppInfo {
	if path == "" || strings.HasPrefix(path, ":") {
		return AppInfo{}
	}
	key := strings.ToLower(path)
	if cached, ok := appInfoCache.Load(key); ok {
		return cached.(AppInfo)
	}
	info := readAppInfo(path)
	appInfoCache.Store(key, info)
	return info
}

// SetAppTrafficWatch starts (watch) or stops the "app-traffic" stream for
// the Bandwidth Control page. Starting returns the snapshot with each
// app's last minute of speed.
func (s *Service) SetAppTrafficWatch(watcher string, watch bool) *adapter.AppTrafficSnapshot {
	coord := s.coord()
	if coord == nil {
		return nil
	}
	return coord.SetAppTrafficWatch(watcher, watch)
}

// SetAllTrafficWatch starts (watch) or stops the "all-traffic" stream for
// Admin Tools' All Traffic page; starting returns the current list.
func (s *Service) SetAllTrafficWatch(watcher string, watch bool) []adapter.TrafficConnection {
	coord := s.coord()
	if coord == nil || !s.AdminToolsEnabled() {
		return []adapter.TrafficConnection{}
	}
	if rows := coord.SetAllTrafficWatch(watcher, watch); rows != nil {
		return rows
	}
	return []adapter.TrafficConnection{}
}

// SetAppLimits replaces the per-app speed caps. The client keeps them in
// IndexedDB and sends them again whenever the service starts.
func (s *Service) SetAppLimits(rules []adapter.AppLimitRule) {
	coord := s.coord()
	if coord == nil {
		return
	}
	coord.SetAppLimits(rules)
}

// SetAppRoutes replaces which apps go through another internet. The client
// keeps them in IndexedDB and sends them again whenever the service starts.
func (s *Service) SetAppRoutes(rules []adapter.AppRouteRule) {
	coord := s.coord()
	if coord == nil {
		return
	}
	coord.SetAppRoutes(rules)
}

// SetAppTunnels replaces which apps (or the whole PC) go through a saved
// Dedicated IP (WireGuard). The client keeps them in IndexedDB and sends
// them again whenever the service starts.
func (s *Service) SetAppTunnels(rules []adapter.AppTunnelRule) {
	coord := s.coord()
	if coord == nil {
		return
	}
	coord.SetAppTunnels(rules)
}

// Gaming: a game profile has an active connection, or had one in the last
// minute ("only while gaming" caps apply). Changes come on "gaming-state".
func (s *Service) Gaming() bool {
	coord := s.coord()
	if coord == nil {
		return false
	}
	return coord.Gaming()
}
