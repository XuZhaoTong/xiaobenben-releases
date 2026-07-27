const tauriCore = window.__TAURI__?.core;
const tauriEvent = window.__TAURI__?.event;
const invoke = tauriCore?.invoke ?? mockInvoke;
const root = document.getElementById("overlay-root");
const i18n = window.XBB_I18N;
const t = (key, values) => i18n?.t(key, values) ?? key;

let overlayState = {
  mode: new URLSearchParams(location.search).get("mode") || "postgame",
  players: [],
  matches: [],
  notes: [],
  gameId: "",
  hotkey: "F7"
};
let selectedPlayerKey = "";
let selectedVote = 0;
let overlayStatusTimer = 0;
let overlayAutoSaveTimer = 0;
let overlaySaveSerial = 0;
let championLookup = {};

document.addEventListener("contextmenu", (event) => {
  event.preventDefault();
});

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;"
  })[char]);
}

function cleanText(value) {
  return String(value ?? "").trim();
}

function portraitStyle(index, team = "ally") {
  const col = index % 5;
  const row = team === "enemy" ? 1 : 0;
  return `--portrait-image:url(./assets/portraits-sheet.png);--portrait-size:500% 200%;--portrait-position:${col * 25}% ${row * 100}%`;
}

function playerId(player) {
  return player?.displayName || (player?.tagLine ? `${player.gameName}#${player.tagLine}` : player?.gameName || "");
}

function tagLabel(value) {
  const tag = cleanText(value);
  return tag ? `#${tag}` : t("noRiotId");
}

function playerKey(player) {
  if (!player) return "";
  if (player.puuid) return `puuid:${player.puuid}`;
  if (player.summonerId) return `summoner:${player.summonerId}`;
  return `riot:${cleanText(player.gameName).toLowerCase()}#${cleanText(player.tagLine).toUpperCase()}`;
}

function noteMatchesPlayer(note, player, peers = overlayState.players) {
  if (!note || !player) return false;
  if (note.puuid && player.puuid && note.puuid === player.puuid) return true;
  if (note.summonerId && player.summonerId && note.summonerId === player.summonerId) return true;
  if (!playerHasIdentity(player)) return false;
  const noteTag = cleanText(note.tagLine).toUpperCase();
  const playerTag = cleanText(player.tagLine).toUpperCase();
  const sameName = cleanText(note.gameName).toLowerCase() === cleanText(player.gameName).toLowerCase();
  if (sameName && noteTag && playerTag) return noteTag === playerTag;
  if (!sameName || noteTag || playerTag) return false;
  const key = cleanText(player.gameName).toLowerCase();
  const sameNameCount = (peers || []).filter((item) => cleanText(item.gameName).toLowerCase() === key).length;
  return sameNameCount <= 1;
}

function playerHasIdentity(player) {
  const tag = cleanText(player?.tagLine).toLowerCase();
  const hiddenTagLabels = new Set(["无 riot id", "no riot id", "riot id 暂未公开", "riot id is not available yet"]);
  return Boolean(cleanText(player?.puuid) || cleanText(player?.summonerId) || (tag && !hiddenTagLabels.has(tag)));
}

function noteFor(player) {
  return overlayState.notes.find((note) => noteMatchesPlayer(note, player))
    || overlayState.matches.find((match) => noteMatchesPlayer(match.note, player))?.note;
}

function latestEvent(note) {
  return sortedHistory(note)[0] || null;
}

function eventForGame(note, gameId) {
  return (note?.history || []).find((event) => event.gameId === gameId) || null;
}

function formatTime(value) {
  if (!value) return t("unknownTime");
  const numeric = Number(value);
  const date = Number.isFinite(numeric) && numeric > 1000000000 ? new Date(numeric) : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat(i18n?.getLocale?.() || navigator.language, {
    month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false
  }).format(date);
}

function voteText(value) {
  if (value > 0) return t("voteUp");
  if (value < 0) return t("voteDown");
  return t("unrated");
}

function voteIcon(label) {
  return `<span class="vote-icon" aria-hidden="true"></span><span class="sr-only">${escapeHtml(label)}</span>`;
}

