package main

import (
	"path/filepath"
	"testing"
)

func TestProfileDraftsFile(t *testing.T) {
	path := filepath.Join(t.TempDir(), "profile-drafts.json")
	if drafts := loadProfileDrafts(path); len(drafts) != 0 {
		t.Fatalf("missing file: %+v", drafts)
	}
	drafts := upsertProfileDraft(nil, ProfileDraft{ID: "a", Label: "EA", Paths: []string{`C:\EA\`}, Carry: "direct"})
	drafts = upsertProfileDraft(drafts, ProfileDraft{ID: "b", Label: "Riot"})
	drafts = upsertProfileDraft(drafts, ProfileDraft{ID: "a", Label: "EA app"})
	if err := saveProfileDrafts(path, drafts); err != nil {
		t.Fatal(err)
	}
	got := loadProfileDrafts(path)
	if len(got) != 2 || got[0].ID != "a" || got[0].Label != "EA app" || got[1].ID != "b" {
		t.Fatalf("round trip: %+v", got)
	}
	got = removeProfileDraft(got, "a")
	if len(got) != 1 || got[0].ID != "b" {
		t.Fatalf("remove: %+v", got)
	}
}
