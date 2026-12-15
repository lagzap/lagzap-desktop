package main

import (
	"fmt"

	"github.com/lagzap/lagzap/adapter"
	"github.com/lagzap/lagzap/common/device"
	"github.com/lagzap/lagzap/log"
	E "github.com/lagzap/zap/common/exceptions"
	D "github.com/lagzap/zap/data"
)

func (s *Service) SetAccessToken(token string) {
	coord := s.coord()
	if coord == nil {
		return
	}
	coord.SetToken(token)
}

func (s *Service) SetSyncTransportMode(mode adapter.SyncTransportMode) {
	coord := s.coord()
	if coord == nil {
		return
	}
	coord.SetSyncTransportMode(mode)
}

func (s *Service) SetHTTPPolling(enabled bool) {
	coord := s.coord()
	if coord == nil {
		return
	}
	coord.SetHTTPPolling(enabled)
}

func (s *Service) SetLogLevel(logLevel string) {
	coord := s.coord()
	if coord == nil || s.logFactory == nil {
		return
	}
	level, err := log.ParseLevel(logLevel)
	if err != nil {
		return
	}
	s.logFactory.SetLevel(level)
}

func (s *Service) Connect() error {
	coord := s.coord()
	if coord == nil {
		return E.New("coordinator_not_ready")
	}
	return coord.Connect()
}

func (s *Service) Disconnect() {
	coord := s.coord()
	if coord == nil {
		return
	}
	coord.Disconnect()
}

// DisconnectTitle ends every open connection of a title (Connections page).
func (s *Service) DisconnectTitle(id string) {
	coord := s.coord()
	if coord == nil || id == "" {
		return
	}
	coord.CloseByTitle(id)
}

// DisconnectProfile ends every open connection of one profile.
func (s *Service) DisconnectProfile(id string) {
	coord := s.coord()
	if coord == nil || id == "" {
		return
	}
	coord.CloseByProfile(id)
}

// RetryPlan loads the account (plan and access) again now: the banner's
// Retry when the plan could not be loaded.
func (s *Service) RetryPlan() error {
	coord := s.coord()
	if coord == nil {
		return E.New("coordinator_not_ready")
	}
	return coord.RetryAccount()
}

// DropConnections closes the connections with these IDs: after the main
// region changed, the TCP connections still on the old one (UDP moves on
// its own). Returns how many it closed.
func (s *Service) DropConnections(ids []string) int {
	coord := s.coord()
	if coord == nil || len(ids) == 0 {
		return 0
	}
	return coord.CloseConnections(ids)
}

func (s *Service) Status() adapter.ConnectionStatus {
	coord := s.coord()
	if coord == nil {
		return adapter.StatusDisconnected
	}
	return coord.Status()
}

func (s *Service) DeviceHash() string {
	return device.DeviceHash()
}

func (s *Service) Credentials() D.CredentialsPayload {
	coord := s.coord()
	return *coord.GetCredentials()
}

// PlanLimits is what the subscriber's plan allows (zero: no limit).
func (s *Service) PlanLimits() adapter.PlanLimits {
	coord := s.coord()
	if !s.IsReady() {
		return adapter.PlanLimits{}
	}
	return coord.GetPlanLimits()
}

func (s *Service) SyncData() error {
	coord := s.coord()
	if !s.IsReady() {
		return E.New("coordinator_not_ready")
	}
	return coord.SyncData(false)
}

func (s *Service) GetRegions() map[string]*D.Region {
	coord := s.coord()
	if !s.IsReady() {
		return nil
	}
	return coord.GetRegions()
}

func (s *Service) GetTitles() map[string]*D.Title {
	coord := s.coord()
	if !s.IsReady() {
		return nil
	}
	if plan, ok := coord.(adapter.PlanAccessProvider); ok {
		return plan.VisibleTitles()
	}
	return coord.GetTitles()
}

func (s *Service) GetProfiles() map[string]*D.Profile {
	coord := s.coord()
	if !s.IsReady() {
		return nil
	}
	if plan, ok := coord.(adapter.PlanAccessProvider); ok {
		return plan.VisibleProfiles()
	}
	return coord.GetProfiles()
}

func (s *Service) GetTitleStates() map[string]*D.TitleState {
	coord := s.coord()
	if !s.IsReady() {
		return nil
	}
	return coord.GetTitleStates()
}