function voteClass(value) {
  if (value > 0) return "vote up";
  if (value < 0) return "vote down";
  return "vote";
}

function voteBadge(value) {
  if (!value) return `<span class="vote is-empty" aria-hidden="true"></span>`;
  const label = voteText(value);
  return `<span class="${voteClass(value)}" title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}">${voteIcon(label)}</span>`;
}

function voteCounts(note) {
  return (note?.history || []).reduce((acc, event) => {
    if (event.rating > 0) acc.up += 1;
    if (event.rating < 0) acc.down += 1;
    return acc;
  }, { up: 0, down: 0 });
}

function statsText(note) {
  const counts = voteCounts(note);
  return t("stats", counts);
}

function championIndex(player, fallback = 0) {
  const text = cleanText(player?.champion || player?.gameName || playerId(player));
  if (!text) return fallback;
  let hash = 0;
  for (const char of text) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return hash % 5;
}

function portraitStyleFor(player, fallback = 0) {
  const championId = championAssetId(player);
  if (championId) {
    return `--portrait-image:url(./assets/champions/${championId}.png);--portrait-size:cover;--portrait-position:center`;
  }
  return portraitStyle(championIndex(player, fallback), player?.team || "ally");
}

function championAssetId(player) {
  const candidates = [
    cleanText(player?.champion),
    cleanText(player?.championName),
    cleanText(player?.championId)
  ].filter(Boolean);
  for (const value of candidates) {
    const normalized = value.replace(/\s+/g, "");
    const hit = championLookup[value]
      || championLookup[value.toLowerCase()]
      || championLookup[normalized]
      || championLookup[normalized.toLowerCase()];
    if (hit) return hit;
  }
  return "";
}

function championPortrait(player, fallback = 0, className = "portrait") {
  const championId = championAssetId(player);
  if (championId) {
    return `<span class="${className} has-img"><img src="./assets/champions/${escapeHtml(championId)}.png" alt="" loading="lazy" draggable="false" /></span>`;
  }
  return `<span class="${className}" style="${portraitStyle(championIndex(player, fallback), player?.team || "ally")}"></span>`;
}

async function loadChampionAssets() {
  try {
    const response = await fetch("./assets/champions/champion-map.json");
    const data = await response.json();
    championLookup = data.champions || {};
  } catch {
    championLookup = {};
  }
}

function sortedHistory(note) {
  return [...(note?.history || [])].sort((a, b) => {
    const at = Number(a.time || 0);
    const bt = Number(b.time || 0);
    if (Number.isFinite(at) && Number.isFinite(bt) && at !== bt) return bt - at;
    return String(b.time || "").localeCompare(String(a.time || ""));
  });
}

function splitRows(players) {
  const allies = players.filter((player) => player.team !== "enemy");
  const enemies = players.filter((player) => player.team === "enemy");
  if (allies.length && enemies.length) return [allies, enemies];
  return [players.slice(0, 5), players.slice(5)];
}

function teamGroups() {
  const allies = overlayState.players.filter((player) => player.team !== "enemy");
  const enemies = overlayState.players.filter((player) => player.team === "enemy");
  if (allies.length || enemies.length) {
    return [
      [t("ally"), allies],
      [t("enemy"), enemies]
    ].filter(([, players]) => players.length);
  }
  return [[t("currentPlayers"), overlayState.players]];
}

function selectedPlayer() {
  if (!selectedPlayerKey) return null;
  return overlayState.players.find((player) => playerKey(player) === selectedPlayerKey) || null;
}

function closeOverlay() {
  invoke("hide_overlay");
}

function renderLoading() {
  const players = overlayState.players;
  const [top, bottom] = splitRows(players);
  root.innerHTML = `
    <section class="loading-screen loading-v3">
      <button class="close floating-close" id="close" type="button">×</button>
      <div class="loading-row" style="--cols:${Math.max(top.length, 1)}">${top.map(renderLoadingCard).join("")}</div>
      <div class="loading-row" style="--cols:${Math.max(bottom.length, 1)}">${bottom.map((player, index) => renderLoadingCard(player, index + top.length)).join("")}</div>
    </section>`;
  document.getElementById("close").addEventListener("click", closeOverlay);
}

