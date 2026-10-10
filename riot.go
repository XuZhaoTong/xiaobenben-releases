package main

import (
	"crypto/tls"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"syscall"
	"time"
)

type lockfileInfo struct {
	Path     string
	Port     string
	Password string
	Protocol string
}

type RiotReader struct {
	client          *http.Client
	cachedLockfile  string
	lastProcessScan time.Time
	exeDir          string
}

func newRiotReader() *RiotReader {
	exe, _ := os.Executable()
	return &RiotReader{
		client: &http.Client{
			Timeout: 1200 * time.Millisecond,
			Transport: &http.Transport{
				TLSClientConfig: &tls.Config{InsecureSkipVerify: true},
			},
		},
		exeDir: filepath.Dir(exe),
	}
}

func (r *RiotReader) CurrentSnapshot() Snapshot {
	var players []Player
	var sources []string
	var errs []string
	var self Player
	phase := ""
	gameID := ""

	if lockfile, err := r.readLockfile(); err == nil {
		if data, err := r.lcuGet(lockfile, "/lol-summoner/v1/current-summoner"); err == nil {
			if m, ok := data.(map[string]any); ok {
				if p, ok := playerFromMap(m, "当前账号", "self"); ok {
					self = p
					sources = append(sources, "LCU 当前账号")
				}
			}
		}
		if data, err := r.lcuGet(lockfile, "/lol-gameflow/v1/gameflow-phase"); err == nil {
			if s, ok := data.(string); ok {
				phase = s
			}
		} else {
			errs = append(errs, "LCU phase: "+err.Error())
		}
		if data, err := r.lcuGet(lockfile, "/lol-gameflow/v1/session"); err == nil {
			players = append(players, extractPlayersFromLCUSession(data)...)
			if m, ok := data.(map[string]any); ok {
				if gd, ok := m["gameData"].(map[string]any); ok {
					gameID = cleanText(gd["gameId"])
				}
			}
			sources = append(sources, "LCU")
		} else {
			errs = append(errs, "LCU session: "+err.Error())
		}
		if data, err := r.lcuGet(lockfile, "/lol-champ-select/v1/session"); err == nil {
			players = append(players, extractPlayersFromChampSelect(data)...)
			sources = append(sources, "LCU 选人")
		}
	} else {
		errs = append(errs, err.Error())
	}

	if data, err := r.liveGet("/liveclientdata/playerlist"); err == nil {
		livePlayers := extractPlayersFromLiveClient(data)
		if len(livePlayers) > 0 {
			players = append(players, livePlayers...)
			sources = append(sources, "Live Client")
			if phase == "" {
				phase = "InProgress"
			}
		}
	} else {
		errs = append(errs, "Live Client: "+err.Error())
	}

	return Snapshot{
		Phase:   phase,
		GameID:  gameID,
		Self:    self,
		Players: dedupePlayers(players),
		Source:  strings.Join(uniqueStrings(sources), ", "),
		Error:   strings.Join(errs, "; "),
	}
}

func (r *RiotReader) readLockfile() (lockfileInfo, error) {
	path := r.findLockfile()
	if path == "" {
		return lockfileInfo{}, errors.New("未找到 League lockfile；启动并登录客户端后会自动连接")
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return lockfileInfo{}, err
	}
	parts := strings.Split(strings.TrimSpace(string(data)), ":")
	if len(parts) < 5 {
		return lockfileInfo{}, errors.New("lockfile 格式不完整")
	}
	return lockfileInfo{
		Path:     path,
		Port:     parts[2],
		Password: parts[3],
		Protocol: parts[4],
	}, nil
}

