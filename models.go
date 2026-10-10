package main

import (
	"fmt"
	"sort"
	"strings"
	"unicode"
)

type Player struct {
	DisplayName string `json:"displayName"`
	GameName    string `json:"gameName"`
	TagLine     string `json:"tagLine"`
	PUUID       string `json:"puuid"`
	SummonerID  string `json:"summonerId"`
	Team        string `json:"team"`
	Champion    string `json:"champion"`
	Source      string `json:"source"`
}

type Note struct {
	ID         string        `json:"id"`
	GameName   string        `json:"gameName"`
	TagLine    string        `json:"tagLine"`
	PUUID      string        `json:"puuid,omitempty"`
	SummonerID string        `json:"summonerId,omitempty"`
	Rating     int           `json:"rating"`
	Label      string        `json:"label"`
	Text       string        `json:"text"`
	History    []RatingEvent `json:"history,omitempty"`
	CreatedAt  string        `json:"createdAt"`
	UpdatedAt  string        `json:"updatedAt"`
}

type RatingEvent struct {
	Time       string `json:"time"`
	GameID     string `json:"gameId,omitempty"`
	Player     string `json:"player"`
	AuthorID   string `json:"authorId,omitempty"`
	AuthorName string `json:"authorName,omitempty"`
	Rating     int    `json:"rating"`
	Label      string `json:"label"`
	Text       string `json:"text"`
	Source     string `json:"source,omitempty"`
}

type Match struct {
	Note       Note
	Player     Player
	Confidence string
	Reason     string
}

type Snapshot struct {
	Phase   string
	GameID  string
	Self    Player
	Players []Player
	Source  string
	Error   string
}

func cleanText(v any) string {
	if v == nil {
		return ""
	}
	s := strings.TrimSpace(fmt.Sprint(v))
	fields := strings.FieldsFunc(s, unicode.IsSpace)
	return strings.Join(fields, " ")
}

func normalizeName(v any) string {
	return strings.ToLower(cleanText(v))
}

func normalizeTag(v any) string {
	return strings.ToUpper(strings.TrimPrefix(cleanText(v), "#"))
}

func splitRiotID(v any) (string, string) {
	s := cleanText(v)
	if s == "" {
		return "", ""
	}
	i := strings.LastIndex(s, "#")
	if i < 0 {
		return cleanText(s), ""
	}
	return cleanText(s[:i]), normalizeTag(s[i+1:])
}

func displayName(name, tag string) string {
	name = cleanText(name)
	tag = normalizeTag(tag)
	if name != "" && tag != "" {
		return name + "#" + tag
	}
	return name
}

func noteRiotID(n Note) string {
	return displayName(n.GameName, n.TagLine)
}

func playerRiotID(p Player) string {
	if p.DisplayName != "" {
		return p.DisplayName
	}
	return displayName(p.GameName, p.TagLine)
}

func ratingText(r int) string {
	if r > 0 {
		return fmt.Sprintf("+%d", r)
	}
	return fmt.Sprintf("%d", r)
}

func ratingCount(n Note) int {
	if len(n.History) > 0 {
		return len(n.History)
	}
	if n.Rating != 0 || n.Label != "" || n.Text != "" {
		return 1
	}
	return 0
}

func firstText(m map[string]any, keys ...string) string {
	for _, key := range keys {
		if s := cleanText(m[key]); s != "" {
			return s
		}
	}
	return ""
}