function renderLoadingCard(player, index) {
  const note = noteFor(player);
  const history = sortedHistory(note);
  return `
    <article class="loading-card ${note ? "has-note" : ""}">
      ${championPortrait(player, index)}
      <div class="loading-name">
        <span>
          <strong>${escapeHtml(player.gameName || playerId(player))}</strong>
           <small>${escapeHtml(player.champion || t("loadingName"))}</small>
        </span>
      </div>
      ${note ? `
        <div class="loading-history">
          ${history.map(renderLoadingHistoryItem).join("")}
        </div>` : ""}
    </article>`;
}

function renderLoadingHistoryItem(event) {
  return `
    <article class="loading-history-item">
      ${voteBadge(event.rating)}
      <p>${escapeHtml(event.text || t("noComment"))}</p>
    </article>`;
}

function renderVoteOverlay() {
  const isPostgame = true;
  const player = selectedPlayer();
  const note = noteFor(player);
  const existing = eventForGame(note, overlayState.gameId);
  const vote = selectedVote || existing?.rating || 0;
  const text = existing?.text || "";
  const title = t("postgameLabel");
  root.innerHTML = `
    <section class="${isPostgame ? "postgame-wrap" : "overlay-game"} overlay-shell-v2">
      <div class="vote-panel ${isPostgame ? "postgame-panel" : "ingame-panel"}">
        <div class="panel-head overlay-drag-region" data-tauri-drag-region>
          <div data-tauri-drag-region><h2>${title}</h2></div>
          <button class="close" id="close" type="button">×</button>
        </div>
        <div class="postgame-content overlay-content-v2">
          <div class="overlay-teams">
            ${teamGroups().map(([label, players]) => renderVoteGroup(label, players)).join("")}
          </div>
          <form class="overlay-editor ${player ? (playerHasIdentity(player) ? "" : "is-identity-locked") : "is-empty"}" id="overlay-editor">
            ${player ? renderSelectedEditor(player, note, vote, text) : renderPickPrompt()}
          </form>
        </div>
      </div>
    </section>`;
  document.getElementById("close").addEventListener("click", closeOverlay);
  bindDragRegion();
  bindPlayerPickers();
  bindVoteButtons();
  bindOverlayAutosave();
  document.getElementById("overlay-editor")?.addEventListener("submit", (event) => event.preventDefault());
}

function renderVoteGroup(label, players) {
  return `
    <section class="vote-group" style="--player-count:${Math.max(players.length, 1)}">
      <div class="vote-group-title"><strong>${escapeHtml(label)}</strong><span>${players.length}</span></div>
      <div class="vote-player-grid">${players.map(renderVotePlayer).join("")}</div>
    </section>`;
}

function renderVotePlayer(player, index) {
  const note = noteFor(player);
  const latest = latestEvent(note);
  const event = eventForGame(note, overlayState.gameId);
  const value = event?.rating || latest?.rating || 0;
  const recordable = playerHasIdentity(player);
  return `
    <button class="vote-player ${playerKey(player) === selectedPlayerKey ? "selected" : ""} ${recordable ? "" : "unidentified"}" data-player-key="${escapeHtml(playerKey(player))}" type="button" title="${recordable ? "" : escapeHtml(t("identityHiddenTitle"))}">
      ${championPortrait(player, index)}
      <span>
        <strong>${escapeHtml(player.gameName || playerId(player))}</strong>
        <small>${escapeHtml(recordable ? tagLabel(player.tagLine) : t("identityPending"))}</small>
      </span>
      ${voteBadge(value)}
    </button>`;
}

