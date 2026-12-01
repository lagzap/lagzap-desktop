package main

import (
	"runtime"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/lagzap/lagzap/adapter"
	D "github.com/lagzap/zap/data"
)

// slowSettingsCoordinator takes a moment to save settings, like the real
// one (it locks, merges and sends an event), which leaves room for a stop.
type slowSettingsCoordinator struct {
	adapter.Coordinator
	saves atomic.Int64
}

func (c *slowSettingsCoordinator) SetClientSettings(*D.ClientSettings) {
	c.saves.Add(1)
	runtime.Gosched()
}

func (c *slowSettingsCoordinator) GetClientSettings() *D.ClientSettings {
	return nil
}

// Settings saved from the UI while the service stops (a failed start stops
// it right away) used to panic: the coordinator was checked, cleared by the
// stop, then used. A crash report from v0.1.3-beta.15 had exactly this in
// SetClientSettings.
func TestSettingsSaveDuringStopDoesNotPanic(t *testing.T) {
	s := &Service{}
	fake := &slowSettingsCoordinator{}
	settings := &D.ClientSettings{}
	stop := make(chan struct{})
	var wg sync.WaitGroup
	// Start and stop over and over.
	wg.Add(1)
	go func() {
		defer wg.Done()
		for {
			select {
			case <-stop:
				return
			default:
			}
			s.setCoord(fake)
			runtime.Gosched()
			s.setCoord(nil)
		}
	}()
	// Save settings from several UI calls at once.
	panics := make(chan any, 8)
	for range 4 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			defer func() {
				if r := recover(); r != nil {
					panics <- r
				}
			}()
			for {
				select {
				case <-stop:
					return
				default:
				}
				s.SetClientSettings(settings)
			}
		}()
	}
	time.Sleep(2 * time.Second)
	close(stop)
	wg.Wait()
	close(panics)
	for r := range panics {
		t.Fatalf("saving settings while the service stops panicked: %v", r)
	}
	if fake.saves.Load() == 0 {
		t.Fatal("no save reached the coordinator; the test did not race anything")
	}
	t.Logf("%d saves reached the coordinator", fake.saves.Load())
}
