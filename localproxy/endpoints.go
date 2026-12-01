package localproxy

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"time"

	"github.com/lagzap/lagzap/adapter"
)

// The app starts on the endpoints it already knows (the last list the
// channel's TXT records gave, saved per channel) and does not wait for a
// discovery: that is DNS lookups and a probe of each endpoint, seconds or
// more on a slow or dead connection. Discovery then runs behind it, and
// again whenever every endpoint failed, as the list may have changed. Only
// the very first start, with nothing saved, waits for it.

type Discovery struct {
	Hosts   []string
	Targets []string
}

// Known is what the last discovery found; false (and the channel's own
// domain) when none was saved yet.
func Known(version string) (Discovery, bool) {
	listed := savedEndpoints(version)
	saved := len(listed) > 0
	if !saved {
		listed = []string{normalizeAPIBase(ChannelHost(version))}
	}
	all := append(buildEndpoints(), listed...)
	return Discovery{Hosts: endpointHostnames(all), Targets: upstreamCandidates(nil, all)}, saved
}

// Discover reads the channel's TXT records once, for the coordinator (Hosts)
// and the proxy (Targets, the first to answer first). A list found is saved
// for the next start.
func Discover(ctx context.Context, dns adapter.DNSRouter, version string, coordinatorHosts []string) (Discovery, error) {
	started := time.Now()
	listed, err := channelEndpoints(ctx, channelTXTLookup(dns), version)
	fmt.Printf("discovery: TXT %dms\n", time.Since(started).Milliseconds())
	if err == nil {
		saveEndpoints(version, listed)
	}
	all := append(buildEndpoints(), listed...)
	return Discovery{
		Hosts:   endpointHostnames(all),
		Targets: probeOrder(ctx, upstreamCandidates(coordinatorHosts, all)),
	}, err
}

// probeOrder puts the first candidate that answers first, the others after
// it in order.
func probeOrder(ctx context.Context, candidates []string) []string {
	for i, ep := range candidates {
		if probeURL(ctx, ep) {
			rest := append(append([]string(nil), candidates[:i]...), candidates[i+1:]...)
			return append([]string{ep}, rest...)
		}
	}
	return candidates
}

type savedList struct {
	Channel   string   `json:"channel"`
	Endpoints []string `json:"endpoints"`
}

func savedEndpointsPath() (string, error) {
	dir, err := os.UserConfigDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(dir, "lagzap", "endpoints.json"), nil
}

func savedEndpoints(version string) []string {
	path, err := savedEndpointsPath()
	if err != nil {
		return nil
	}
	raw, err := os.ReadFile(path)
	if err != nil {
		return nil
	}
	var saved savedList
	if json.Unmarshal(raw, &saved) != nil || saved.Channel != ChannelHost(version) {
		return nil
	}
	return parseTXTEndpoints(saved.Endpoints)
}

func saveEndpoints(version string, endpoints []string) {
	if len(endpoints) == 0 {
		return
	}
	path, err := savedEndpointsPath()
	if err != nil {
		return
	}
	raw, err := json.Marshal(savedList{Channel: ChannelHost(version), Endpoints: endpoints})
	if err != nil {
		return
	}
	_ = os.MkdirAll(filepath.Dir(path), 0o755)
	tmp := path + ".tmp"
	if os.WriteFile(tmp, raw, 0o644) == nil {
		_ = os.Rename(tmp, path)
	}
}