function renderSelectedEditor(player, note, vote, text) {
  if (!player) return `<div class="empty-state">${escapeHtml(t("noCurrentRoster"))}</div>`;
  if (!playerHasIdentity(player)) {
    return `
      <div class="identity-unavailable">
        <strong>${escapeHtml(t("identityHiddenTitle"))}</strong>
        <p>${escapeHtml(t("identityHiddenBody"))}</p>
      </div>`;
  }
  return `
    <div class="editor-player">
      <strong>${escapeHtml(playerId(player))}</strong>
      <span>${escapeHtml(statsText(note))}</span>
    </div>
    <div class="vote-toggle">
      <button class="vote-choice up ${vote > 0 ? "active" : ""}" data-vote="1" type="button" title="${escapeHtml(t("voteUp"))}" aria-label="${escapeHtml(t("voteUp"))}">${voteIcon(t("voteUp"))}</button>
      <button class="vote-choice down ${vote < 0 ? "active" : ""}" data-vote="-1" type="button" title="${escapeHtml(t("voteDown"))}" aria-label="${escapeHtml(t("voteDown"))}">${voteIcon(t("voteDown"))}</button>
    </div>
    <textarea id="rating-text" rows="2" placeholder="${escapeHtml(t("commentPlaceholder"))}">${escapeHtml(text)}</textarea>
    ${renderHistoryList(note)}
    <div class="overlay-status" id="overlay-status"></div>`;
}

function renderPickPrompt() {
  return `
    <div class="pick-player-empty">
      <strong>${escapeHtml(t("selectPlayer"))}</strong>
    </div>`;
}

function renderHistoryList(note, limit = 0) {
  const history = sortedHistory(note);
  const visible = limit ? history.slice(0, limit) : history;
  if (!visible.length) return "";
  return `
    <section class="history-panel">
      <div class="history-title">
        <strong>${escapeHtml(t("history"))}</strong>
        <span>${escapeHtml(t("itemCount", { count: history.length }))}</span>
      </div>
      <div class="history-list">
        ${visible.map(renderHistoryItem).join("")}
      </div>
    </section>`;
}

function renderHistoryItem(event) {
  const isCurrent = event.gameId && event.gameId === overlayState.gameId;
  return `
    <article class="history-item ${isCurrent ? "current" : ""}">
      <div class="history-item-head">
        ${voteBadge(event.rating)}
        <strong>${escapeHtml(formatTime(event.time))}</strong>
        ${isCurrent ? `<em>${escapeHtml(t("currentMatch"))}</em>` : ""}
      </div>
      <p>${escapeHtml(event.text || t("noComment"))}</p>
    </article>`;
}

function bindPlayerPickers() {
  document.querySelectorAll("[data-player-key]").forEach((button) => {
    button.addEventListener("click", () => {
      selectedPlayerKey = button.dataset.playerKey;
      selectedVote = 0;
      renderVoteOverlay();
    });
  });
}

function bindVoteButtons() {
  document.querySelectorAll("[data-vote]").forEach((button) => {
    button.addEventListener("click", () => {
      const clickedVote = Number(button.dataset.vote);
      const player = selectedPlayer();
      const note = noteFor(player);
      const existing = eventForGame(note, overlayState.gameId);
      const currentVote = selectedVote || existing?.rating || 0;
      if (currentVote === clickedVote) {
        selectedVote = 0;
        document.querySelectorAll("[data-vote]").forEach((item) => item.classList.remove("active"));
        if (existing) clearOverlayRating({ renderAfter: true });
        return;
      }
      selectedVote = clickedVote;
      document.querySelectorAll("[data-vote]").forEach((item) => item.classList.remove("active"));
      button.classList.add("active");
      saveOverlayRating({ renderAfter: true });
    });
  });
}

function bindOverlayAutosave() {
  const input = document.getElementById("rating-text");
  if (!input) return;
  input.addEventListener("input", () => {
    window.clearTimeout(overlayAutoSaveTimer);
    overlayAutoSaveTimer = window.setTimeout(() => {
      saveOverlayRating({ renderAfter: false });
    }, 250);
  });
}

function bindDragRegion() {
  document.querySelector(".overlay-drag-region")?.addEventListener("mousedown", (event) => {
    if (event.button !== 0 || event.target.closest("button")) return;
    invoke("start_drag_overlay").catch(() => {});
  });
}

