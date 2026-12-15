package main

import (
	"context"
	"fmt"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/lagzap/lagzap"
	"github.com/lagzap/lagzap-desktop/constant"
	"github.com/lagzap/lagzap-desktop/localproxy"
	"github.com/lagzap/lagzap/adapter"
	"github.com/lagzap/lagzap/common/device"
	lagzapConstant "github.com/lagzap/lagzap/constant"
	"github.com/lagzap/lagzap/include"
	"github.com/lagzap/lagzap/log"
	"github.com/lagzap/zap/common/control"
	E "github.com/lagzap/zap/common/exceptions"
	"github.com/lagzap/zap/service"
	"github.com/wailsapp/wails/v3/pkg/application"
)

type Service struct {
	adapter.LifecycleService
	ctx              context.Context
	runtimeCtx       context.Context
	cancel           context.CancelFunc
	app              *application.App
	window           *application.WebviewWindow
	systray          *application.SystemTray
	lagzap           *lagzap.LagZap
	coordinatorRef   atomic.Pointer[adapter.Coordinator]
	dnsRouter        adapter.DNSRouter
	logFactory       log.ObservableFactory
	localProxy       *localproxy.Proxy
	discovering      atomic.Bool
	lastDiscovery    atomic.Int64
	stopMu           sync.Mutex // one StopService at a time (see there)
	proxyDNSRequests bool
	dnsResolver      string
	// dnsLookupProtocol: auto, tcp or udp (DNS lookups off is proxyDNSRequests false).
	dnsLookupProtocol string
	// dnsProtocolApplied: the protocol the running DNS transports use.
	dnsProtocolApplied string
	// dnsResolverApplied: the resolver id the running DNS transports use.
	dnsResolverApplied string
	// proxyDNSApplied: proxyDNSAppliedValue is what the running service uses.
	proxyDNSApplied      bool
	proxyDNSAppliedValue bool
	// gamingPriority: Settings > Routing "Prioritize gaming traffic", kept
	// here so a service restart applies it again.
	gamingPriority bool
	// loadBalanceWeights: the user's load balancing weights per adapter
	// (1..10; left out = automatic), applied again on a service restart.
	loadBalanceWeights map[string]uint32
	// loadBalancePool: adapters flagged Load balance (empty = every adapter).
	loadBalancePool []string
	// meteredInterfaces: adapters marked metered; load balancing skips them.
	meteredInterfaces []string
	// quitApp quits LagZap like the tray's Quit (set by main).
	quitApp func()
	// virtualAdapter: on Windows, capture through LagZap's TUN instead of
	// the NDIS driver (service_proxy_windows.go).
	virtualAdapter bool
}

const (
	LAGZAP_DEFAULT_SESSION_ID    = "00000000-0000-0000-0000-000000000000"
	LAGZAP_DEFAULT_SUBSCRIBER_ID = "00000000-0000-0000-0000-000000000000"
)

func (s *Service) New(ctx context.Context, app *application.App) {
	lagzapConstant.SetShellVersion(constant.SemVer())
	s.ctx = lagzap.Context(ctx, include.InboundRegistry(), include.OutboundRegistry(), include.EndpointRegistry(), include.DNSTransportRegistry(), include.ServiceRegistry())
	s.app = app
}

