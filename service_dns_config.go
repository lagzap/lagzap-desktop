package main

import (
	"github.com/lagzap/lagzap/adapter"
	C "github.com/lagzap/lagzap/constant"
	E "github.com/lagzap/zap/common/exceptions"
	"github.com/lagzap/zap/service"
)

func (s *Service) applyProxyDNSConfig() error {
	// Not while StopService closes the service: its DNS servers are gone then.
	s.stopMu.Lock()
	defer s.stopMu.Unlock()
	coord := s.coord()
	if s.lagzap == nil || s.runtimeCtx == nil || s.logFactory == nil {
		return nil
	}

	if winpkFilter := service.FromContext[adapter.WinpkFilter](s.runtimeCtx); winpkFilter != nil {
		winpkFilter.SetProxyDNSRequests(s.proxyDNSRequests)
	}

	transportMgr := service.FromContext[adapter.DNSTransportManager](s.runtimeCtx)
	if transportMgr == nil {
		return E.New("dns transport manager unavailable")
	}
	resolver := s.effectiveDNSResolver()
	err := transportMgr.Create(
		s.runtimeCtx,
		s.logFactory.Logger(),
		"remote-lagzap",
		C.DNSTypeUDP,
		remoteLagZapDNSServerOptions(s.proxyDNSRequests, resolver),
	)
	if err != nil {
		return E.Cause(err, "update remote-lagzap dns transport")
	}
	s.dnsResolverApplied = resolver

	defaultTag := "local"
	if s.proxyDNSRequests {
		defaultTag = "remote-lagzap"
	}
	if err := transportMgr.SetDefault(defaultTag); err != nil {
		return E.Cause(err, "update default dns server")
	}

	s.proxyDNSApplied = true
	s.proxyDNSAppliedValue = s.proxyDNSRequests

	if coord != nil {
		_ = coord.ApplyAllProfileStates()
	}
	return nil
}

// reopenRemoteDNSTransports creates the remote DNS servers again, so their
// next lookup opens a new socket on the relay picked now.
func (s *Service) reopenRemoteDNSTransports() error {
	s.stopMu.Lock()
	defer s.stopMu.Unlock()
	if s.lagzap == nil || s.runtimeCtx == nil || s.logFactory == nil {
		return nil
	}
	transportMgr := service.FromContext[adapter.DNSTransportManager](s.runtimeCtx)
	if transportMgr == nil {
		return E.New("dns transport manager unavailable")
	}
	resolver := s.effectiveDNSResolver()
	if err := transportMgr.Create(s.runtimeCtx, s.logFactory.Logger(), "remote-lagzap", C.DNSTypeUDP, remoteLagZapDNSServerOptions(s.proxyDNSRequests, resolver)); err != nil {
		return E.Cause(err, "reopen remote-lagzap dns transport")
	}
	s.dnsResolverApplied = resolver
	if err := transportMgr.Create(s.runtimeCtx, s.logFactory.Logger(), "remote-lagzap-proxied", C.DNSTypeUDP, remoteLagZapProxiedDNSServerOptions()); err != nil {
		return E.Cause(err, "reopen remote-lagzap-proxied dns transport")
	}
	return nil
}
