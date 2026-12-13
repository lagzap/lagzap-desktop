package main

import "strings"

const (
	dnsResolverFamilyDefault = "cloudflare-family"
	dnsResolverDefault       = "cloudflare-malware"
	restrictedDNSCountry     = "IR"
)

var dnsResolverOrder = []string{
	"cloudflare-family",
	"adguard-family",
	"cloudflare-malware",
	"adguard",
	"quad9",
	"google",
}

var dnsResolverAddrs = map[string]string{
	"cloudflare-family":  "1.1.1.3",
	"adguard-family":     "94.140.14.15",
	"cloudflare-malware": "1.1.1.2",
	"adguard":            "94.140.14.14",
	"quad9":              "9.9.9.9",
	"google":             "8.8.8.8",
}

var familyDNSResolvers = map[string]bool{
	"cloudflare-family": true,
	"adguard-family":    true,
}

var adminOnlyDNSResolvers = map[string]bool{
	"google": true,
}

type DNSResolverOptions struct {
	Allowed    []string `json:"allowed"`
	Default    string   `json:"default"`
	Current    string   `json:"current"`
	Restricted bool     `json:"restricted"`
}

func restrictedDNS(country string, admin bool) bool {
	return !admin && strings.EqualFold(strings.TrimSpace(country), restrictedDNSCountry)
}

func defaultDNSResolverFor(country string) string {
	if strings.EqualFold(strings.TrimSpace(country), restrictedDNSCountry) {
		return dnsResolverFamilyDefault
	}
	return dnsResolverDefault
}

func dnsResolverAllowed(id, country string, admin bool) bool {
	if _, known := dnsResolverAddrs[id]; !known {
		return false
	}
	if admin {
		return true
	}
	if restrictedDNS(country, admin) {
		return familyDNSResolvers[id]
	}
	return !adminOnlyDNSResolvers[id]
}

func allowedDNSResolvers(country string, admin bool) []string {
	out := make([]string, 0, len(dnsResolverOrder))
	for _, id := range dnsResolverOrder {
		if dnsResolverAllowed(id, country, admin) {
			out = append(out, id)
		}
	}
	return out
}

func effectiveDNSResolver(chosen, country string, admin bool) string {
	if dnsResolverAllowed(chosen, country, admin) {
		return chosen
	}
	return defaultDNSResolverFor(country)
}

func dnsResolverAddr(id string) string {
	if addr, ok := dnsResolverAddrs[id]; ok {
		return addr
	}
	return dnsResolverAddrs[dnsResolverDefault]
}
