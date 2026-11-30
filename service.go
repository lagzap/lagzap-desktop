package main

import (
	"context"
	"fmt"
	"strings"
	"sync"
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
	coordinator      adapter.Coordinator
	dnsRouter        adapter.DNSRouter
	logFactory       log.ObservableFactory
	localProxy       *localproxy.Proxy
	stopMu           sync.Mutex // one StopService at a time (see there)
	proxyDNSRequests bool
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
	s.coordinator = service.FromContext[adapter.Coordinator](ctx)
	s.coordinator.Listen(func(event string, data any) {
		// Never jsonClone here. Cloning every coordinator event under connection
		// storms (Telegram etc.) stalls the dial path — connections appear but
		// are not proxied. Snapshot cloning belongs only in startMonitoring /
		// GetConnections / GetLatestRouteProbes (once per second).
		s.app.Event.Emit(event, data)
	})
	s.applyUIBackground()
	s.coordinator.SetGamingPriority(s.gamingPriority)
	s.coordinator.SetLoadBalanceWeights(s.loadBalanceWeights)
	s.coordinator.SetLoadBalancePool(s.loadBalancePool)
	s.coordinator.SetMeteredInterfaces(s.meteredInterfaces)
	if settings := s.coordinator.GetClientSettings(); settings != nil && settings.ProxyDnsRequests != nil {
		s.proxyDNSRequests = settings.GetProxyDnsRequests()
	}
	s.lagzap = instance

	lap("setup")
	if err := s.discoverAndStartLocalProxy(); err != nil {
		_ = s.StopService()
		return E.Cause(err, "discover and start local proxy")
	}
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

func (s *Service) StopService() error {
	// One stop at a time: tray Quit, the UI and a failed start can stop at
	// once, and the slower call used the coordinator the other had just
	// cleared (a nil panic on quit). A second stop waits for the first,
	// then finds nothing running.
	s.stopMu.Lock()
	defer s.stopMu.Unlock()
	instance, coordinator, runtimeCtx := s.lagzap, s.coordinator, s.runtimeCtx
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
	s.coordinator = nil
	s.dnsRouter = nil
	s.runtimeCtx = nil
	s.app.Event.Emit("service-stopped")
	if bootstrapErr := s.StartBootstrapLocalProxy(); bootstrapErr != nil {
		fmt.Printf("localproxy bootstrap after stop: %v\n", bootstrapErr)
	}
	return err
}

func (s *Service) FindAvailableInterfaces() {
	if s.coordinator == nil {
		return
	}
	s.coordinator.FindAvailableInterfaces()
}

func (s *Service) GetInterfaces() (*control.Interface, []*control.Interface) {
	if s.coordinator == nil {
		return nil, nil
	}
	return s.coordinator.GetDefaultInterface(), s.coordinator.GetAvailableInterfaces()
}

// GetDefaultInterfaceFallback says whether LagZap left the main adapter
// because it has no internet, and which one it uses meanwhile.
func (s *Service) GetDefaultInterfaceFallback() adapter.DefaultInterfaceFallback {
	if s.coordinator == nil {
		return adapter.DefaultInterfaceFallback{}
	}
	return s.coordinator.DefaultInterfaceFallback()
}

// GetTrafficTakeover says whether another VPN app holds the PC's internet
// route and DNS, which keeps LagZap from proxying DNS requests.
func (s *Service) GetTrafficTakeover() adapter.TrafficTakeover {
	if s.coordinator == nil {
		return adapter.TrafficTakeover{}
	}
	return s.coordinator.TrafficTakeover()
}

// SetAdapterOrder sets the adapter order of the Multi Internet page: the
// order backups take over in, the Default first.
func (s *Service) SetAdapterOrder(names []string) {
	if s.coordinator == nil {
		return
	}
	s.coordinator.SetAdapterOrder(names)
}

// RateSession sends the user's rating of a session the
// "stats-rate-session" event asked about.
func (s *Service) RateSession(sessionID string, stars uint32, reasons []string, comment string) error {
	if s.coordinator == nil {
		return nil
	}
	return s.coordinator.RateSession(sessionID, stars, reasons, comment)
}

// HasRateableSession reports whether the profile card's rate button has a
// session to rate (running, or ended in the last two hours).
func (s *Service) HasRateableSession(profileID string) bool {
	if s.coordinator == nil {
		return false
	}
	return s.coordinator.HasRateableSession(profileID)
}

// RateProfileSession sends a rating the user gave from a profile card.
func (s *Service) RateProfileSession(profileID string, stars uint32, reasons []string, comment string) error {
	if s.coordinator == nil {
		return nil
	}
	return s.coordinator.RateProfileSession(profileID, stars, reasons, comment)
}

// GetConnectionDetails explains one Connections page row: how its profile
// carries it and the legs it uses now.
func (s *Service) GetConnectionDetails(id string) *adapter.ConnectionDetails {
	if s.coordinator == nil {
		return nil
	}
	return s.coordinator.GetConnectionDetails(id)
}

// GetConnectionChart is one Connections page row's latency and speed over
// a range ("1m", "5m", "15m", "60m").
func (s *Service) GetConnectionChart(id, rangeKey string) *adapter.ConnectionChart {
	if s.coordinator == nil {
		return nil
	}
	return s.coordinator.GetConnectionChart(id, rangeKey)
}

// GetConnectionLog is one Connections page row's console lines (admins
// only), oldest first.
func (s *Service) GetConnectionLog(id string) ([]adapter.ConnectionLogLine, error) {
	if s.coordinator == nil {
		return nil, nil
	}
	return s.coordinator.GetConnectionLog(id)
}

// GetProfileLog is every connection's console lines of a profile, merged
// by time (admins only).
func (s *Service) GetProfileLog(profileID string) ([]adapter.ConnectionLogLine, error) {
	if s.coordinator == nil {
		return nil, nil
	}
	return s.coordinator.GetProfileLog(profileID)
}

// GetTitleLog is every connection's console lines of a title, merged by
// time (admins only).
func (s *Service) GetTitleLog(titleID string) ([]adapter.ConnectionLogLine, error) {
	if s.coordinator == nil {
		return nil, nil
	}
	return s.coordinator.GetTitleLog(titleID)
}

// GetProfileStats is a profile's statistics as collected right now (admins
// only).
func (s *Service) GetProfileStats(profileID string) (adapter.LiveStats, error) {
	if s.coordinator == nil {
		return adapter.LiveStats{}, nil
	}
	return s.coordinator.GetProfileStats(profileID)
}

// GetTitleStats is a title's statistics as collected right now (admins
// only).
func (s *Service) GetTitleStats(titleID string) (adapter.LiveStats, error) {
	if s.coordinator == nil {
		return adapter.LiveStats{}, nil
	}
	return s.coordinator.GetTitleStats(titleID)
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
	return s.coordinator != nil
}

func (s *Service) IsConnected() bool {
	return s.coordinator != nil && s.coordinator.Status() == adapter.StatusConnected
}

func (s *Service) IsConnecting() bool {
	if s.coordinator == nil {
		return false
	}
	return s.coordinator.IsConnecting()
}

func (s *Service) CancelConnect() {
	if s.coordinator == nil {
		return
	}
	s.coordinator.CancelConnect()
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
	targets, err := localproxy.DiscoverUpstream(s.ctx, nil, constant.Version, nil)
	if err != nil {
		fmt.Printf("localproxy bootstrap upstream: %v (using %v)\n", err, targets)
	}
	return s.startLocalProxy(targets)
}

func (s *Service) IsLocalProxyRunning() bool {
	return s.localProxy != nil && s.localProxy.Running()
}

func (s *Service) discoverAndStartLocalProxy() error {
	if s.coordinator != nil {
		hostsStarted := time.Now()
		hostnames, hostErr := localproxy.DiscoverCoordinatorHosts(s.ctx, s.dnsRouter, constant.Version)
		fmt.Printf("startup: coordinator hosts (DNS) %dms\n", time.Since(hostsStarted).Milliseconds())
		if len(hostnames) > 0 {
			s.coordinator.AppendDiscoveredEndpoints(hostnames)
			if hostErr != nil {
				fmt.Printf("coordinator: using channel fallbacks %v (TXT: %v)\n", hostnames, hostErr)
			} else {
				fmt.Printf("coordinator: endpoints from discovery: %v\n", hostnames)
			}
		} else if hostErr != nil {
			fmt.Printf("coordinator: endpoint discovery skipped: %v\n", hostErr)
		}
	}
	return s.rediscoverLocalProxyUpstream()
}

func (s *Service) rediscoverLocalProxyUpstream() error {
	coordEndpoints := []string(nil)
	if s.coordinator != nil {
		coordEndpoints = s.coordinator.Endpoints()
	}
	targets, err := localproxy.DiscoverUpstream(s.ctx, s.dnsRouter, constant.Version, coordEndpoints)
	if err != nil {
		fmt.Printf("localproxy: upstream discovery note: %v (using %v)\n", err, targets)
	} else {
		fmt.Printf("localproxy: upstreams %v (%s channel)\n", targets, localproxy.ChannelHost(constant.Version))
	}
	return s.startLocalProxy(targets)
}

// startLocalProxy serves the API through the first of targets; the others
// take over when it fails.
func (s *Service) startLocalProxy(targets []string) error {
	if s.localProxy == nil {
		s.localProxy = localproxy.New()
	}
	return s.localProxy.Start(localproxy.Config{
		Targets:   targets,
		Context:   s.ctx,
		DNS:       s.dnsRouter,
		BindIface: func() string { return localproxy.BindInterface(s.coordinator) },
	})
}

func (s *Service) StopLocalProxy() error {
	if s.localProxy == nil {
		return nil
	}
	return s.localProxy.Stop()
}