func playerFromMap(m map[string]any, source, teamHint string) (Player, bool) {
	name := firstText(
		m,
		"riotIdGameName",
		"gameName",
		"summonerName",
		"summonerDisplayName",
		"displayName",
		"name",
		"summonerInternalName",
	)
	tag := firstText(
		m,
		"riotIdTagLine",
		"riotIdTagline",
		"riotIdTag",
		"tagLine",
		"tagline",
		"gameTag",
		"tag",
	)
	for _, key := range []string{"riotId", "riotID", "riotIdFull", "gameNameAndTagLine", "nameWithTag"} {
		riotName, riotTag := splitRiotID(m[key])
		if riotName != "" {
			name = riotName
		}
		if riotTag != "" && tag == "" {
			tag = riotTag
		}
	}
	if strings.Contains(name, "#") {
		riotName, riotTag := splitRiotID(name)
		name = riotName
		if tag == "" {
			tag = riotTag
		}
	}

	puuid := firstText(m, "puuid", "obfuscatedPuuid")
	summonerID := firstText(m, "summonerId", "obfuscatedSummonerId", "summonerID")
	champion := firstText(m, "championName", "champion", "championId", "championID", "selectedSkinId")
	team := firstText(m, "team", "teamId", "teamID", "teamParticipantId")
	if team == "" {
		team = teamHint
	}

	name = cleanText(name)
	tag = normalizeTag(tag)
	if name == "" && puuid == "" && summonerID == "" {
		return Player{}, false
	}
	return Player{
		DisplayName: firstNonEmpty(displayName(name, tag), puuid, summonerID),
		GameName:    name,
		TagLine:     tag,
		PUUID:       puuid,
		SummonerID:  summonerID,
		Team:        team,
		Champion:    champion,
		Source:      source,
	}, true
}

func firstNonEmpty(values ...string) string {
	for _, v := range values {
		if v != "" {
			return v
		}
	}
	return ""
}

func extractPlayersFromLCUSession(data any) []Player {
	root, ok := data.(map[string]any)
	if !ok {
		return nil
	}
	var players []Player
	if gd, ok := root["gameData"].(map[string]any); ok {
		players = append(players, extractFromContainer(gd, "LCU", map[string]string{
			"teamOne":                  "blue",
			"teamTwo":                  "red",
			"playerChampionSelections": "",
			"players":                  "",
			"participants":             "",
		})...)
	}
	players = append(players, extractFromContainer(root, "LCU", map[string]string{
		"teamOne":                  "blue",
		"teamTwo":                  "red",
		"playerChampionSelections": "",
		"players":                  "",
		"participants":             "",
	})...)
	return dedupePlayers(players)
}

func extractPlayersFromChampSelect(data any) []Player {
	root, ok := data.(map[string]any)
	if !ok {
		return nil
	}
	return dedupePlayers(extractFromContainer(root, "LCU 选人", map[string]string{
		"myTeam":         "ally",
		"theirTeam":      "enemy",
		"benchChampions": "bench",
	}))
}

func extractPlayersFromLiveClient(data any) []Player {
	if data == nil {
		return nil
	}
	root, ok := data.(map[string]any)
	if !ok {
		if list, ok := data.([]any); ok {
			root = map[string]any{"players": list}
		} else {
			return nil
		}
	}
	return dedupePlayers(extractFromContainer(root, "Live Client", map[string]string{
		"allPlayers": "",
		"players":    "",
		"playerList": "",
	}))
}

func extractFromContainer(root map[string]any, source string, keys map[string]string) []Player {
	var players []Player
	for key, team := range keys {
		switch value := root[key].(type) {
		case []any:
			for _, item := range value {
				if m, ok := item.(map[string]any); ok {
					if p, ok := playerFromMap(m, source, team); ok {
						players = append(players, p)
					}
				}
			}
		case map[string]any:
			if p, ok := playerFromMap(value, source, team); ok {
				players = append(players, p)
			}
		}
	}
	return players
}

func dedupePlayers(players []Player) []Player {
	out := make([]Player, 0, len(players))
	for _, p := range players {
		merged := false
		for i, existing := range out {
			if playersSame(existing, p) {
				out[i] = mergePlayer(existing, p)
				merged = true
				break
			}
		}
		if !merged {
			out = append(out, p)
		}
	}
	return out
}

