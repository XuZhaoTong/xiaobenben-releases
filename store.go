package main

import (
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"sync"
	"time"
)

type Store struct {
	Path      string `json:"-"`
	OwnerID   string `json:"ownerId,omitempty"`
	OwnerName string `json:"ownerName,omitempty"`
	Notes     []Note `json:"notes"`

	mu sync.Mutex
}

func defaultStorePath() string {
	base, err := os.UserConfigDir()
	if err != nil || base == "" {
		base = "."
	}
	return filepath.Join(base, "小本本", "notes.json")
}

func loadStore(path string) (*Store, error) {
	store := &Store{Path: path}
	data, err := os.ReadFile(path)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
				return nil, err
			}
			store.ensureOwner()
			return store, nil
		}
		return nil, err
	}
	if len(data) == 0 {
		return store, nil
	}
	if err := json.Unmarshal(data, store); err != nil {
		return nil, err
	}
	store.Path = path
	store.ensureOwner()
	return store, nil
}

func (s *Store) ensureOwner() {
	if s.OwnerID == "" {
		s.OwnerID = newOwnerID()
	}
	if s.OwnerName == "" {
		s.OwnerName = defaultOwnerName()
	}
}

func defaultOwnerName() string {
	if name := cleanText(os.Getenv("USERNAME")); name != "" {
		return name
	}
	if name := cleanText(os.Getenv("USER")); name != "" {
		return name
	}
	return "我"
}

func newOwnerID() string {
	var b [12]byte
	if _, err := rand.Read(b[:]); err == nil {
		return fmt.Sprintf("local-%x", b[:])
	}
	return "local-" + strconv.FormatInt(time.Now().UnixNano(), 36)
}

func (s *Store) All() []Note {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := append([]Note(nil), s.Notes...)
	sort.SliceStable(out, func(i, j int) bool {
		if out[i].UpdatedAt != out[j].UpdatedAt {
			return out[i].UpdatedAt > out[j].UpdatedAt
		}
		return normalizeName(out[i].GameName) < normalizeName(out[j].GameName)
	})
	return out
}

func (s *Store) Save() error {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.saveLocked()
}

func (s *Store) saveLocked() error {
	if err := os.MkdirAll(filepath.Dir(s.Path), 0o755); err != nil {
		return err
	}
	data, err := json.MarshalIndent(s, "", "  ")
	if err != nil {
		return err
	}
	tmp := s.Path + ".tmp"
	if err := os.WriteFile(tmp, data, 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, s.Path)
}

func (s *Store) Upsert(note Note, event *RatingEvent) (Note, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	note.GameName = cleanText(note.GameName)
	note.TagLine = normalizeTag(note.TagLine)
	note.Label = cleanText(note.Label)
	note.Rating = clamp(note.Rating, -5, 5)
	if note.GameName == "" {
		return Note{}, errors.New("游戏名不能为空")
	}

	now := time.Now().Format("2006-01-02 15:04:05")
	if event != nil {
		event.Time = now
		if event.AuthorID == "" {
			event.AuthorID = s.OwnerID
		}
		if event.AuthorName == "" {
			event.AuthorName = s.OwnerName
		}
		event.Rating = clamp(event.Rating, -5, 5)
		event.Label = cleanText(event.Label)
	}
	index := -1
	if note.ID != "" {
		for i := range s.Notes {
			if s.Notes[i].ID == note.ID {
				index = i
				break
			}
		}
	}
	if index < 0 {
		for i := range s.Notes {
			if normalizeName(s.Notes[i].GameName) == normalizeName(note.GameName) &&
				normalizeTag(s.Notes[i].TagLine) == normalizeTag(note.TagLine) {
				index = i
				break
			}
		}
	}
	if index >= 0 {
		old := s.Notes[index]
		if note.ID == "" {
			note.ID = old.ID
		}
		if note.CreatedAt == "" {
			note.CreatedAt = old.CreatedAt
		}
		if note.PUUID == "" {
			note.PUUID = old.PUUID
		}
		if note.SummonerID == "" {
			note.SummonerID = old.SummonerID
		}
		note.History = append([]RatingEvent(nil), old.History...)
		if event != nil {
			note.History = append(note.History, *event)
		}
		note.UpdatedAt = now
		s.Notes[index] = note
		return note, s.saveLocked()
	}

	if note.ID == "" {
		note.ID = strconv.FormatInt(time.Now().UnixNano(), 36)
	}
	note.CreatedAt = now
	note.UpdatedAt = now
	if event != nil {
		note.History = append(note.History, *event)
	}
	s.Notes = append(s.Notes, note)
	return note, s.saveLocked()
}

func (s *Store) Delete(id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.Notes {
		if s.Notes[i].ID == id {
			s.Notes = append(s.Notes[:i], s.Notes[i+1:]...)
			return s.saveLocked()
		}
	}
	return nil
}

func (s *Store) FindByID(id string) (Note, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, note := range s.Notes {
		if note.ID == id {
			return note, true
		}
	}
	return Note{}, false
}

func (s *Store) FindForPlayer(player Player) (Note, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return findForPlayerInNotes(s.Notes, player)
}

func findForPlayerInNotes(notes []Note, player Player) (Note, bool) {
	matches := matchNotes(notes, []Player{player})
	if len(matches) == 0 {
		return Note{}, false
	}
	return matches[0].Note, true
}

func (s *Store) AttachIdentity(noteID string, player Player) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.Notes {
		if s.Notes[i].ID != noteID {
			continue
		}
		changed := false
		if s.Notes[i].PUUID == "" && player.PUUID != "" {
			s.Notes[i].PUUID = player.PUUID
			changed = true
		}
		if s.Notes[i].SummonerID == "" && player.SummonerID != "" {
			s.Notes[i].SummonerID = player.SummonerID
			changed = true
		}
		if s.Notes[i].TagLine == "" && player.TagLine != "" {
			s.Notes[i].TagLine = player.TagLine
			changed = true
		}
		if changed {
			s.Notes[i].UpdatedAt = time.Now().Format("2006-01-02 15:04:05")
			return s.saveLocked()
		}
		return nil
	}
	return nil
}

func clamp(v, min, max int) int {
	if v < min {
		return min
	}
	if v > max {
		return max
	}
	return v
}