func (s *Service) ReloadService() error {
	// "Connecting" on the start screen: what each part took, in one line.
	started := time.Now()
	mark := started
	var took []string
	lap := func(name string) {
		took = append(took, fmt.Sprintf("%s %dms", name, time.Since(mark).Milliseconds()))
		mark = time.Now()
	}
	defer func() {
		fmt.Printf("startup: connecting %dms: %s\n", time.Since(started).Milliseconds(), strings.Join(took, ", "))
	}()
	lagzapConstant.SetShellVersion(constant.SemVer())
	if s.lagzap != nil {
		_ = s.StopProxy()
		_ = s.StopService()
	}
	ctx, cancel := context.WithCancel(s.ctx)
	s.cancel = cancel

	lap("stop old")
	options := s.generateConfig()
	instance, err := lagzap.New(lagzap.Options{
		Context: ctx,
		Options: options,
	})
	if err != nil {
		cancel()
		return E.Cause(err, "create service")
	}
	lap("create")
	err = instance.Start()
	if err != nil {
		s.StopService()
		return E.Cause(err, "start service")
	}
	lap("start")
	device.WarmDeviceHash()
	s.runtimeCtx = ctx
	s.dnsRouter = service.FromContext[adapter.DNSRouter](ctx)
	coordinator := service.FromContext[adapter.Coordinator](ctx)
	s.setCoord(coordinator)
	coordinator.Listen(func(event string, data any) {
		// Never jsonClone here. Cloning every coordinator event under connection
		// storms (Telegram etc.) stalls the dial path — connections appear but
		// are not proxied. Snapshot cloning belongs only in startMonitoring /
		// GetConnections / GetLatestRouteProbes (once per second).
		s.app.Event.Emit(event, data)
		if event == "client_info" {
			go s.refreshDNSResolver()
		}
	})
	s.applyUIBackground()
	coordinator.SetGamingPriority(s.gamingPriority)
	coordinator.SetLoadBalanceWeights(s.loadBalanceWeights)
	coordinator.SetLoadBalancePool(s.loadBalancePool)
	coordinator.SetMeteredInterfaces(s.meteredInterfaces)
	if settings := coordinator.GetClientSettings(); settings != nil && settings.ProxyDnsRequests != nil {
		s.proxyDNSRequests = settings.GetProxyDnsRequests()
	}
	if settings := coordinator.GetClientSettings(); settings != nil {
		s.dnsResolver = settings.GetDnsResolver()
	}
	s.lagzap = instance
	s.refreshDNSResolver()

	lap("setup")
	if err := s.startKnownEndpoints(); err != nil {
		_ = s.StopService()
		return E.Cause(err, "start local proxy")
	}
	go s.watchSyncEndpoints(ctx)
	lap("find servers")
	s.app.Event.Emit("service-started")

	go s.startMonitoring()

	s.logFactory = instance.Logger()
	// Needs s.lagzap and s.logFactory: called any earlier it did nothing, and
	// "Proxy DNS requests" stayed off until toggled.
	if err := s.applyProxyDNSConfig(); err != nil {
		fmt.Printf("proxy dns config: %v\n", err)
	}
	go s.startLogging()
	return nil
}

// coord: the running coordinator, or nil while the service is stopped.
func (s *Service) coord() adapter.Coordinator {
	if p := s.coordinatorRef.Load(); p != nil {
		return *p
	}
	return nil
}

func (s *Service) setCoord(c adapter.Coordinator) {
	if c == nil {
		s.coordinatorRef.Store(nil)
		return
	}
	s.coordinatorRef.Store(&c)
}

func (s *Service) StopService() error {
	// One stop at a time: tray Quit, the UI and a failed start can stop at
	// once, and the slower call used the coordinator the other had just
	// cleared (a nil panic on quit). A second stop waits for the first,
	// then finds nothing running.
	s.stopMu.Lock()
	defer s.stopMu.Unlock()
	instance, coordinator, runtimeCtx := s.lagzap, s.coord(), s.runtimeCtx
	if instance == nil {
		return nil
	}
	if coordinator != nil {
		// First, while every leg and the network stack are still up: relay
		// sessions tell their relay so the game servers see the player leave,
		// and the games' own connections close cleanly.
		coordinator.CloseAllConnections()
		coordinator.Disconnect()
	}
	if runtimeCtx != nil {
		if winpkFilter := service.FromContext[adapter.WinpkFilter](runtimeCtx); winpkFilter != nil {
			winpkFilter.SetProxyDNSRequests(false)
		}
	}
	s.proxyDNSApplied = false
	_ = s.StopProxy()
	if s.cancel != nil {
		s.cancel()
	}
	err := instance.Close()
	s.lagzap = nil
	s.setCoord(nil)
	s.dnsRouter = nil
	s.runtimeCtx = nil
	s.app.Event.Emit("service-stopped")
	if bootstrapErr := s.StartBootstrapLocalProxy(); bootstrapErr != nil {
		fmt.Printf("localproxy bootstrap after stop: %v\n", bootstrapErr)
	}
	return err
}

