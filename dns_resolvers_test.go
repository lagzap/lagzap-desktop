package main

import (
	"slices"
	"testing"
)

func TestEffectiveDNSResolver(t *testing.T) {
	cases := []struct {
		name, chosen, country string
		admin                 bool
		want                  string
	}{
		{"unset outside the restricted country", "", "DE", false, "cloudflare-malware"},
		{"unset in the restricted country", "", "IR", false, "cloudflare-family"},
		{"country is case blind", "", "ir", false, "cloudflare-family"},
		{"unknown country is unrestricted", "quad9", "", false, "quad9"},
		{"any open choice outside", "quad9", "DE", false, "quad9"},
		{"google is admin only", "google", "DE", false, "cloudflare-malware"},
		{"admin may use google", "google", "DE", true, "google"},
		{"family choice inside", "adguard-family", "IR", false, "adguard-family"},
		{"other choice inside falls to default", "google", "IR", false, "cloudflare-family"},
		{"admin keeps any choice inside", "google", "IR", true, "google"},
		{"unknown id", "nope", "DE", false, "cloudflare-malware"},
	}
	for _, c := range cases {
		if got := effectiveDNSResolver(c.chosen, c.country, c.admin); got != c.want {
			t.Errorf("%s: got %q, want %q", c.name, got, c.want)
		}
	}
}

func TestAllowedDNSResolvers(t *testing.T) {
	if got := allowedDNSResolvers("IR", false); !slices.Equal(got, []string{"cloudflare-family", "adguard-family"}) {
		t.Fatalf("restricted list = %v", got)
	}
	if got := allowedDNSResolvers("IR", true); len(got) != len(dnsResolverOrder) {
		t.Fatalf("admin list = %v", got)
	}
	if got := allowedDNSResolvers("DE", false); got[0] != "cloudflare-family" || slices.Contains(got, "google") || len(got) != len(dnsResolverOrder)-1 {
		t.Fatalf("open list = %v", got)
	}
	for _, id := range dnsResolverOrder {
		if dnsResolverAddr(id) == "" {
			t.Fatalf("%s has no address", id)
		}
	}
}