func (s *Service) GetProfileStates() map[string]*D.ProfileState {
	coord := s.coord()
	if !s.IsReady() {
		return nil
	}
	return coord.GetProfileStates()
}

func (s *Service) GetClientInfo() *D.ClientInfo {
	coord := s.coord()
	if !s.IsReady() {
		return nil
	}
	return coord.GetClientInfo()
}

func (s *Service) GetNodes() map[string]*D.Node {
	coord := s.coord()
	if !s.IsReady() {
		return nil
	}
	if plan, ok := coord.(adapter.PlanAccessProvider); ok {
		return plan.VisibleNodes()
	}
	return coord.GetNodes()
}

// GetAccessOffer is the beta or trial on offer (nil: none).
func (s *Service) GetAccessOffer() *adapter.AccessOffer {
	coord := s.coord()
	if provider, ok := coord.(adapter.AccessOfferProvider); ok && s.IsReady() {
		return provider.GetAccessOffer()
	}
	return nil
}

// CheckAccessOffer refetches the account and returns the offer; polled while
// the Discord login is open in the browser.
func (s *Service) CheckAccessOffer() *adapter.AccessOffer {
	coord := s.coord()
	if provider, ok := coord.(adapter.AccessOfferProvider); ok && s.IsReady() {
		return provider.CheckAccessOffer()
	}
	return nil
}

// StartDiscordTrial returns the Discord login that grants the offer, to open
// in the system browser as it is, or the reason it was refused.
func (s *Service) StartDiscordTrial() adapter.DiscordTrialStart {
	coord := s.coord()
	if provider, ok := coord.(adapter.AccessOfferProvider); ok && s.IsReady() {
		return provider.StartDiscordTrial()
	}
	return adapter.DiscordTrialStart{Code: adapter.AccessStartUnreachable}
}

// GetRouteLevels is the plan's route level and the biggest gain a higher
// level measured, for the overview and the profile page.
func (s *Service) GetRouteLevels() *adapter.RouteLevel {
	coord := s.coord()
	if !s.IsReady() {
		return nil
	}
	if reporter, ok := coord.(adapter.RouteLevelReporter); ok {
		levels := reporter.GetRouteLevels()
		return &levels
	}
	return nil
}

// GetPlanAccess is what the user's plan makes locked or hidden, and its
// limits; Strict false means the server sends no plan data yet.
func (s *Service) GetPlanAccess() *adapter.PlanAccess {
	coord := s.coord()
	if !s.IsReady() {
		return nil
	}
	if plan, ok := coord.(adapter.PlanAccessProvider); ok {
		access := plan.GetPlanAccess()
		return &access
	}
	return nil
}

func (s *Service) VisitTitle(titleId string) {
	coord := s.coord()
	if !s.IsReady() {
		return
	}
	coord.VisitTitle(titleId)
}

func (s *Service) SaveTitleState(titleState *D.TitleState) error {
	coord := s.coord()
	if !s.IsReady() {
		return E.New("coordinator_not_ready")
	}
	if titleState != nil && titleState.Active && !coord.CanActivateTitle(titleState.TitleId) {
		return E.New("active_title_limit")
	}
	err := coord.SaveTitleState(titleState)
	if err != nil {
		return E.Cause(err, "could not save title state in cloud")
	}
	if err := coord.ApplyTitleState(titleState); err != nil {
		return E.Cause(err, "could not apply title state in cloud")
	}
	return nil
}

func (s *Service) SaveProfileState(profileState *D.ProfileState) error {
	coord := s.coord()
	if !s.IsReady() {
		return E.New("coordinator_not_ready")
	}
	if err := coord.SaveProfileState(profileState); err != nil {
		return E.Cause(err, "could not save title state in cloud")
	}
	return coord.ApplyProfileState(profileState)
}

func (s *Service) StartOptimizing() {
	coord := s.coord()
	if !s.IsReady() {
		return
	}
	coord.StartOptimizing(true)
}

func (s *Service) GetRoutes() map[string]*D.RelayRoute {
	coord := s.coord()
	if !s.IsReady() {
		return nil
	}
	return coord.GetRelayRoutes()
}

func (s *Service) GetRoutes2() []*D.Route {
	coord := s.coord()
	if !s.IsReady() {
		return nil
	}
	rr, _ := coord.GetRoutes()
	return rr
}