func (s *Service) FindAvailableInterfaces() {
	coord := s.coord()
	if coord == nil {
		return
	}
	coord.FindAvailableInterfaces()
}

func (s *Service) GetInterfaces() (*control.Interface, []*control.Interface) {
	coord := s.coord()
	if coord == nil {
		return nil, nil
	}
	return coord.GetDefaultInterface(), coord.GetAvailableInterfaces()
}

// GetDefaultInterfaceFallback says whether LagZap left the main adapter
// because it has no internet, and which one it uses meanwhile.
func (s *Service) GetDefaultInterfaceFallback() adapter.DefaultInterfaceFallback {
	coord := s.coord()
	if coord == nil {
		return adapter.DefaultInterfaceFallback{}
	}
	return coord.DefaultInterfaceFallback()
}

// GetTrafficTakeover says whether another VPN app holds the PC's internet
// route and DNS, which keeps LagZap from proxying DNS requests.
func (s *Service) GetTrafficTakeover() adapter.TrafficTakeover {
	coord := s.coord()
	if coord == nil {
		return adapter.TrafficTakeover{}
	}
	return coord.TrafficTakeover()
}

// SetAdapterOrder sets the adapter order of the Multi Internet page: the
// order backups take over in, the Default first.
func (s *Service) SetAdapterOrder(names []string) {
	coord := s.coord()
	if coord == nil {
		return
	}
	coord.SetAdapterOrder(names)
}

// SetDNSRelay sets the relay DNS lookups go through (Multi Internet page);
// "" lets LagZap pick the best one.
func (s *Service) SetDNSRelay(nodeID string) {
	coord := s.coord()
	if coord == nil || !coord.SetDNSRelay(nodeID) {
		return
	}
	// The DNS servers keep their socket while it answers: open new ones so
	// lookups move to the new relay now.
	if err := s.reopenRemoteDNSTransports(); err != nil {
		s.logFactory.Logger().Warn("dns relay: ", err)
	}
}

// GetDNSRelays lists the relays DNS lookups can go through, the ones with a
// working route first.
func (s *Service) GetDNSRelays() []adapter.DNSRelayChoice {
	coord := s.coord()
	if coord == nil {
		return nil
	}
	return coord.DNSRelayChoices()
}

// RateSession sends the user's rating of a session the
// "stats-rate-session" event asked about.
func (s *Service) RateSession(sessionID string, stars uint32, reasons []string, comment string) error {
	coord := s.coord()
	if coord == nil {
		return nil
	}
	return coord.RateSession(sessionID, stars, reasons, comment)
}

// HasRateableSession reports whether the profile card's rate button has a
// session to rate (running, or ended in the last two hours).
func (s *Service) HasRateableSession(profileID string) bool {
	coord := s.coord()
	if coord == nil {
		return false
	}
	return coord.HasRateableSession(profileID)
}

// RateProfileSession sends a rating the user gave from a profile card.
func (s *Service) RateProfileSession(profileID string, stars uint32, reasons []string, comment string) error {
	coord := s.coord()
	if coord == nil {
		return nil
	}
	return coord.RateProfileSession(profileID, stars, reasons, comment)
}

// GetConnectionDetails explains one Connections page row: how its profile
// carries it and the legs it uses now.
func (s *Service) GetConnectionDetails(id string) *adapter.ConnectionDetails {
	coord := s.coord()
	if coord == nil {
		return nil
	}
	return coord.GetConnectionDetails(id)
}

