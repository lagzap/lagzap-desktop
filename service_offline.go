package main

import (
	"github.com/lagzap/lagzap/adapter"
	"github.com/lagzap/lagzap/coordinator"
	E "github.com/lagzap/zap/common/exceptions"
)

// The offline start: the coordinator saves its data sealed after each good
// sync; the next start opens the app and routes from it straight away while
// the sync runs in the background (coordinator/offline_cache.go).

// OfflineDataSavedAt is when the servers last confirmed the saved data for
// this sign-in (Unix ms; 0 when there is none). Works before the service
// starts, so the app can skip its start screen at once.
func (s *Service) OfflineDataSavedAt(token string) int64 {
	at := coordinator.OfflineCacheSavedAt(token)
	if at.IsZero() {
		return 0
	}
	return at.UnixMilli()
}

// OfflineDataMaxAgeMs is how old saved data may be and still be used.
func (s *Service) OfflineDataMaxAgeMs() int64 {
	return coordinator.OfflineCacheMaxAge.Milliseconds()
}

// LoadOfflineData puts the saved data in place in the running service and
// returns the app's saved account copy (JSON).
func (s *Service) LoadOfflineData() (string, error) {
	coord := s.coord()
	provider, ok := coord.(adapter.OfflineCacheProvider)
	if !ok || !s.IsReady() {
		return "", E.New("service not running")
	}
	return provider.LoadOfflineCache()
}

// SaveOfflineIdentity keeps the app's account copy (its /data answer) in the
// sealed cache instead of the app's own storage.
func (s *Service) SaveOfflineIdentity(identity string) {
	coord := s.coord()
	if provider, ok := coord.(adapter.OfflineCacheProvider); ok && s.IsReady() {
		provider.SetOfflineIdentity(identity)
	}
}

// ClearOfflineData deletes the saved data (signed out).
func (s *Service) ClearOfflineData() {
	coordinator.ClearOfflineCache()
}

// RetryInterfaceCheck checks a network connection again now: its internet,
// then every LagZap server over it (the "New internet connection" popup's
// Retry). False when it can't run now (the full analysis covers it).
func (s *Service) RetryInterfaceCheck(name string) bool {
	coord := s.coord()
	if retrier, ok := coord.(adapter.InterfaceOptimizeRetrier); ok && s.IsReady() {
		return retrier.RetryInterfaceOptimize(name)
	}
	return false
}