func (s *Service) GetOptimizeProgress() *D.Optimize {
	coord := s.coord()
	if !s.IsReady() {
		return nil
	}
	return coord.GetOptimize()
}

func (s *Service) GetIfaceEntryRTTs() map[string]float32 {
	coord := s.coord()
	if !s.IsReady() {
		return nil
	}
	return coord.SnapshotIfaceEntryRTTs()
}

func (s *Service) TestSpecificNode(nodeId string) (map[string]*D.RelayRoute, error) {
	coord := s.coord()
	if !s.IsReady() {
		return nil, E.New("coordinator_not_ready")
	}
	return coord.OptimizeSpecificNode(nodeId)
}

func (s *Service) ListPathPings(refresh bool) ([]adapter.PathPingRow, error) {
	coord := s.coord()
	if !s.IsReady() {
		return nil, E.New("coordinator_not_ready")
	}
	return coord.ListPathPings(refresh)
}

func (s *Service) ProbePath(kind, fromID, toID string) (adapter.PathPingRow, error) {
	coord := s.coord()
	if !s.IsReady() {
		return adapter.PathPingRow{}, E.New("coordinator_not_ready")
	}
	return coord.ProbePath(kind, fromID, toID)
}

// ProbeNodeRoutes pings the given relay paths immediately and returns updated
// routes with live latency (used by Estimated Ping on the route diagram).
// iface binds the probe to that NIC when set.
func (s *Service) ProbeNodeRoutes(routes []*D.NodeRoute, iface string) []*D.NodeRoute {
	coord := s.coord()
	if !s.IsReady() {
		return nil
	}
	return coord.ProbeNodeRoutes(routes, iface)
}

// ForceProbeRelay triggers an immediate probe of watched live sessions for a relay.
func (s *Service) ForceProbeRelay(nodeID string) {
	coord := s.coord()
	if !s.IsReady() {
		return
	}
	coord.ForceProbeRelay(nodeID)
}

func (s *Service) ClearDNSCache() {
	coord := s.coord()
	coord.ClearDNSCache()
}

// GetRelayProbePings is the ping measured to each relay (by node id), also
// for relays without routes.
func (s *Service) GetRelayProbePings() map[string]float32 {
	coord := s.coord()
	if !s.IsReady() {
		return nil
	}
	return coord.RelayProbePings()
}

func (s *Service) GetLatency() *D.Latency {
	coord := s.coord()
	return coord.GetLatency()
}

func (s *Service) GetClientSettings() *D.ClientSettings {
	coord := s.coord()
	if coord == nil {
		return nil
	}
	return coord.GetClientSettings()
}

func (s *Service) SetInternetPingTarget(target string) {
	coord := s.coord()
	if coord == nil {
		return
	}
	coord.SetInternetPingTarget(target)
}

func (s *Service) GetInternetPingTarget() string {
	coord := s.coord()
	if coord == nil {
		return "bestPing"
	}
	return coord.InternetPingTargetID()
}

func (s *Service) SetRoutingSettings(routeAccuracy int, routeProtocol int, routeIp int, realtimeOptimization bool, proxyDNSRequests bool) {
	coord := s.coord()
	s.proxyDNSRequests = proxyDNSRequests

	// Apply when the running service uses another value (or none yet), not
	// only on a change here: the first sync after start sends the same value
	// the service read from its settings.
	if !s.proxyDNSApplied || s.proxyDNSAppliedValue != proxyDNSRequests {
		if err := s.applyProxyDNSConfig(); err != nil {
			fmt.Printf("proxy dns config update: %v\n", err)
		}
	}

	if coord == nil {
		return
	}
	accuracy := D.OptimizeAccuracy(routeAccuracy)
	protocol := D.OptimizeProtocol(routeProtocol)
	ip := D.OptimizeIP(routeIp)
	coord.SetClientSettings(&D.ClientSettings{
		RouteAccuracy:        &accuracy,
		RouteProtocol:        &protocol,
		RouteIp:              &ip,
		RealtimeOptimization: &realtimeOptimization,
		ProxyDnsRequests:     &proxyDNSRequests,
	})
}