// GetConnectionChart is one Connections page row's latency and speed over
// a range ("1m", "5m", "15m", "60m").
func (s *Service) GetConnectionChart(id, rangeKey string) *adapter.ConnectionChart {
	coord := s.coord()
	if coord == nil {
		return nil
	}
	return coord.GetConnectionChart(id, rangeKey)
}

// GetConnectionLog is one Connections page row's console lines (admins
// only), oldest first.
func (s *Service) GetConnectionLog(id string) ([]adapter.ConnectionLogLine, error) {
	coord := s.coord()
	if coord == nil {
		return nil, nil
	}
	return coord.GetConnectionLog(id)
}

// GetProfileLog is every connection's console lines of a profile, merged
// by time (admins only).
func (s *Service) GetProfileLog(profileID string) ([]adapter.ConnectionLogLine, error) {
	coord := s.coord()
	if coord == nil {
		return nil, nil
	}
	return coord.GetProfileLog(profileID)
}

// GetTitleLog is every connection's console lines of a title, merged by
// time (admins only).
func (s *Service) GetTitleLog(titleID string) ([]adapter.ConnectionLogLine, error) {
	coord := s.coord()
	if coord == nil {
		return nil, nil
	}
	return coord.GetTitleLog(titleID)
}

// GetProfileStats is a profile's statistics as collected right now (admins
// only).
func (s *Service) GetProfileStats(profileID string) (adapter.LiveStats, error) {
	coord := s.coord()
	if coord == nil {
		return adapter.LiveStats{}, nil
	}
	return coord.GetProfileStats(profileID)
}

// GetTitleStats is a title's statistics as collected right now (admins
// only).
func (s *Service) GetTitleStats(titleID string) (adapter.LiveStats, error) {
	coord := s.coord()
	if coord == nil {
		return adapter.LiveStats{}, nil
	}
	return coord.GetTitleStats(titleID)
}

func (s *Service) NeedWIFIState() bool {
	return s.lagzap.Router().NeedWIFIState()
}

func (s *Service) IsRunning() bool {
	return s.lagzap != nil
}

func (s *Service) GetVersion() string {
	return constant.SemVer()
}

func (s *Service) GetCoreVersion() string {
	return lagzapConstant.Version
}

func (s *Service) GetChannel() string {
	return constant.Channel()
}

// CheckForUpdates checks now, in the background; a found update downloads
// and the main window offers Restart & apply. The app follows the
// "wails:updater:*" events and GetUpdateStatus.
func (s *Service) CheckForUpdates() error {
	if !updaterReady.Load() {
		return errUpdatesDisabled
	}
	go func() { _ = checkAndDownloadUpdate(s.app) }()
	return nil
}

// GetUpdateStatus is where the updater is: checking, downloading, ready for
// Restart & apply (with the release's version and notes), or an error.
func (s *Service) GetUpdateStatus() UpdateStatus {
	return updateStatus(s.app)
}

// RestartToUpdate is Restart & apply: LagZap closes, the staged update is
// swapped in and LagZap starts again.
func (s *Service) RestartToUpdate() error {
	return restartForUpdate(s.app)
}

func (s *Service) IsReady() bool {
	coord := s.coord()
	return coord != nil
}

func (s *Service) IsConnected() bool {
	coord := s.coord()
	return coord != nil && coord.Status() == adapter.StatusConnected
}

func (s *Service) IsConnecting() bool {
	coord := s.coord()
	if coord == nil {
		return false
	}
	return coord.IsConnecting()
}

func (s *Service) CancelConnect() {
	coord := s.coord()
	if coord == nil {
		return
	}
	coord.CancelConnect()
}

func (s *Service) SetWindow(window *application.WebviewWindow) {
	s.window = window
}

func (s *Service) SetSystray(systray *application.SystemTray) {
	s.systray = systray
}

