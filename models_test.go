package main

import "testing"

func TestSplitRiotID(t *testing.T) {
	name, tag := splitRiotID("Hide on bush#KR1")
	if name != "Hide on bush" || tag != "KR1" {
		t.Fatalf("unexpected split: %q %q", name, tag)
	}
}

func TestExtractLiveClientPlayers(t *testing.T) {
	players := extractPlayersFromLiveClient([]any{
		map[string]any{"riotId": "Known#12345", "team": "ORDER", "championName": "Ahri"},
		map[string]any{"summonerName": "No Tag", "team": "CHAOS"},
	})
	if len(players) != 2 {
		t.Fatalf("expected 2 players, got %d", len(players))
	}
	if players[0].GameName != "Known" || players[0].TagLine != "12345" {
		t.Fatalf("bad riot id: %#v", players[0])
	}
}

func TestMatchNotes(t *testing.T) {
	notes := []Note{
		{ID: "1", GameName: "Known", TagLine: "12345"},
		{ID: "2", GameName: "Needs Check", TagLine: "99999"},
	}
	players := []Player{
		{GameName: "Known", TagLine: "12345"},
		{GameName: "Needs Check"},
	}
	matches := matchNotes(notes, players)
	if len(matches) != 2 {
		t.Fatalf("expected 2 matches, got %d", len(matches))
	}
	if matches[0].Confidence != "riot_id" || matches[1].Confidence != "name_only" {
		t.Fatalf("unexpected confidences: %#v", matches)
	}
}
