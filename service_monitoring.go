package main

import (
	"encoding/json"
	"time"

	"github.com/lagzap/lagzap/adapter"
	"github.com/lagzap/lagzap/log"
	D "github.com/lagzap/zap/data"
)

type Log struct {
	Time    time.Time `json:"time"`
	Type    string    `json:"type"`
	Payload string    `json:"payload"`
}

func (s *Service) startLogging() {
	subscription, done, err := s.logFactory.Subscribe()
	if err != nil {
		return
	}
	defer s.logFactory.UnSubscribe(subscription)

	var logEntry log.Entry
	for {
		select {
		case <-done:
			return
		case logEntry = <-subscription:
		}
		entry := Log{
			Time:    time.Now(),
			Type:    log.FormatLevel(logEntry.Level),
			Payload: logEntry.Message,
		}
		rememberLog(entry)
		s.app.Event.Emit("log", entry)
	}
}

func (s *Service) startMonitoring() {
	coord := s.coord()
	if coord == nil {
		return
	}
	emitSnapshot := func() {
		coord := s.coord()
		if coord == nil || s.app == nil {
			return
		}
		connections := coord.Connections()
		if connections == nil {
			connections = []*D.ConnectionStats{}
		}
		// Round-trip through encoding/json so the webview always gets plain
		// objects (protobuf message state can confuse Wails serializers).
		s.app.Event.Emit("connections", s.withRelayIssues(jsonClone(connections)))
		s.app.Event.Emit("routes", jsonClone(coord.GetRouteMonitoringData()))
	}

	emitSnapshot()

	tick := time.NewTicker(time.Second)
	defer tick.Stop()
	var last time.Time
	for {
		coord := s.coord()
		select {
		case <-s.ctx.Done():
			return
		case now := <-tick.C:
			if s.lagzap == nil || coord == nil {
				continue
			}
			// Cloning every connection each second is the heaviest stream.
			if uiBackground.Load() && now.Sub(last) < uiBackgroundEvery {
				continue
			}
			last = now
			emitSnapshot()
		}
	}
}

// GetConnections returns the live tracked connection snapshot for UI polling.
func (s *Service) GetConnections() any {
	coord := s.coord()
	if coord == nil {
		return []any{}
	}
	connections := coord.Connections()
	if connections == nil {
		return []any{}
	}
	cloned := jsonClone(connections)
	if cloned == nil {
		return []any{}
	}
	return s.withRelayIssues(cloned)
}

// withRelayIssues adds "protocol" (the sniffed one, when known), "iface"
// (the adapter it went out on, when known) and
// "relay_issue" ({code, detail}) to cloned connection
// rows that LagZap could not relay as configured, so the UI can warn why.
func (s *Service) withRelayIssues(cloned any) any {
	coord := s.coord()
	list, ok := cloned.([]any)
	if !ok || coord == nil {
		return cloned
	}
	issues := coord.ConnectionRelayIssues()
	protocols := coord.ConnectionProtocols()
	ifaces := coord.ConnectionInterfaces()
	if len(issues) == 0 && len(protocols) == 0 && len(ifaces) == 0 {
		return cloned
	}
	for _, item := range list {
		row, ok := item.(map[string]any)
		if !ok {
			continue
		}
		id, _ := row["id"].(string)
		if issue, found := issues[id]; found {
			row["relay_issue"] = map[string]any{"code": issue.Code, "detail": issue.Detail}
		}
		if protocol, found := protocols[id]; found {
			row["protocol"] = protocol
		}
		if iface, found := ifaces[id]; found {
			row["iface"] = iface
		}
	}
	return cloned
}

// GetLatestRouteProbes returns the newest live-probe snapshot per watched relay.
func (s *Service) GetLatestRouteProbes() any {
	coord := s.coord()
	if coord == nil {
		return []any{}
	}
	probes := coord.GetLatestRouteProbes()
	if len(probes) == 0 {
		return []any{}
	}
	cloned := jsonClone(probes)
	if cloned == nil {
		return []any{}
	}
	return cloned
}

// WatchProfileChart streams "profile-chart" snapshots for one profile and
// returns the current one; an empty range stops the stream.
func (s *Service) WatchProfileChart(profileID, rangeKey, iface, connectionID string) *adapter.ProfileChart {
	coord := s.coord()
	if coord == nil {
		return nil
	}
	return coord.WatchProfileChart(profileID, rangeKey, iface, connectionID)
}

// FixProfileLag looks for fresh routes now and moves the profile's live
// sessions onto the best ones.
func (s *Service) FixProfileLag(profileID string) {
	coord := s.coord()
	if coord == nil {
		return
	}
	coord.FixProfileLag(profileID)
}

// ProbeProfileRoutes probes the diagram routes on screen for a profile/NIC now.
func (s *Service) ProbeProfileRoutes(profileID, iface string) {
	coord := s.coord()
	if coord == nil {
		return
	}
	coord.ProbeProfileRoutes(profileID, iface)
}

// SetOverviewRange selects the range streamed on the "overview" event and
// returns the current snapshot; an empty range stops the stream.
func (s *Service) SetOverviewRange(watcher, key string) *adapter.OverviewChart {
	coord := s.coord()
	if coord == nil {
		return nil
	}
	return coord.SetOverviewRange(watcher, key)
}

// SetNetworkMonitorRange selects the range streamed on "network-monitor" for
// the Monitoring page and returns the current snapshot; an empty range
// stops the stream.
func (s *Service) SetNetworkMonitorRange(watcher, key string) *adapter.NetworkMonitor {
	coord := s.coord()
	if coord == nil {
		return nil
	}
	return coord.SetNetworkMonitorRange(watcher, key)
}

// SetInterfaceMonitorRange streams one connection's monitoring page on
// "interface-monitor" and returns the current snapshot; an empty range stops it.
func (s *Service) SetInterfaceMonitorRange(watcher, iface, key, lang string) *adapter.InterfaceMonitorDetail {
	coord := s.coord()
	if coord == nil {
		return nil
	}
	return coord.SetInterfaceMonitorRange(watcher, iface, key, lang)
}

// SetLocationMonitor streams one LagZap location's page on "location-monitor";
// manual starts probing it by hand. An empty range stops the stream.
func (s *Service) SetLocationMonitor(watcher, key, rangeKey, lang string, manual bool) *adapter.LocationMonitor {
	coord := s.coord()
	if coord == nil {
		return nil
	}
	return coord.SetLocationMonitor(watcher, key, rangeKey, lang, manual)
}

// GetServerDirectory lists LagZap regions and cities with the ping from the
// chosen connection ("" = best connection), for the Monitoring page.
func (s *Service) GetServerDirectory(iface, lang string) *adapter.ServerDirectory {
	coord := s.coord()
	if coord == nil {
		return nil
	}
	return coord.GetServerDirectory(iface, lang)
}

// GetServerCityDetails explains one city: ping from each connection, routes
// and servers.
func (s *Service) GetServerCityDetails(key, lang string) *adapter.ServerCityDetails {
	coord := s.coord()
	if coord == nil {
		return nil
	}
	return coord.GetServerCityDetails(key, lang)
}

func jsonClone(v any) any {
	raw, err := json.Marshal(v)
	if err != nil {
		return v
	}
	if len(raw) == 0 || string(raw) == "null" {
		return v
	}
	var out any
	if err := json.Unmarshal(raw, &out); err != nil {
		return v
	}
	return out
}