// SetGamingPriority turns on marking Gaming Traffic profiles' legs as
// real-time traffic, for routers and networks that prioritize it.
func (s *Service) SetGamingPriority(enabled bool) {
	coord := s.coord()
	s.gamingPriority = enabled
	if coord == nil {
		return
	}
	coord.SetGamingPriority(enabled)
}

// SetLoadBalanceWeights sets the user's load balancing weights (adapter ->
// 1..10; left out or 0 = automatic) for High traffic profiles.
func (s *Service) SetLoadBalanceWeights(weights map[string]uint32) {
	coord := s.coord()
	s.loadBalanceWeights = weights
	if coord == nil {
		return
	}
	coord.SetLoadBalanceWeights(weights)
}

// SetLoadBalancePool sets the adapters flagged Load balance on the Multi
// Internet page (empty = every adapter); High traffic profiles use them.
func (s *Service) SetLoadBalancePool(names []string) {
	coord := s.coord()
	s.loadBalancePool = names
	if coord == nil {
		return
	}
	coord.SetLoadBalancePool(names)
}

// SetMeteredInterfaces marks adapters as metered (mobile data, capped
// plans): updates and downloads are never load balanced over them.
func (s *Service) SetMeteredInterfaces(names []string) {
	coord := s.coord()
	s.meteredInterfaces = names
	if coord == nil {
		return
	}
	coord.SetMeteredInterfaces(names)
}

// GetLoadBalanceShares reports each internet's load balancing weight and its
// share of new connections.
func (s *Service) GetLoadBalanceShares(names []string) []adapter.LoadBalanceShare {
	coord := s.coord()
	if coord == nil || len(names) == 0 {
		return nil
	}
	return coord.LoadBalanceShares(names)
}

// SetDNSLookupProtocol sets how DNS lookups travel to the resolver: auto (UDP,
// falling back to TCP), tcp or udp. Turning lookups off is SetRoutingSettings.
func (s *Service) SetDNSLookupProtocol(protocol string) {
	if protocol != "tcp" && protocol != "udp" {
		protocol = "auto"
	}
	s.dnsLookupProtocol = protocol
	if s.dnsProtocolApplied == protocol {
		return
	}
	if err := s.applyProxyDNSConfig(); err != nil {
		fmt.Printf("dns lookup protocol update: %v\n", err)
	}
}

func (s *Service) GetProxyDNSRequests() bool {
	return s.proxyDNSRequests
}

func (s *Service) dnsCountryAdmin() (string, bool) {
	coord := s.coord()
	if coord == nil {
		return "", false
	}
	return coord.GetClientInfo().GetCountry(), coord.IsAdmin()
}

func (s *Service) effectiveDNSResolver() string {
	country, admin := s.dnsCountryAdmin()
	return effectiveDNSResolver(s.dnsResolver, country, admin)
}

// refreshDNSResolver opens the DNS transports again when the resolver in
// effect changed (a new choice, or the country or admin status arrived).
func (s *Service) refreshDNSResolver() {
	if s.lagzap == nil || s.effectiveDNSResolver() == s.dnsResolverApplied {
		return
	}
	if err := s.reopenRemoteDNSTransports(); err != nil {
		fmt.Printf("dns resolver update: %v\n", err)
	}
}

func (s *Service) GetDNSResolverOptions() DNSResolverOptions {
	country, admin := s.dnsCountryAdmin()
	return DNSResolverOptions{
		Allowed: allowedDNSResolvers(country, admin),
		Default: defaultDNSResolverFor(country),
		Current: effectiveDNSResolver(s.dnsResolver, country, admin),
		Restricted: restrictedDNS(country, admin),
	}
}

// SetDNSResolver saves the user's choice ("" = the default for their
// country) and applies it at once.
func (s *Service) SetDNSResolver(id string) {
	if _, known := dnsResolverAddrs[id]; !known {
		id = ""
	}
	s.dnsResolver = id
	s.refreshDNSResolver()
	if coord := s.coord(); coord != nil {
		coord.SetClientSettings(&D.ClientSettings{DnsResolver: &id})
	}
}

func (s *Service) SetClientSettings(settings *D.ClientSettings) {
	coord := s.coord()
	if coord == nil || settings == nil {
		return
	}
	coord.SetClientSettings(settings)
	current := coord.GetClientSettings()
	if current == nil {
		return
	}
	s.applyStartupSettings(current)
}