function showOverlayStatus(message, timeout = 2200) {
  const status = document.getElementById("overlay-status");
  if (!status) return;
  window.clearTimeout(overlayStatusTimer);
  status.textContent = message;
  if (message && timeout) {
    overlayStatusTimer = window.setTimeout(() => {
      status.textContent = "";
    }, timeout);
  }
}

async function saveOverlayRating(options = {}) {
  const player = selectedPlayer();
  if (!player) return;
  const note = noteFor(player);
  const existing = eventForGame(note, overlayState.gameId);
  const rating = selectedVote || existing?.rating || 0;
  if (!rating) {
    if (document.getElementById("rating-text")?.value.trim()) {
      showOverlayStatus(t("selectVote"), 2600);
    }
    return;
  }
  const serial = ++overlaySaveSerial;
  try {
    const rawText = document.getElementById("rating-text")?.value.trim() || "";
    const next = await invoke("save_rating", {
      input: {
        noteId: note?.id || null,
        gameId: overlayState.gameId || "",
        gameName: player.gameName,
        tagLine: player.tagLine,
        puuid: player.puuid || null,
        summonerId: player.summonerId || null,
        rating,
        text: rawText || existing?.text || "",
        source: t("postgameLabel"),
        clientSaveId: serial
      }
    });
    if (serial !== overlaySaveSerial) return;
    if (next?.notes) overlayState.notes = next.notes;
    if (next?.matches) overlayState.matches = next.matches;
    selectedVote = 0;
    if (options.renderAfter) renderVoteOverlay();
  } catch (err) {
    showOverlayStatus(t("saveFailed", { error: err }), 4200);
  }
}

async function clearOverlayRating(options = {}) {
  const player = selectedPlayer();
  if (!player) return;
  const note = noteFor(player);
  try {
    const next = await invoke("clear_rating", {
      input: {
        noteId: note?.id || null,
        gameId: overlayState.gameId || "",
        gameName: player.gameName,
        tagLine: player.tagLine,
        puuid: player.puuid || null,
        summonerId: player.summonerId || null
      }
    });
    if (next?.notes) overlayState.notes = next.notes;
    if (next?.matches) overlayState.matches = next.matches;
    selectedVote = 0;
    if (options.renderAfter) renderVoteOverlay();
  } catch (err) {
    showOverlayStatus(t("cancelFailed", { error: err }), 4200);
  }
}

function render() {
  if (overlayState.mode === "loading") renderLoading();
  else renderVoteOverlay();
}

tauriEvent?.listen("overlay-state", (event) => {
  overlayState = event.payload;
  selectedPlayerKey = "";
  selectedVote = 0;
  render();
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeOverlay();
});

function mockPlayers() {
  return [
    ["示例玩家甲", "10001", "ally", "Aatrox", "588"],
    ["示例玩家乙", "10002", "ally", "Talon", "539"],
    ["示例玩家丙", "10003", "ally", "Mordekaiser", "29"],
    ["示例玩家丁", "10004", "ally", "Ashe", "25"],
    ["示例玩家戊", "10005", "enemy", "Riven", "7"],
    ["示例玩家己", "10006", "enemy", "Alistar", "4"],
    ["示例玩家庚", "10007", "enemy", "Katarina", "8"],
    ["示例玩家辛", "10008", "enemy", "Zed", "9"],
    ["示例玩家壬", "10009", "enemy", "Yasuo", "10"]
  ].map(([gameName, tagLine, team, champion, profileIconId]) => ({ gameName, tagLine, displayName: `${gameName}#${tagLine}`, team, champion, profileIconId }));
}