func playersSame(a, b Player) bool {
	if a.PUUID != "" && b.PUUID != "" && a.PUUID == b.PUUID {
		return true
	}
	if a.SummonerID != "" && b.SummonerID != "" && a.SummonerID == b.SummonerID {
		return true
	}
	an, bn := normalizeName(a.GameName), normalizeName(b.GameName)
	if an == "" || an != bn {
		return false
	}
	at, bt := normalizeTag(a.TagLine), normalizeTag(b.TagLine)
	if at != "" && bt != "" {
		return at == bt
	}
	return true
}

func mergePlayer(a, b Player) Player {
	name := firstNonEmpty(a.GameName, b.GameName)
	tag := firstNonEmpty(a.TagLine, b.TagLine)
	source := a.Source
	if b.Source != "" && !strings.Contains(source, b.Source) {
		if source != "" {
			source += ", "
		}
		source += b.Source
	}
	return Player{
		DisplayName: firstNonEmpty(displayName(name, tag), a.DisplayName, b.DisplayName),
		GameName:    name,
		TagLine:     tag,
		PUUID:       firstNonEmpty(a.PUUID, b.PUUID),
		SummonerID:  firstNonEmpty(a.SummonerID, b.SummonerID),
		Team:        firstNonEmpty(a.Team, b.Team),
		Champion:    firstNonEmpty(a.Champion, b.Champion),
		Source:      source,
	}
}

func matchNotes(notes []Note, players []Player) []Match {
	var matches []Match
	seen := map[string]bool{}
	for _, note := range notes {
		nn := normalizeName(note.GameName)
		nt := normalizeTag(note.TagLine)
		for _, player := range players {
			pn := normalizeName(player.GameName)
			pt := normalizeTag(player.TagLine)

			confidence, reason := "", ""
			switch {
			case note.PUUID != "" && player.PUUID != "" && note.PUUID == player.PUUID:
				confidence, reason = "puuid", "PUUID 精确命中"
			case note.SummonerID != "" && player.SummonerID != "" && note.SummonerID == player.SummonerID:
				confidence, reason = "summoner_id", "召唤师 ID 精确命中"
			case nn != "" && pn != "" && nn == pn:
				if nt != "" && pt != "" {
					if nt != pt {
						continue
					}
					confidence, reason = "riot_id", "Riot ID 精确命中"
				} else if nt != "" && pt == "" {
					confidence, reason = "name_only", "当前 API 未返回 tag，按名字命中"
				} else if nt == "" {
					confidence, reason = "name_only", "记录未写 tag，按名字命中"
				}
			}
			if confidence == "" {
				continue
			}
			key := note.ID + "|" + playerRiotID(player)
			if seen[key] {
				continue
			}
			seen[key] = true
			matches = append(matches, Match{Note: note, Player: player, Confidence: confidence, Reason: reason})
		}
	}
	sort.SliceStable(matches, func(i, j int) bool {
		rank := map[string]int{"puuid": 0, "summoner_id": 1, "riot_id": 2, "name_only": 3}
		ri, rj := rank[matches[i].Confidence], rank[matches[j].Confidence]
		if ri != rj {
			return ri < rj
		}
		return playerRiotID(matches[i].Player) < playerRiotID(matches[j].Player)
	})
	return matches
}

func matchesSignature(matches []Match) string {
	parts := make([]string, 0, len(matches))
	for _, m := range matches {
		parts = append(parts, strings.Join([]string{
			m.Note.ID,
			normalizeName(m.Player.GameName),
			normalizeTag(m.Player.TagLine),
			m.Player.PUUID,
			m.Confidence,
		}, "|"))
	}
	sort.Strings(parts)
	return strings.Join(parts, "\n")
}

func rosterSignature(players []Player) string {
	parts := make([]string, 0, len(players))
	for _, p := range players {
		parts = append(parts, strings.Join([]string{
			normalizeName(p.GameName),
			normalizeTag(p.TagLine),
			p.PUUID,
		}, "|"))
	}
	sort.Strings(parts)
	return strings.Join(parts, "\n")
}
