package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"sort"
	"sync"
	"time"

	"github.com/lagzap/lagzap/adapter"
)

// ProfileDraft is one Profile Drafter draft, kept on this PC only.
type ProfileDraft struct {
	ID           string            `json:"id"`
	Label        string            `json:"label"` // the draft's name in the list
	Paths        []string          `json:"paths"`
	Carry        string            `json:"carry"` // "direct", "group" or "relay"
	NodeGroupID  string            `json:"node_group_id"`
	NodeID       string            `json:"node_id"`
	TitleID      string            `json:"title_id"`
	RouteAction  string            `json:"route_action"`
	NodeGroupIDs []string          `json:"node_group_ids"`
	Name         map[string]string `json:"name"`
	Description  map[string]string `json:"description"`
	Flags        uint32            `json:"flags"`
	Order        uint32            `json:"order"`
	Rule         string            `json:"rule"`    // rule-set JSON
	Builder      string            `json:"builder"` // the rule builder's state (JSON); "" when written by hand
	// SourceProfileID: the published profile this draft edits live ("" for a
	// new profile).
	SourceProfileID string `json:"source_profile_id"`
	UpdatedAt       int64  `json:"updated_at"`
}

// NodeGroupInfo is a relay group as the drafter lists it.
type NodeGroupInfo struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Nodes int    `json:"nodes"`
}

var profileDraftsMu sync.Mutex

func profileDraftsPath() string {
	dir, err := os.UserConfigDir()
	if err != nil {
		return ""
	}
	return filepath.Join(dir, "lagzap", "profile-drafts.json")
}

func loadProfileDrafts(path string) []ProfileDraft {
	drafts := []ProfileDraft{}
	if raw, err := os.ReadFile(path); err == nil {
		_ = json.Unmarshal(raw, &drafts)
	}
	return drafts
}

func saveProfileDrafts(path string, drafts []ProfileDraft) error {
	raw, err := json.MarshalIndent(drafts, "", "  ")
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, raw, 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}

func upsertProfileDraft(drafts []ProfileDraft, draft ProfileDraft) []ProfileDraft {
	for i := range drafts {
		if drafts[i].ID == draft.ID {
			drafts[i] = draft
			return drafts
		}
	}
	return append(drafts, draft)
}

func removeProfileDraft(drafts []ProfileDraft, id string) []ProfileDraft {
	kept := drafts[:0]
	for _, draft := range drafts {
		if draft.ID != id {
			kept = append(kept, draft)
		}
	}
	return kept
}

// GetProfileDrafts lists the drafts on this PC.
func (s *Service) GetProfileDrafts() []ProfileDraft {
	if !s.AdminToolsEnabled() {
		return []ProfileDraft{}
	}
	profileDraftsMu.Lock()
	defer profileDraftsMu.Unlock()
	return loadProfileDrafts(profileDraftsPath())
}

// SaveProfileDraft adds or replaces a draft and returns them all.
func (s *Service) SaveProfileDraft(draft ProfileDraft) []ProfileDraft {
	if !s.AdminToolsEnabled() || draft.ID == "" {
		return []ProfileDraft{}
	}
	profileDraftsMu.Lock()
	defer profileDraftsMu.Unlock()
	path := profileDraftsPath()
	draft.UpdatedAt = time.Now().UnixMilli()
	drafts := upsertProfileDraft(loadProfileDrafts(path), draft)
	_ = saveProfileDrafts(path, drafts)
	return drafts
}

// DeleteProfileDraft removes a draft and returns the rest.
func (s *Service) DeleteProfileDraft(id string) []ProfileDraft {
	if !s.AdminToolsEnabled() {
		return []ProfileDraft{}
	}
	profileDraftsMu.Lock()
	defer profileDraftsMu.Unlock()
	path := profileDraftsPath()
	drafts := removeProfileDraft(loadProfileDrafts(path), id)
	_ = saveProfileDrafts(path, drafts)
	return drafts
}

// StartDraftCapture sends what a draft's rule names through LagZap (sniffed).
func (s *Service) StartDraftCapture(c adapter.DraftCapture) error {
	coord := s.coord()
	if coord == nil || !s.AdminToolsEnabled() {
		return os.ErrPermission
	}
	return coord.StartDraftCapture(c)
}

// StopDraftCapture ends the drafter's capture.
func (s *Service) StopDraftCapture() {
	coord := s.coord()
	if coord != nil {
		coord.StopDraftCapture()
	}
}

// PreviewDraftRule dry-runs a draft's rule on all traffic of this PC.
func (s *Service) PreviewDraftRule(rule string) adapter.DraftPreview {
	coord := s.coord()
	if coord == nil || !s.AdminToolsEnabled() {
		return adapter.DraftPreview{Rows: []adapter.DraftPreviewRow{}}
	}
	return coord.PreviewDraftRule(rule)
}

// GetNodeGroups lists the relay groups, by name.
func (s *Service) GetNodeGroups() []NodeGroupInfo {
	coord := s.coord()
	out := []NodeGroupInfo{}
	if coord == nil || !s.AdminToolsEnabled() {
		return out
	}
	for id, group := range coord.GetNodeGroups() {
		coord := s.coord()
		if group == nil {
			continue
		}
		out = append(out, NodeGroupInfo{ID: id, Name: group.Name, Nodes: coord.NodeGroupNodeCount(id)})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Name < out[j].Name })
	return out
}

// SetProfileOverride tries a live edit of a published profile on this PC.
func (s *Service) SetProfileOverride(o adapter.ProfileOverride) error {
	coord := s.coord()
	if coord == nil || !s.AdminToolsEnabled() {
		return os.ErrPermission
	}
	return coord.SetProfileOverride(o)
}

// ClearProfileOverride puts the published profile back.
func (s *Service) ClearProfileOverride(profileID string) {
	coord := s.coord()
	if coord != nil {
		coord.ClearProfileOverride(profileID)
	}
}

// endDrafting ends what the drafter applied: the capture and every live
// edit. Admin Tools closed.
func (s *Service) endDrafting() {
	coord := s.coord()
	s.StopDraftCapture()
	if coord != nil {
		coord.ClearProfileOverrides()
	}
}

// GetRouterRules lists the router's rules ("order tag"), in order.
func (s *Service) GetRouterRules() []string {
	coord := s.coord()
	if coord == nil || !s.AdminToolsEnabled() {
		return []string{}
	}
	return coord.RouterRules()
}