function mockNotes() {
  return [
    {
      id: "note-1",
      gameName: "示例玩家甲",
      tagLine: "10001",
      rating: 1,
      text: "团战开得很稳，沟通也舒服。",
      history: [
        { id: "e1", gameId: "mock-game", time: `${Date.now()}`, rating: 1, text: "团战开得很稳，沟通也舒服。", player: "示例玩家甲#10001" },
        { id: "e2", gameId: "mock-old", time: `${Date.now() - 86400000}`, rating: 1, text: "上一把补位也认真。", player: "示例玩家甲#10001" },
        { id: "e4", gameId: "mock-older", time: `${Date.now() - 172800000}`, rating: -1, text: "之前有一局前期没跟团，这次再观察。", player: "示例玩家甲#10001" }
      ]
    },
    {
      id: "note-2",
      gameName: "示例玩家戊",
      tagLine: "10005",
      rating: -1,
      text: "一直单带不看团，慎排。",
      history: [
        { id: "e3", gameId: "mock-old", time: `${Date.now() - 86400000}`, rating: -1, text: "一直单带不看团，慎排。", player: "示例玩家戊#10005" },
        { id: "e5", gameId: "mock-older", time: `${Date.now() - 259200000}`, rating: -1, text: "资源团不来，容易把队友心态带歪。", player: "示例玩家戊#10005" }
      ]
    },
    {
      id: "note-3",
      gameName: "示例玩家乙",
      tagLine: "10002",
      rating: 1,
      text: "上次大乱斗会让经济，节奏不错。",
      history: [
        { id: "e6", gameId: "mock-old-dawn-1", time: `${Date.now() - 3600000}`, rating: 1, text: "上次大乱斗会让经济，节奏不错。", player: "示例玩家乙#10002" },
        { id: "e7", gameId: "mock-old-dawn-2", time: `${Date.now() - 259200000}`, rating: 1, text: "不吵架，逆风也能稳住。", player: "示例玩家乙#10002" }
      ]
    },
    {
      id: "note-4",
      gameName: "示例玩家庚",
      tagLine: "10007",
      rating: -1,
      text: "资源团不来，容易把队友节奏带歪。",
      history: [
        { id: "e8", gameId: "mock-old-vector-1", time: `${Date.now() - 7200000}`, rating: -1, text: "资源团不来，容易把队友节奏带歪。", player: "示例玩家庚#10007" },
        { id: "e9", gameId: "mock-old-vector-2", time: `${Date.now() - 345600000}`, rating: -1, text: "信号很多但执行不一致。", player: "示例玩家庚#10007" }
      ]
    },
    {
      id: "note-5",
      gameName: "示例玩家壬",
      tagLine: "10009",
      rating: 1,
      text: "愿意补控制，上一把团战保护做得不错。",
      history: [
        { id: "e10", gameId: "mock-old-cat-1", time: `${Date.now() - 42000}`, rating: 1, text: "愿意补控制，上一把团战保护做得不错。", player: "示例玩家壬#10009" },
        { id: "e11", gameId: "mock-old-cat-2", time: `${Date.now() - 432000000}`, rating: 1, text: "交流少但不乱送，适合稳扎稳打。", player: "示例玩家壬#10009" }
      ]
    }
  ];
}

function mockInvoke(command, args = {}) {
  if (command === "save_rating") {
    const input = args.input;
    let note = overlayState.notes.find((item) => item.id === input.noteId)
      || overlayState.notes.find((item) => item.gameName === input.gameName && item.tagLine === input.tagLine);
    if (!note) {
      note = { id: `note-${Date.now()}`, gameName: input.gameName, tagLine: input.tagLine, rating: input.rating, text: input.text, history: [] };
      overlayState.notes.unshift(note);
    }
    note.rating = input.rating;
    note.text = input.text;
    const existing = note.history.find((event) => event.gameId === input.gameId);
    const next = { id: existing?.id || `event-${Date.now()}`, gameId: input.gameId, time: `${Date.now()}`, rating: input.rating, text: input.text || existing?.text || "", player: `${input.gameName}#${input.tagLine}` };
    if (existing) Object.assign(existing, next);
    else note.history.push(next);
    return Promise.resolve({ notes: overlayState.notes, matches: overlayState.matches });
  }
  return Promise.resolve();
}

overlayState.players = mockPlayers();
overlayState.notes = mockNotes();
overlayState.gameId = "mock-game";
i18n.applyStatic();
loadChampionAssets().finally(render);