func (r *RiotReader) findLockfile() string {
	candidates := []string{}
	if configured := r.configuredLockfile(); configured != "" {
		candidates = append(candidates, configured)
	}
	if env := os.Getenv("LOL_LOCKFILE"); env != "" {
		candidates = append(candidates, env)
	}
	if r.cachedLockfile != "" {
		candidates = append(candidates, r.cachedLockfile)
	}
	for _, drive := range driveRoots() {
		candidates = append(candidates,
			filepath.Join(drive, "Riot Games", "League of Legends", "lockfile"),
			filepath.Join(drive, "Program Files", "Riot Games", "League of Legends", "lockfile"),
			filepath.Join(drive, "Program Files (x86)", "Riot Games", "League of Legends", "lockfile"),
		)
	}
	for _, candidate := range candidates {
		if fileExists(candidate) {
			r.cachedLockfile = candidate
			return candidate
		}
	}
	if path := r.scanProcessLockfile(); path != "" && fileExists(path) {
		r.cachedLockfile = path
		return path
	}
	return ""
}

func (r *RiotReader) configuredLockfile() string {
	type config struct {
		LockfilePath string `json:"lockfile_path"`
	}
	for _, path := range []string{
		filepath.Join(r.exeDir, "config.json"),
		filepath.Join(filepath.Dir(defaultStorePath()), "config.json"),
	} {
		data, err := os.ReadFile(path)
		if err != nil {
			continue
		}
		var cfg config
		if json.Unmarshal(data, &cfg) == nil && cfg.LockfilePath != "" {
			return cfg.LockfilePath
		}
	}
	return ""
}

func (r *RiotReader) scanProcessLockfile() string {
	if time.Since(r.lastProcessScan) < 20*time.Second {
		return ""
	}
	r.lastProcessScan = time.Now()
	command := "Get-CimInstance Win32_Process | Where-Object { $_.Name -in @('LeagueClientUx.exe','LeagueClient.exe') } | Select-Object -First 1 -ExpandProperty CommandLine"
	cmd := exec.Command("powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", command)
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	out, err := cmd.Output()
	if err != nil {
		return ""
	}
	line := strings.TrimSpace(string(out))
	if line == "" {
		return ""
	}
	re := regexp.MustCompile(`--install-directory=(?:"([^"]+)"|(\S+))`)
	match := re.FindStringSubmatch(line)
	if len(match) == 0 {
		return ""
	}
	dir := match[1]
	if dir == "" {
		dir = match[2]
	}
	return filepath.Join(dir, "lockfile")
}

func (r *RiotReader) lcuGet(lockfile lockfileInfo, path string) (any, error) {
	url := fmt.Sprintf("%s://127.0.0.1:%s%s", lockfile.Protocol, lockfile.Port, path)
	req, err := http.NewRequest(http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	token := base64.StdEncoding.EncodeToString([]byte("riot:" + lockfile.Password))
	req.Header.Set("Authorization", "Basic "+token)
	req.Header.Set("Accept", "application/json")
	return r.jsonRequest(req)
}

func (r *RiotReader) liveGet(path string) (any, error) {
	var last error
	for _, scheme := range []string{"https", "http"} {
		req, _ := http.NewRequest(http.MethodGet, scheme+"://127.0.0.1:2999"+path, nil)
		req.Header.Set("Accept", "application/json")
		data, err := r.jsonRequest(req)
		if err == nil {
			return data, nil
		}
		last = err
	}
	return nil, last
}

func (r *RiotReader) jsonRequest(req *http.Request) (any, error) {
	resp, err := r.client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusNotFound {
		return nil, nil
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, fmt.Errorf("HTTP %d", resp.StatusCode)
	}
	var data any
	if err := json.NewDecoder(resp.Body).Decode(&data); err != nil {
		return nil, err
	}
	return data, nil
}

func driveRoots() []string {
	var roots []string
	for ch := 'C'; ch <= 'Z'; ch++ {
		root := string(ch) + ":\\"
		if fileExists(root) {
			roots = append(roots, root)
		}
	}
	return roots
}

func fileExists(path string) bool {
	_, err := os.Stat(path)
	return err == nil
}

func uniqueStrings(values []string) []string {
	seen := map[string]bool{}
	out := make([]string, 0, len(values))
	for _, value := range values {
		if value == "" || seen[value] {
			continue
		}
		seen[value] = true
		out = append(out, value)
	}
	return out
}