// StartBootstrapLocalProxy starts the auth API proxy before ReloadService so the
// embedded frontend can reach /data and /token on first load (production builds).
func (s *Service) StartBootstrapLocalProxy() error {
	if s.localProxy != nil && s.localProxy.Running() {
		return nil
	}
	return s.startKnownEndpoints()
}

func (s *Service) IsLocalProxyRunning() bool {
	return s.localProxy != nil && s.localProxy.Running()
}

// startKnownEndpoints serves the API at once through the endpoints already
// known and gives them to the coordinator; the current list is looked up
// behind it (localproxy/endpoints.go). With none known yet (the first
// start) it waits for that lookup.
func (s *Service) startKnownEndpoints() error {
	known, saved := localproxy.Known(constant.Version)
	if !saved {
		var hosts []string
		if coord := s.coord(); coord != nil {
			hosts = coord.Endpoints()
		}
		found, err := localproxy.Discover(s.ctx, s.dnsRouter, constant.Version, hosts)
		if err != nil {
			fmt.Printf("discovery: %v (using %v)\n", err, found.Targets)
		}
		known = found
		s.lastDiscovery.Store(time.Now().UnixMilli())
	}
	if coord := s.coord(); coord != nil {
		coord.AppendDiscoveredEndpoints(known.Hosts)
	}
	if err := s.startLocalProxy(known.Targets); err != nil {
		return err
	}
	if saved {
		s.rediscover(true)
	}
	return nil
}

// rediscoverEvery: discovery runs again on a failure at most this often.
const rediscoverEvery = 30 * time.Second

// rediscover looks the endpoints up again in the background, one lookup at
// a time. The coordinator gets every endpoint found; the proxy's list is
// replaced only by one the lookup actually found.
func (s *Service) rediscover(force bool) {
	now := time.Now().UnixMilli()
	if !force && now-s.lastDiscovery.Load() < rediscoverEvery.Milliseconds() {
		return
	}
	if !s.discovering.CompareAndSwap(false, true) {
		return
	}
	s.lastDiscovery.Store(now)
	go func() {
		defer s.discovering.Store(false)
		var hosts []string
		if coord := s.coord(); coord != nil {
			hosts = coord.Endpoints()
		}
		found, err := localproxy.Discover(s.ctx, s.dnsRouter, constant.Version, hosts)
		if coord := s.coord(); coord != nil {
			coord.AppendDiscoveredEndpoints(found.Hosts)
		}
		if err != nil {
			fmt.Printf("discovery: %v (keeping the endpoints in use)\n", err)
			return
		}
		fmt.Printf("discovery: upstreams %v\n", found.Targets)
		if s.IsLocalProxyRunning() {
			if err := s.startLocalProxy(found.Targets); err != nil {
				fmt.Printf("discovery: %v\n", err)
			}
		}
	}()
}

// watchSyncEndpoints looks the endpoints up again while the coordinator
// can't reconnect: the ones it has may all be gone.
func (s *Service) watchSyncEndpoints(ctx context.Context) {
	ticker := time.NewTicker(rediscoverEvery)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			if coord := s.coord(); coord != nil && coord.Status() == adapter.StatusReconnecting {
				s.rediscover(false)
			}
		}
	}
}

// startLocalProxy serves the API through the first of targets; the others
// take over when it fails.
func (s *Service) startLocalProxy(targets []string) error {
	if s.localProxy == nil {
		s.localProxy = localproxy.New()
	}
	return s.localProxy.Start(localproxy.Config{
		Targets:     targets,
		Context:     s.ctx,
		DNS:         s.dnsRouter,
		BindIface:   func() string { return localproxy.BindInterface(s.coord()) },
		OnAllFailed: func() { s.rediscover(false) },
	})
}

func (s *Service) StopLocalProxy() error {
	if s.localProxy == nil {
		return nil
	}
	return s.localProxy.Stop()
}
