//go:build !windows

package main

import (
	"net/netip"
	"runtime"

	"github.com/lagzap/lagzap/option"
	E "github.com/lagzap/zap/common/exceptions"
	F "github.com/lagzap/zap/common/format"
)

func (s *Service) StartProxy() error {
	coord := s.coord()
	if s.lagzap == nil {
		return E.New("service is not running")
	}
	defer coord.ApplyAllTitleStates()
	// The last step of the start: Dedicated IP tunnels start now.
	defer coord.WireGuardReady()

	return s.lagzap.Inbound().Create(
		s.ctx,
		s.lagzap.Router(),
		s.lagzap.Logger().NewLogger(F.ToString("[tun]")),
		"tun",
		"tun",
		&option.TunInboundOptions{
			InterfaceName: "lagzap",
			AutoRedirect:  true,
			AutoRoute:     true,
			Stack:         "gvisor",
			Address: []netip.Prefix{
				netip.MustParsePrefix("172.18.0.1/30"),
				netip.MustParsePrefix("fd4c:5a7a:9d3e::1/126"),
			},
		},
	)
}

func (s *Service) StopProxy() error {
	defer runtime.GC()
	if s.lagzap == nil {
		return E.New("tun not found")
	}
	return s.lagzap.Inbound().Remove("tun")
}

func (s *Service) IsProxyRunning() (running bool) {
	if s.lagzap == nil {
		running = false
	} else {
		_, running = s.lagzap.Inbound().Get("tun")
	}
	return running
}

// SetVirtualAdapter is a no-op here: outside Windows the TUN is the only
// capture mode.
func (s *Service) SetVirtualAdapter(enabled bool) error {
	s.virtualAdapter = enabled
	return nil
}
