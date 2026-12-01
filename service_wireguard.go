package main

import (
	"github.com/lagzap/lagzap/adapter"
	E "github.com/lagzap/zap/common/exceptions"
)

// Dedicated IP (WireGuard) configs: the user's own, one list kept on this
// PC only that every profile picks from; the app sees where each connects and whether it works, never keys.

func (s *Service) GetProfileWireGuard(profileID string) adapter.ProfileWireGuard {
	coord := s.coord()
	if !s.IsReady() {
		return adapter.ProfileWireGuard{}
	}
	return coord.ProfileWireGuard(profileID)
}

// AddProfileWireGuard stores a pasted or dropped config (name: its file
// name, or empty) and selects it; the error says what is wrong in it.
func (s *Service) AddProfileWireGuard(profileID, name, config string) (adapter.ProfileWireGuard, error) {
	coord := s.coord()
	if !s.IsReady() {
		return adapter.ProfileWireGuard{}, E.New("coordinator_not_ready")
	}
	return coord.AddProfileWireGuard(profileID, name, config)
}

func (s *Service) SelectProfileWireGuard(profileID, configID string) error {
	coord := s.coord()
	if !s.IsReady() {
		return E.New("coordinator_not_ready")
	}
	return coord.SelectProfileWireGuard(profileID, configID)
}

func (s *Service) SetProfileWireGuardEnabled(profileID string, enabled bool) error {
	coord := s.coord()
	if !s.IsReady() {
		return E.New("coordinator_not_ready")
	}
	return coord.SetProfileWireGuardEnabled(profileID, enabled)
}

// RemoveWireGuardConfig deletes a saved config; profiles using it turn
// Dedicated IP off.
func (s *Service) RemoveWireGuardConfig(configID string) error {
	coord := s.coord()
	if !s.IsReady() {
		return E.New("coordinator_not_ready")
	}
	return coord.RemoveWireGuardConfig(configID)
}

func (s *Service) GetWireGuardStatus(profileID string) adapter.WireGuardStatus {
	coord := s.coord()
	if !s.IsReady() {
		return adapter.WireGuardStatus{State: adapter.WireGuardOff}
	}
	return coord.WireGuardStatus(profileID)
}

// CheckWireGuardConfig measures one config again now (the user clicked its
// ping): its ping in ms (0: no answer), and while its tunnel runs, the
// tunnel's check right away (its status comes on "wireguard-status").
func (s *Service) CheckWireGuardConfig(configID string) int {
	coord := s.coord()
	if !s.IsReady() {
		return 0
	}
	return coord.CheckWireGuard(configID)
}

// PingWireGuardConfigs is each saved config's ping in ms (0: no answer),
// one ICMP echo to its WireGuard server.
func (s *Service) PingWireGuardConfigs() map[string]int {
	coord := s.coord()
	if !s.IsReady() {
		return map[string]int{}
	}
	return coord.WireGuardConfigPings()
}
