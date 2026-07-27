const tauriCore = window.__TAURI__?.core;
const tauriEvent = window.__TAURI__?.event;
const isMockRuntime = !tauriCore?.invoke;
const invoke = tauriCore?.invoke ?? mockInvoke;
const i18n = window.XBB_I18N;
const t = (key, values) => i18n?.t(key, values) ?? key;

let state = {
  notes: [],
  games: [],
  players: [],
  matches: [],
  currentGameId: "",
  status: "",
  hotkey: "F7",
  settings: {
    postgameOverlayEnabled: false,
    matchNotificationEnabled: true,
    gameBarEnabled: true,
    locale: "zh-CN"
  }
};
let distributionChannel = "direct";

let activeView = new URLSearchParams(location.search).get("view") === "players" ? "players" : "games";
let selectedGameId = "";
let selectedPlayerKey = "";
let selectedNoteId = "";
let selectedVote = 0;
let addingRecord = false;
let manualRecordVote = 0;
let manualRecordDraft = { gameName: "", tagLine: "", text: "" };
let manualRecordEditing = null;
let manualRecordSaving = false;
let statusTimer = 0;
let gameAutoSaveTimer = 0;
let gameSaveSerial = 0;
let renderDeferredWhileEditing = false;
let championLookup = {};
let ddragonVersion = "";
let appVersion = "";
let updateUi = {
  phase: "idle",
  info: null,
  progress: 0,
  message: ""
};

const $ = (id) => document.getElementById(id);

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

function normalizeNameForCompare(value) {
  return cleanText(value).toLowerCase();
}

function playerId(player) {
  if (!player) return "";
  return player.displayName || (player.tagLine ? `${player.gameName}#${player.tagLine}` : player.gameName);
}

function riotIdText(gameName, tagLine) {
  const name = cleanText(gameName);
  const tag = cleanText(tagLine);
  return tag ? `${name}#${tag}` : name;
}

function playerCopyText(player) {
  if (!player) return "";
  return riotIdText(player.gameName || player.displayName, player.tagLine) || playerId(player);
}

function noteCopyText(note) {
  if (!note) return "";
  return riotIdText(note.gameName, note.tagLine);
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

function noteKey(note) {
  if (!note) return "";
  if (note.puuid) return `puuid:${note.puuid}`;
  if (note.summonerId) return `summoner:${note.summonerId}`;
  return `riot:${cleanText(note.gameName).toLowerCase()}#${cleanText(note.tagLine).toUpperCase()}`;
}

function noteMatchesPlayer(note, player, peers = []) {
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

function noteForPlayer(player, peers = state.players) {
  return state.notes.find((note) => noteMatchesPlayer(note, player, peers));
}

function latestEvent(note) {
  return sortedHistory(note)[0] || null;
}

function eventForGame(note, gameId) {
  return (note?.history || []).find((event) => event.gameId === gameId) || null;
}

function sortedHistory(note) {
  return [...(note?.history || [])].sort((a, b) => {
    const at = Number(a.time || 0);
    const bt = Number(b.time || 0);
    if (Number.isFinite(at) && Number.isFinite(bt) && at !== bt) return bt - at;
    return String(b.time || "").localeCompare(String(a.time || ""));
  });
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

function playerStats(note) {
  const counts = voteCounts(note);
  return {
    up: counts.up,
    down: counts.down,
    total: note?.history?.length || 0
  };
}

function statsText(note) {
  const stats = playerStats(note);
  return t("stats", stats);
}

function ratedCount(game) {
  return (game?.players || []).filter((player) => eventForGame(noteForPlayer(player, game.players), game.id)).length;
}

function renderPlayerStatus(note, gameId) {
  const event = eventForGame(note, gameId);
  const latest = latestEvent(note);
  if (event) {
    return voteBadge(event.rating);
  }
  if (latest) {
    return voteBadge(latest.rating);
  }
  return `<span class="vote is-empty" aria-hidden="true"></span>`;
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

function gameTimeForEvent(event) {
  const game = state.games.find((item) => item.id === event?.gameId);
  if (game) return formatTime(game.time);
  return event?.gameId ? t("unknownMatch") : t("manualAdd");
}

function portraitStyle(index, team = "ally") {
  const col = index % 5;
  const row = team === "enemy" ? 1 : 0;
  return `--portrait-image:url(./assets/portraits-sheet.png);--portrait-size:500% 200%;--portrait-position:${col * 25}% ${row * 100}%`;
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
    ddragonVersion = data.version || "";
  } catch {
    championLookup = {};
    ddragonVersion = "";
  }
}

function profileIconId(player) {
  return cleanText(player?.profileIconId || player?.profileIconID || player?.profileIcon || "");
}

function identityPortrait(player) {
  const iconId = profileIconId(player);
  if (!iconId || !ddragonVersion) return "";
  const src = `https://ddragon.leagueoflegends.com/cdn/${ddragonVersion}/img/profileicon/${iconId}.png`;
  return `<span class="portrait identity-portrait has-img"><img src="${escapeHtml(src)}" alt="" loading="lazy" draggable="false" /></span>`;
}

function notePrimaryPlayer(note) {
  if (!note) return null;
  for (const game of state.games) {
    const found = game.players.find((player) => noteMatchesPlayer(note, player, game.players));
    if (found) return found;
  }
  return {
    gameName: note.gameName,
    tagLine: note.tagLine,
    displayName: `${note.gameName}${note.tagLine ? `#${note.tagLine}` : ""}`,
    team: latestEvent(note)?.rating < 0 ? "enemy" : "ally",
    champion: note.gameName
  };
}

function currentOrPreviewGame() {
  if (state.games.length) return null;
  const players = state.players.length ? state.players : mockPlayers();
  return {
    id: state.currentGameId || "preview-game",
    time: `${Date.now()}`,
    source: t("preview"),
    phase: "Preview",
    players
  };
}

function allGames() {
  const preview = currentOrPreviewGame();
  return preview ? [preview] : state.games;
}

function selectedGame() {
  const games = allGames();
  if (!selectedGameId && games.length) selectedGameId = games[0].id;
  return games.find((game) => game.id === selectedGameId) || games[0] || null;
}

function selectedPlayer(game) {
  if (!game) return null;
  if (!selectedPlayerKey) return null;
  return game.players.find((player) => playerKey(player) === selectedPlayerKey) || null;
}

function queryText() {
  return $("search").value.trim().toLowerCase();
}

function gameMatchesQuery(game, query) {
  if (!query) return true;
  return game.players.some((player) => {
    const text = `${player.gameName || ""} ${player.tagLine || ""} ${playerId(player)} ${player.champion || ""}`.toLowerCase();
    return text.includes(query);
  });
}

function showStatus(message, timeout = 2200) {
  const target = $("app-status");
  if (!target) return;
  window.clearTimeout(statusTimer);
  target.textContent = message;
  target.hidden = !message;
  if (message && timeout) {
    statusTimer = window.setTimeout(() => {
      target.hidden = true;
      target.textContent = "";
    }, timeout);
  }
}

async function copyName(value, button) {
  const text = cleanText(value);
  if (!text) return;
  try {
    let copied = false;
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        copied = true;
      } catch (_) {
        copied = false;
      }
    }
    if (!copied) {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.setAttribute("readonly", "");
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      copied = document.execCommand("copy");
      textarea.remove();
    }
    if (!copied) throw new Error(t("clipboardUnavailable"));
    markCopyButton(button);
  } catch (err) {
    showStatus(t("copyFailed", { error: err }), 2200);
  }
}

function markCopyButton(button) {
  if (!button) return;
  button.classList.add("copied");
  window.clearTimeout(Number(button.dataset.copyTimer || 0));
  const timer = window.setTimeout(() => {
    button.classList.remove("copied");
    button.dataset.copyTimer = "";
    button.blur?.();
  }, 520);
  button.dataset.copyTimer = String(timer);
}

function bindCopyButtons() {
  document.querySelectorAll("[data-copy-name]").forEach((button) => {
    if (button.dataset.copyBound === "1") return;
    button.dataset.copyBound = "1";
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      copyName(button.dataset.copyName, button);
    });
    button.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      event.stopPropagation();
      copyName(button.dataset.copyName, button);
    });
  });
}

document.addEventListener("click", (event) => {
  const target = event.target.closest?.("[data-copy-name]");
  if (!target) return;
  event.preventDefault();
  event.stopPropagation();
  copyName(target.dataset.copyName, target);
}, true);

document.addEventListener("keydown", (event) => {
  if (event.key !== "Enter" && event.key !== " ") return;
  const target = event.target.closest?.("[data-copy-name]");
  if (!target) return;
  event.preventDefault();
  event.stopPropagation();
  copyName(target.dataset.copyName, target);
}, true);

function closeSettingsPanel() {
}

function shouldDeferRenderForEditing() {
  const target = document.activeElement;
  if (!target) return false;
  if (target.id === "game-comment" || target.id === "manual-comment") return true;
  return target.matches?.("input[type='text'], input:not([type]), textarea");
}

function renderOrDefer() {
  if (shouldDeferRenderForEditing()) {
    renderDeferredWhileEditing = true;
    return;
  }
  renderDeferredWhileEditing = false;
  render();
}

function flushDeferredRender() {
  window.setTimeout(() => {
    if (!renderDeferredWhileEditing || shouldDeferRenderForEditing()) return;
    renderDeferredWhileEditing = false;
    render();
  }, 0);
}

function renderShell() {
  const settings = state.settings || {};
  $("setting-postgame").checked = settings.postgameOverlayEnabled === true;
  $("setting-notification").checked = settings.matchNotificationEnabled !== false;
  $("setting-gamebar").checked = settings.gameBarEnabled !== false;
  const languageSelect = $("setting-language");
  if (languageSelect && !languageSelect.options.length) {
    for (const locale of i18n.supported) {
      languageSelect.add(new Option(i18n.labels[locale], locale));
    }
  }
  if (languageSelect) languageSelect.value = i18n.getLocale();
  $("page-title").textContent = activeView === "games" ? t("gamesTitle") : t("playersTitle");
  $("add-record").hidden = activeView !== "players";
  document.querySelectorAll("[data-view]").forEach((button) => {
    button.classList.toggle("active", button.dataset.view === activeView);
  });
  $("view-games").classList.toggle("active", activeView === "games");
  $("view-players").classList.toggle("active", activeView === "players");
}

function renderGames() {
  const query = queryText();
  const games = allGames().filter((game) => gameMatchesQuery(game, query));
  if (!games.find((game) => game.id === selectedGameId)) {
    selectedGameId = games[0]?.id || "";
    selectedPlayerKey = "";
  }
  $("game-count").textContent = t("gameCount", { count: games.length });
  $("games-list").innerHTML = games.length ? games.map(renderGameRow).join("") : `
    <div class="empty-state">${escapeHtml(t("noGames"))}</div>
  `;
  document.querySelectorAll("[data-game]").forEach((button) => {
    button.addEventListener("click", () => {
      selectedGameId = button.dataset.game;
      selectedPlayerKey = "";
      selectedVote = 0;
      render();
    });
  });
  renderGameDetail();
}

function renderGameRow(game) {
  const count = game.players.length;
  const thumbs = game.players.map((player, index) => `
    ${championPortrait(player, index, "tiny-portrait")}
  `).join("");
  return `
    <button class="game-row ${game.id === selectedGameId ? "selected" : ""}" data-game="${escapeHtml(game.id)}">
      <span class="game-time">${escapeHtml(formatTime(game.time))}</span>
      <span class="game-roster">${thumbs}</span>
      <span class="game-meta">${escapeHtml(t("rated", { rated: ratedCount(game), total: count }))}</span>
    </button>`;
}

function renderGameDetail() {
  const game = selectedGame();
  if (!game) {
    $("game-detail").innerHTML = `<div class="empty-state">${escapeHtml(t("selectGame"))}</div>`;
    return;
  }
  const player = selectedPlayer(game);
  const note = noteForPlayer(player, game.players);
  const currentEvent = eventForGame(note, game.id);
  const vote = selectedVote || currentEvent?.rating || 0;
  const text = currentEvent?.text || "";
  const count = game.players.length;
  $("game-detail").innerHTML = `
    <div class="detail-head">
      <div>
        <h2>${escapeHtml(formatTime(game.time))}</h2>
      </div>
      <span>${escapeHtml(t("rated", { rated: ratedCount(game), total: count }))}</span>
    </div>
    <div class="detail-roster roster-v5">
      ${renderRosterGroup(t("ally"), game.players.filter((item) => item.team !== "enemy"), game.id, 0, game.players)}
      ${renderRosterGroup(t("enemy"), game.players.filter((item) => item.team === "enemy"), game.id, game.players.filter((item) => item.team !== "enemy").length, game.players)}
    </div>
    <form class="rating-editor auto-save-editor ${player ? (playerHasIdentity(player) ? "" : "is-identity-locked") : "is-empty"}" id="game-editor">
      ${player ? renderEditorBody(player, note, vote, text, game.id) : renderPickPlayerEditor()}
    </form>
  `;
  bindDetailPlayerCards();
  bindCopyButtons();
  bindVoteButtons();
  bindGameAutosave();
  bindIdentityHelp();
  $("game-editor")?.addEventListener("submit", (event) => event.preventDefault());
}

function renderRosterGroup(label, players, gameId, offset, allPlayers) {
  if (!players.length) return "";
  return `
    <section class="roster-group">
      <div class="roster-group-title"><strong>${escapeHtml(label)}</strong><span>${players.length}</span></div>
      <div class="roster-group-grid">
        ${players.map((item, index) => renderDetailPlayerCard(item, index + offset, gameId, allPlayers)).join("")}
      </div>
    </section>`;
}

function renderDetailPlayerCard(player, index, gameId, peers) {
  const note = noteForPlayer(player, peers);
  const copyText = playerCopyText(player);
  const recordable = playerHasIdentity(player);
  return `
    <button class="detail-player ${playerKey(player) === selectedPlayerKey ? "selected" : ""} ${recordable ? "" : "unidentified"}" data-player-key="${escapeHtml(playerKey(player))}" type="button" title="${recordable ? "" : escapeHtml(t("identityHiddenTitle"))}">
      ${championPortrait(player, index)}
      <span class="player-line">
        <span class="player-name-line">
          <strong>${escapeHtml(player.gameName || playerId(player) || t("unknownPlayer"))}</strong>
          ${recordable && copyText ? `<span class="copy-name" data-copy-name="${escapeHtml(copyText)}" role="button" tabindex="0" title="${escapeHtml(t("copyRiotId"))}" aria-label="${escapeHtml(t("copyRiotId"))}">${escapeHtml(t("copyRiotId"))}</span>` : ""}
        </span>
        <small>${escapeHtml(recordable ? `${tagLabel(player.tagLine)} · ${statsText(note)}` : t("identityPending"))}</small>
      </span>
      <span class="player-actions">
        ${renderPlayerStatus(note, gameId)}
      </span>
    </button>`;
}

function renderEditorBody(player, note, vote, text, gameId) {
  if (!player) return `<div class="empty-state">${escapeHtml(t("selectPlayerRate"))}</div>`;
  if (!playerHasIdentity(player)) return renderIdentityHelp(true);
  const counts = voteCounts(note);
  return `
    <div class="editor-player">
      <span class="editor-player-title-line">
        <strong class="editor-player-name">${escapeHtml(playerId(player))}</strong>
        <button class="copy-name copy-name-button" data-copy-name="${escapeHtml(playerCopyText(player))}" type="button" title="${escapeHtml(t("copyRiotId"))}" aria-label="${escapeHtml(t("copyRiotId"))}">${escapeHtml(t("copyRiotId"))}</button>
      </span>
      <span class="editor-player-stats">${escapeHtml(t("stats", counts))}</span>
    </div>
    <div class="vote-toggle">
      <button class="vote-choice up ${vote > 0 ? "active" : ""}" data-vote="1" type="button" title="${escapeHtml(t("voteUp"))}" aria-label="${escapeHtml(t("voteUp"))}">${voteIcon(t("voteUp"))}</button>
      <button class="vote-choice down ${vote < 0 ? "active" : ""}" data-vote="-1" type="button" title="${escapeHtml(t("voteDown"))}" aria-label="${escapeHtml(t("voteDown"))}">${voteIcon(t("voteDown"))}</button>
    </div>
    <label class="comment-box">${escapeHtml(t("rating"))}
      <textarea id="game-comment" rows="2" placeholder="${escapeHtml(t("commentPlaceholder"))}">${escapeHtml(text)}</textarea>
    </label>
    ${renderEditorHistory(note, gameId)}
    <div class="overlay-status" id="game-auto-status"></div>`;
}

function renderIdentityHelp(withManualAction = false) {
  return `
    <div class="identity-unavailable">
      <strong>${escapeHtml(t("identityHiddenTitle"))}</strong>
      <p>${escapeHtml(t("identityHiddenBody"))}</p>
      ${withManualAction ? `<button class="identity-manual-add" id="identity-manual-add" type="button">${escapeHtml(t("identityManualAdd"))}</button>` : ""}
    </div>`;
}

function bindIdentityHelp() {
  $("identity-manual-add")?.addEventListener("click", () => {
    activeView = "players";
    addingRecord = true;
    selectedPlayerKey = "";
    selectedVote = 0;
    manualRecordVote = 0;
    manualRecordDraft = { gameName: "", tagLine: "", text: "" };
    manualRecordEditing = null;
    render();
  });
}

function renderPickPlayerEditor() {
  return `
    <div class="pick-player-empty">
      <strong>${escapeHtml(t("selectPlayer"))}</strong>
    </div>`;
}

function renderEditorHistory(note, gameId) {
  const history = sortedHistory(note);
  if (!history.length) return "";
  return `
    <section class="history-panel editor-history">
      <div class="history-title">
        <strong>${escapeHtml(t("history"))}</strong>
        <span>${escapeHtml(t("itemCount", { count: history.length }))}</span>
      </div>
      <div class="history-list">
        ${history.map((event) => renderEditorHistoryItem(event, gameId)).join("")}
      </div>
    </section>`;
}

function renderEditorHistoryItem(event, gameId) {
  const isCurrent = event.gameId && event.gameId === gameId;
  return `
    <article class="history-item ${isCurrent ? "current" : ""}">
      <div class="history-item-head">
        ${voteBadge(event.rating)}
        <strong>${escapeHtml(gameTimeForEvent(event))}</strong>
        ${isCurrent ? `<em>${escapeHtml(t("currentMatch"))}</em>` : ""}
      </div>
      <p>${escapeHtml(event.text || t("noComment"))}</p>
    </article>`;
}

function bindDetailPlayerCards() {
  document.querySelectorAll("[data-player-key]").forEach((button) => {
    button.addEventListener("click", () => {
      selectedPlayerKey = button.dataset.playerKey;
      selectedVote = 0;
      renderGameDetail();
    });
  });
}

function bindVoteButtons() {
  document.querySelectorAll("[data-vote]").forEach((button) => {
    button.addEventListener("click", () => {
      const clickedVote = Number(button.dataset.vote);
      const game = selectedGame();
      const player = selectedPlayer(game);
      const note = noteForPlayer(player, game?.players || []);
      const existing = eventForGame(note, game?.id);
      const currentVote = selectedVote || existing?.rating || 0;
      if (currentVote === clickedVote) {
        selectedVote = 0;
        document.querySelectorAll("[data-vote]").forEach((item) => item.classList.remove("active"));
        if (existing) clearSelectedGameRating({ renderAfter: true });
        return;
      }
      selectedVote = clickedVote;
      document.querySelectorAll("[data-vote]").forEach((item) => item.classList.remove("active"));
      button.classList.add("active");
      saveSelectedGameRating({ renderAfter: true });
    });
  });
}

function bindGameAutosave() {
  const input = $("game-comment");
  if (!input) return;
  input.addEventListener("input", () => {
    window.clearTimeout(gameAutoSaveTimer);
    gameAutoSaveTimer = window.setTimeout(() => {
      saveSelectedGameRating({ renderAfter: false });
    }, 250);
  });
  input.addEventListener("blur", () => {
    window.clearTimeout(gameAutoSaveTimer);
    saveSelectedGameRating({ renderAfter: false }).finally(flushDeferredRender);
  });
}

function showGameAutoStatus(message, timeout = 1300) {
  const target = $("game-auto-status");
  if (!target) return;
  target.textContent = message;
  if (message && timeout) {
    window.setTimeout(() => {
      if (target.textContent === message) target.textContent = "";
    }, timeout);
  }
}

async function saveSelectedGameRating(options = {}) {
  const game = selectedGame();
  const player = selectedPlayer(game);
  if (!game || !player) return;
  const note = noteForPlayer(player, game.players);
  const existing = eventForGame(note, game.id);
  const rating = selectedVote || existing?.rating || 0;
  if (!rating) {
    if ($("game-comment")?.value.trim()) showGameAutoStatus(t("selectVote"), 2400);
    return;
  }
  const serial = ++gameSaveSerial;
  try {
    const rawText = $("game-comment").value.trim();
    state = await invoke("save_rating", {
      input: {
        noteId: note?.id || null,
        gameId: game.id,
        gameName: player.gameName,
        tagLine: player.tagLine,
        puuid: player.puuid || null,
        summonerId: player.summonerId || null,
        rating,
        text: rawText || existing?.text || "",
        source: t("sourceGame"),
        clientSaveId: serial
      }
    });
    if (serial !== gameSaveSerial) return;
    selectedVote = 0;
    if (options.renderAfter) render();
  } catch (err) {
    showGameAutoStatus(t("saveFailed", { error: err }), 4200);
  }
}

async function clearSelectedGameRating(options = {}) {
  const game = selectedGame();
  const player = selectedPlayer(game);
  if (!game || !player) return;
  const note = noteForPlayer(player, game.players);
  try {
    state = await invoke("clear_rating", {
      input: {
        noteId: note?.id || null,
        gameId: game.id,
        gameName: player.gameName,
        tagLine: player.tagLine,
        puuid: player.puuid || null,
        summonerId: player.summonerId || null
      }
    });
    selectedVote = 0;
    if (options.renderAfter) render();
  } catch (err) {
    showGameAutoStatus(t("cancelFailed", { error: err }), 4200);
  }
}

function renderPlayerRecords() {
  const query = queryText();
  const notes = state.notes.filter((note) => {
    const text = `${note.gameName} ${note.tagLine} ${note.gameName}#${note.tagLine}`.toLowerCase();
    return !query || text.includes(query);
  }).sort((a, b) => (b.history?.length || 0) - (a.history?.length || 0));
  if (!selectedNoteId && notes.length) selectedNoteId = notes[0].id;
  if (!notes.find((note) => note.id === selectedNoteId)) selectedNoteId = notes[0]?.id || "";
  $("player-count").textContent = t("playerCount", { count: notes.length });
  $("player-records").innerHTML = notes.length ? notes.map(renderPlayerRecordRow).join("") : `
    <div class="empty-state">${escapeHtml(t("noPlayerRecords"))}</div>
  `;
  document.querySelectorAll("[data-note-id]").forEach((button) => {
    button.addEventListener("click", () => {
      addingRecord = false;
      selectedNoteId = button.dataset.noteId;
      renderPlayerRecords();
    });
  });
  bindCopyButtons();
  renderPlayerDetail(notes.find((note) => note.id === selectedNoteId));
}

function renderPlayerRecordRow(note) {
  const copyText = noteCopyText(note);
  return `
    <button class="record-row no-avatar ${note.id === selectedNoteId ? "selected" : ""}" data-note-id="${escapeHtml(note.id)}">
      <span>
        <span class="player-name-line">
          <strong>${escapeHtml(note.gameName || t("unknownPlayer"))}</strong>
          ${copyText ? `<span class="copy-name" data-copy-name="${escapeHtml(copyText)}" role="button" tabindex="0" title="${escapeHtml(t("copyRiotId"))}" aria-label="${escapeHtml(t("copyRiotId"))}">${escapeHtml(t("copyRiotId"))}</span>` : ""}
        </span>
        <small>${escapeHtml(tagLabel(note.tagLine))} · ${escapeHtml(statsText(note))}</small>
      </span>
    </button>`;
}

function renderPlayerDetail(note) {
  if (!note) {
    $("player-detail").innerHTML = `<div class="empty-state">${escapeHtml(t("selectPlayerShort"))}</div>`;
    return;
  }
  const counts = voteCounts(note);
  const history = sortedHistory(note);
  $("player-detail").innerHTML = `
    <div class="detail-head">
      <div>
        <h2><span class="player-name-line">${escapeHtml(noteCopyText(note) || note.gameName || t("unknownPlayer"))}<button class="copy-name copy-name-button" data-copy-name="${escapeHtml(noteCopyText(note))}" type="button" title="${escapeHtml(t("copyRiotId"))}" aria-label="${escapeHtml(t("copyRiotId"))}">${escapeHtml(t("copyRiotId"))}</button></span></h2>
        <span>${escapeHtml(t("stats", counts))}</span>
      </div>
    </div>
    ${history.length ? `<div class="timeline">${history.map(renderTimelineItem).join("")}</div>` : ""}
  `;
  document.querySelectorAll("[data-jump-game]").forEach((button) => {
    button.addEventListener("click", () => {
      jumpToGameFromEvent(button.dataset.jumpGame, note);
    });
  });
  document.querySelectorAll("[data-edit-manual-event]").forEach((button) => {
    button.addEventListener("click", () => {
      const event = history.find((item) => item.id === button.dataset.editManualEvent);
      if (event) openManualRecordEditor(note, event);
    });
  });
  bindCopyButtons();
}

function renderManualRecordModal() {
  document.getElementById("manual-record-modal")?.remove();
  if (!addingRecord) return;
  const isEditing = Boolean(manualRecordEditing);
  document.body.insertAdjacentHTML("beforeend", `
    <div class="manual-modal-backdrop" id="manual-record-modal" role="presentation">
      <form class="manual-record-form manual-record-dialog" id="manual-record-form" role="dialog" aria-modal="true" aria-labelledby="manual-record-title">
        <div class="manual-dialog-head">
          <div>
            <h2 id="manual-record-title">${escapeHtml(isEditing ? t("editRecord") : t("addRecordTitle"))}</h2>
          </div>
          <button class="close manual-close" id="cancel-manual-record" type="button" aria-label="${escapeHtml(t("close"))}">×</button>
        </div>
        <div class="manual-fields">
          <label>${escapeHtml(t("nickname"))}
            <input id="manual-game-name" autocomplete="off" value="${escapeHtml(manualRecordDraft.gameName)}" />
          </label>
          <label>ID
            <input id="manual-tag-line" autocomplete="off" maxlength="5" value="${escapeHtml(manualRecordDraft.tagLine)}" />
          </label>
        </div>
        <div class="vote-toggle manual-vote-toggle">
          <button class="vote-choice up ${manualRecordVote > 0 ? "active" : ""}" data-manual-vote="1" type="button" title="${escapeHtml(t("voteUp"))}" aria-label="${escapeHtml(t("voteUp"))}">${voteIcon(t("voteUp"))}</button>
          <button class="vote-choice down ${manualRecordVote < 0 ? "active" : ""}" data-manual-vote="-1" type="button" title="${escapeHtml(t("voteDown"))}" aria-label="${escapeHtml(t("voteDown"))}">${voteIcon(t("voteDown"))}</button>
        </div>
        <label class="comment-box">${escapeHtml(t("rating"))}
          <textarea id="manual-comment" rows="4">${escapeHtml(manualRecordDraft.text)}</textarea>
        </label>
        <div class="form-actions manual-actions">
          <button class="ghost" id="secondary-cancel-manual-record" type="button">${escapeHtml(t("cancel"))}</button>
          <button class="primary" id="save-manual-record" type="submit" ${manualRecordSaving ? 'disabled aria-busy="true"' : ""}>${escapeHtml(manualRecordSaving ? t("saving") : isEditing ? t("saveChanges") : t("saveRecord"))}</button>
        </div>
        <div class="overlay-status" id="manual-record-status"></div>
      </form>
    </div>
  `);
  bindManualRecordForm();
}

function bindManualRecordForm() {
  $("manual-game-name")?.addEventListener("input", (event) => {
    if (applyManualRiotId(event.target.value)) {
      renderManualRecordModal();
      return;
    }
    manualRecordDraft.gameName = event.target.value;
  });
  $("manual-tag-line")?.addEventListener("input", (event) => {
    if (applyManualRiotId(event.target.value)) {
      renderManualRecordModal();
      return;
    }
    manualRecordDraft.tagLine = event.target.value.toUpperCase();
    event.target.value = manualRecordDraft.tagLine;
  });
  $("manual-comment")?.addEventListener("input", (event) => {
    manualRecordDraft.text = event.target.value;
  });
  document.querySelectorAll("[data-manual-vote]").forEach((button) => {
    button.addEventListener("click", () => {
      const clickedVote = Number(button.dataset.manualVote);
      manualRecordVote = manualRecordVote === clickedVote ? 0 : clickedVote;
      document.querySelectorAll("[data-manual-vote]").forEach((item) => item.classList.remove("active"));
      if (manualRecordVote) button.classList.add("active");
    });
  });
  const closeManual = () => {
    addingRecord = false;
    manualRecordVote = 0;
    manualRecordDraft = { gameName: "", tagLine: "", text: "" };
    manualRecordEditing = null;
    render();
  };
  $("cancel-manual-record")?.addEventListener("click", closeManual);
  $("secondary-cancel-manual-record")?.addEventListener("click", closeManual);
  $("manual-record-modal")?.addEventListener("click", (event) => {
    if (event.target.id === "manual-record-modal") closeManual();
  });
  $("manual-record-form")?.addEventListener("submit", saveManualRecord);
  $("manual-game-name")?.focus();
}

function applyManualRiotId(value) {
  const text = cleanText(value);
  const match = text.match(/^(.+?)#([A-Za-z0-9]{5})$/);
  if (!match) return false;
  manualRecordDraft.gameName = match[1].trim();
  manualRecordDraft.tagLine = match[2].toUpperCase();
  return true;
}

function showManualRecordStatus(message, timeout = 2600) {
  const target = $("manual-record-status");
  if (!target) return;
  target.textContent = message;
  if (message && timeout) {
    window.setTimeout(() => {
      if (target.textContent === message) target.textContent = "";
    }, timeout);
  }
}

function findManualNote(gameName, tagLine) {
  const tag = cleanText(tagLine).toUpperCase();
  return state.notes.find((note) => normalizeNameForCompare(note.gameName) === normalizeNameForCompare(gameName) && cleanText(note.tagLine).toUpperCase() === tag);
}

function ensureManualNote(gameName, tagLine, rating, text) {
  const existing = findManualNote(gameName, tagLine);
  if (existing) return existing;
  const now = `${Date.now()}`;
  const note = {
    id: `note-${now}`,
    gameName,
    tagLine,
    puuid: "",
    summonerId: "",
    rating,
    label: voteText(rating),
    text,
    history: [{
      id: `event-${now}`,
      time: now,
      gameId: "",
      player: riotIdText(gameName, tagLine),
      authorId: "local",
      authorName: t("local"),
      rating,
      label: voteText(rating),
      text,
      source: t("sourceManual")
    }],
    createdAt: now,
    updatedAt: now
  };
  state.notes.unshift(note);
  return note;
}

async function saveManualRecord(event) {
  event.preventDefault();
  if (manualRecordSaving) return;
  const gameName = cleanText($("manual-game-name")?.value);
  const tagLine = cleanText($("manual-tag-line")?.value).toUpperCase();
  const text = cleanText($("manual-comment")?.value);
  if (!gameName) {
    showManualRecordStatus(t("nameRequired"));
    return;
  }
  if (!/^[A-Z0-9]{5}$/.test(tagLine)) {
    showManualRecordStatus(t("idInvalid"));
    return;
  }
  if (!manualRecordVote) {
    showManualRecordStatus(t("selectVote"));
    return;
  }
  const editing = manualRecordEditing;
  setManualRecordSaving(true);
  try {
    state = await invoke("save_rating", {
      input: {
        noteId: editing?.noteId || null,
        eventId: editing?.eventId || null,
        gameId: editing?.gameId || "",
        gameName,
        tagLine,
        puuid: null,
        summonerId: null,
        rating: manualRecordVote,
        text,
        source: t("sourceManual"),
        clientSaveId: ++gameSaveSerial
      }
    });
    const saved = findManualNote(gameName, tagLine) || ensureManualNote(gameName, tagLine, manualRecordVote, text);
    selectedNoteId = editing?.noteId || saved?.id || "";
    addingRecord = false;
    manualRecordVote = 0;
    manualRecordDraft = { gameName: "", tagLine: "", text: "" };
    manualRecordEditing = null;
    manualRecordSaving = false;
    render();
  } catch (err) {
    setManualRecordSaving(false);
    showManualRecordStatus(t("saveFailed", { error: err }), 4200);
  }
}

function setManualRecordSaving(saving) {
  manualRecordSaving = saving;
  const button = $("save-manual-record");
  if (!button) return;
  button.disabled = saving;
  button.toggleAttribute("aria-busy", saving);
  button.textContent = saving ? t("saving") : t(manualRecordEditing ? "saveChanges" : "saveRecord");
}

function renderTimelineItem(event) {
  const game = state.games.find((item) => item.id === event.gameId);
  const canEdit = !game && !event.gameId;
  const tag = game || canEdit ? "button" : "article";
  const attrs = game
    ? `type="button" data-jump-game="${escapeHtml(game.id)}"`
    : canEdit
      ? `type="button" data-edit-manual-event="${escapeHtml(event.id)}"`
      : "";
  return `
    <${tag} class="timeline-item ${game ? "is-jumpable" : canEdit ? "is-editable" : "is-static"}" ${attrs}>
      ${voteBadge(event.rating)}
      <div>
        <strong>${game ? escapeHtml(t("matchAt", { time: formatTime(game.time) })) : escapeHtml(gameTimeForEvent(event))}</strong>
        <p>${escapeHtml(event.text || t("noComment"))}</p>
      </div>
    </${tag}>`;
}

function openManualRecordEditor(note, event) {
  activeView = "players";
  addingRecord = true;
  selectedNoteId = note.id;
  manualRecordVote = event.rating || 0;
  manualRecordDraft = {
    gameName: note.gameName || "",
    tagLine: cleanText(note.tagLine).toUpperCase(),
    text: event.text || ""
  };
  manualRecordEditing = {
    noteId: note.id,
    eventId: event.id || "",
    gameId: event.gameId || ""
  };
  render();
}

function jumpToGameFromEvent(gameId, note) {
  const game = state.games.find((item) => item.id === gameId);
  if (!game) return;
  selectedGameId = game.id;
  const player = game.players.find((item) => noteMatchesPlayer(note, item, game.players));
  selectedPlayerKey = player ? playerKey(player) : "";
  selectedVote = 0;
  $("search").value = "";
  activeView = "games";
  showStatus(t("jumped"), 1600);
  render();
}

function render() {
  renderShell();
  if (activeView === "games") renderGames();
  else renderPlayerRecords();
  renderManualRecordModal();
  renderUpdateButton();
}

function renderUpdateButton() {
  const button = $("check-update");
  const label = button?.querySelector("span");
  const updateVersionTarget = $("update-version");
  const currentVersionTarget = $("app-version");
  if (currentVersionTarget) currentVersionTarget.textContent = appVersion ? `v${appVersion}` : "";
  if (!button || !label || !updateVersionTarget) return;

  const phase = updateUi.phase;
  button.hidden = !["ready", "installing"].includes(phase);
  if (button.hidden) return;

  button.classList.toggle("is-ready", phase === "ready");
  button.classList.toggle("is-busy", phase === "installing");
  button.disabled = phase === "installing";
  button.title = updateUi.info?.notes || "";

  if (phase === "ready") {
    label.textContent = t("updateRestart");
    updateVersionTarget.textContent = updateUi.info?.version ? `v${updateUi.info.version}` : t("updateReady");
  } else {
    label.textContent = t("updateRestarting");
    updateVersionTarget.textContent = t("updateWait");
  }
}

async function prepareUpdate() {
  if (["checking", "downloading", "installing", "ready"].includes(updateUi.phase)) return;
  updateUi = { phase: "checking", info: null, progress: 0, message: "" };
  renderUpdateButton();
  try {
    const info = await invoke("prepare_update");
    if (info) {
      updateUi.info = info;
      updateUi.phase = "ready";
      updateUi.progress = 100;
    } else {
      updateUi = { phase: "current", info: null, progress: 0, message: "" };
    }
  } catch (error) {
    updateUi = { phase: "error", info: null, progress: 0, message: String(error) };
  }
  renderUpdateButton();
}

async function installPreparedUpdate() {
  updateUi.phase = "installing";
  renderUpdateButton();
  try {
    await invoke("install_prepared_update");
  } catch (error) {
    updateUi.phase = "error";
    updateUi.message = String(error);
    renderUpdateButton();
  }
}

function openOverlay(mode) {
  invoke("show_overlay", { mode }).catch((err) => showStatus(t("openOverlayFailed", { error: err })));
}

function openAboutModal() {
  if ($("about-modal")) return;
  document.body.insertAdjacentHTML("beforeend", `
    <div class="manual-modal-backdrop about-modal-backdrop" id="about-modal" role="presentation">
      <section class="about-dialog" role="dialog" aria-modal="true" aria-labelledby="about-title">
        <div class="manual-dialog-head">
          <div>
            <h2 id="about-title">${escapeHtml(t("aboutTitle"))}</h2>
          </div>
          <button class="icon-button" id="close-about" type="button" aria-label="${escapeHtml(t("close"))}">×</button>
        </div>
        <div class="about-content">
          <h3>${escapeHtml(t("aboutLocalTitle"))}</h3>
          <p>${escapeHtml(t("aboutLocalBody"))}</p>
          <h3>${escapeHtml(t("aboutRiotTitle"))}</h3>
          <p>${escapeHtml(t("aboutRiotBody"))}</p>
          <p class="about-url">${escapeHtml(t("aboutFull"))}</p>
        </div>
      </section>
    </div>
  `);
  $("close-about")?.focus();
}

function closeAboutModal() {
  $("about-modal")?.remove();
}

async function updateSettingsFromControls() {
  const settings = {
    postgameOverlayEnabled: $("setting-postgame").checked,
    matchNotificationEnabled: $("setting-notification").checked,
    gameBarEnabled: $("setting-gamebar").checked,
    locale: i18n.getLocale()
  };
  try {
    state = await invoke("update_settings", { settings });
    render();
  } catch (err) {
    showStatus(t("settingsSaveFailed", { error: err }), 2400);
    render();
  }
}

async function refresh() {
  try {
    state = await invoke("refresh_snapshot");
    render();
  } catch (err) {
    showStatus(t("refreshFailed", { error: err }));
  }
}

async function boot() {
  await loadChampionAssets();
  appVersion = await invoke("get_app_version").catch(() => "");
  distributionChannel = await invoke("get_distribution_channel").catch(() => "direct");
  state = await invoke("get_app_state");
  if (state.settings?.locale !== i18n.getLocale()) {
    const settings = {
      postgameOverlayEnabled: state.settings?.postgameOverlayEnabled === true,
      matchNotificationEnabled: state.settings?.matchNotificationEnabled !== false,
      gameBarEnabled: state.settings?.gameBarEnabled !== false,
      locale: i18n.getLocale()
    };
    state = await invoke("update_settings", { settings }).catch(() => state);
  }
  render();
  window.setTimeout(prepareUpdate, 1800);
  tauriEvent?.listen("update-progress", (event) => {
    const payload = event.payload || {};
    updateUi.phase = payload.stage || updateUi.phase;
    updateUi.progress = Number(payload.percentage || updateUi.progress || 0);
    renderUpdateButton();
  });
  tauriEvent?.listen("state-changed", (event) => {
    state = event.payload;
    renderOrDefer();
  });
  tauriEvent?.listen("navigate-game", (event) => {
    const gameId = event.payload?.gameId || "";
    activeView = "games";
    addingRecord = false;
    selectedGameId = gameId;
    selectedPlayerKey = "";
    selectedVote = 0;
    $("search").value = "";
    render();
  });
}

document.querySelectorAll("[data-view]").forEach((button) => {
  button.addEventListener("click", () => {
    closeSettingsPanel();
    activeView = button.dataset.view;
    if (activeView !== "players") addingRecord = false;
    selectedPlayerKey = "";
    selectedVote = 0;
    render();
  });
});

document.addEventListener("focusout", flushDeferredRender, true);

$("add-record")?.addEventListener("click", () => {
  activeView = "players";
  addingRecord = true;
  selectedPlayerKey = "";
  selectedVote = 0;
  manualRecordVote = 0;
  manualRecordDraft = { gameName: "", tagLine: "", text: "" };
  manualRecordEditing = null;
  render();
});

$("check-update")?.addEventListener("click", () => {
  if (updateUi.phase === "ready") installPreparedUpdate();
  else prepareUpdate();
});

$("about-link")?.addEventListener("click", openAboutModal);

$("setting-language")?.addEventListener("change", (event) => {
  i18n.setLocale(event.target.value);
  void updateSettingsFromControls();
});

window.addEventListener("xiaobenben-locale-changed", () => {
  closeAboutModal();
  if (isMockRuntime) state = mockState();
  render();
});

document.addEventListener("click", (event) => {
  if (event.target?.id === "close-about" || event.target?.id === "about-modal") {
    closeAboutModal();
  }
});

["setting-postgame", "setting-notification", "setting-gamebar"].forEach((id) => {
  $(id)?.addEventListener("change", updateSettingsFromControls);
});

document.querySelectorAll("[data-drag-window]").forEach((region) => {
  region.addEventListener("mousedown", (event) => {
    if (event.button !== 0 || event.target.closest("button, input, textarea, select, a")) return;
    invoke("start_drag_main").catch(() => {});
  });
});

document.querySelectorAll("[data-window-action]").forEach((button) => {
  button.addEventListener("click", () => {
    invoke("window_action", { action: button.dataset.windowAction }).catch((err) => {
      showStatus(t("windowFailed", { error: err }), 2400);
    });
  });
});

$("search").addEventListener("input", render);

i18n.applyStatic();
boot().catch((err) => {
  showStatus(t("bootFailed", { error: err }));
});

function mockPlayers() {
  const pack = window.XBB_MOCK_DATA.get(i18n.getLocale());
  return [
    ["10001", "ally", "Aatrox", "588"],
    ["10002", "ally", "Talon", "539"],
    ["10003", "ally", "Mordekaiser", "29"],
    ["10004", "ally", "Ashe", "25"],
    ["10005", "enemy", "Riven", "7"],
    ["10006", "enemy", "Alistar", "4"],
    ["10007", "enemy", "Katarina", "8"],
    ["10008", "enemy", "Zed", "9"],
    ["10009", "enemy", "Yasuo", "10"]
  ].map(([tagLine, team, champion, profileIconId], index) => {
    const gameName = pack.names[index];
    return {
      gameName,
      tagLine,
      displayName: `${gameName}#${tagLine}`,
      team,
      champion,
      profileIconId,
      source: "Mock"
    };
  });
}

function mockState() {
  const pack = window.XBB_MOCK_DATA.get(i18n.getLocale());
  const players = mockPlayers();
  const now = Date.now();
  const gameOrders = [
    players,
    [players[0], players[4], players[6], players[7], players[8], players[1], players[2], players[3], players[5]],
    [players[0], players[1], players[4], players[3], players[7], players[2], players[5], players[6], players[8]],
    [players[0], players[6], players[2], players[8], players[3], players[4], players[1], players[5], players[7]],
    [players[0], players[3], players[1], players[5], players[8], players[4], players[2], players[6], players[7]]
  ];
  const games = Array.from({ length: 10 }, (_, index) => ({
    id: `mock-game-${index + 1}`,
    time: `${now - index * 86400000}`,
    source: "Mock",
    phase: index === 0 ? "InProgress" : "Finished",
    players: gameOrders[index % gameOrders.length]
  }));
  const primaryHistory = pack.comments.map(([rating, text], index) => ({
    id: `e-whale-${index + 1}`,
    gameId: games[index].id,
    time: `${Number(games[index].time) + 600000}`,
    rating,
    label: t(rating > 0 ? "voteUp" : "voteDown"),
    text,
    player: players[0].displayName,
    source: t("sourceGame")
  }));
  const [primaryRating, primaryText] = pack.comments[0];
  const notes = [{
    id: "note-1",
    gameName: players[0].gameName,
    tagLine: players[0].tagLine,
    rating: primaryRating,
    label: t(primaryRating > 0 ? "voteUp" : "voteDown"),
    text: primaryText,
    history: primaryHistory,
    updatedAt: primaryHistory[0].time
  }];
  [4, 1, 6, 8].forEach((playerIndex, sampleIndex) => {
    const [rating, text] = pack.comments[sampleIndex + 1];
    const game = games[sampleIndex + 1];
    notes.push({
      id: `note-${sampleIndex + 2}`,
      gameName: players[playerIndex].gameName,
      tagLine: players[playerIndex].tagLine,
      rating,
      label: t(rating > 0 ? "voteUp" : "voteDown"),
      text,
      history: [{
        id: `e-sample-${sampleIndex + 1}`,
        gameId: game.id,
        time: `${Number(game.time) + 600000}`,
        rating,
        label: t(rating > 0 ? "voteUp" : "voteDown"),
        text,
        player: players[playerIndex].displayName,
        source: t("sourceGame")
      }],
      updatedAt: `${Number(game.time) + 600000}`
    });
  });
  return {
    notes,
    games,
    players,
    matches: [],
    currentGameId: "mock-game-1",
    status: "",
    hotkey: "F7",
    settings: {
      postgameOverlayEnabled: false,
      matchNotificationEnabled: true,
      gameBarEnabled: true,
      locale: i18n.getLocale()
    }
  };
}

function mockInvoke(command, args = {}) {
  if (!state.games.length) state = mockState();
  if (command === "get_app_state" || command === "refresh_snapshot") {
    return Promise.resolve(mockState());
  }
  if (command === "save_rating") {
    const input = args.input;
    const now = `${Date.now()}`;
    let note = state.notes.find((item) => item.id === input.noteId)
      || state.notes.find((item) => item.gameName === input.gameName && item.tagLine === input.tagLine);
    if (!note) {
      note = {
        id: `note-${Date.now()}`,
        gameName: input.gameName,
        tagLine: input.tagLine,
        rating: input.rating,
        label: voteText(input.rating),
        text: input.text,
        history: []
      };
      state.notes.unshift(note);
    }
    note.rating = input.rating;
    note.label = voteText(input.rating);
    note.text = input.text;
    const existing = input.eventId
      ? note.history.find((event) => event.id === input.eventId)
      : input.gameId
        ? note.history.find((event) => event.gameId === input.gameId)
        : null;
    const event = { id: existing?.id || input.eventId || `event-${Date.now()}`, gameId: input.gameId, time: now, rating: input.rating, label: voteText(input.rating), text: input.text || existing?.text || "", player: `${input.gameName}#${input.tagLine}`, source: input.source || existing?.source || "" };
    if (existing) Object.assign(existing, event);
    else note.history.push(event);
    return Promise.resolve(state);
  }
  if (command === "clear_rating") {
    const input = args.input;
    const note = state.notes.find((item) => item.id === input.noteId)
      || state.notes.find((item) => item.gameName === input.gameName && item.tagLine === input.tagLine);
    if (note) {
      note.history = note.history.filter((event) => event.gameId !== input.gameId);
      const latest = [...note.history].sort((a, b) => String(b.time).localeCompare(String(a.time)))[0];
      if (latest) {
        note.rating = latest.rating;
        note.label = voteText(latest.rating);
        note.text = latest.text;
      } else {
        state.notes = state.notes.filter((item) => item !== note);
      }
    }
    return Promise.resolve(state);
  }
  if (command === "update_settings") {
    state.settings = args.settings;
    return Promise.resolve(state);
  }
  if (command === "get_app_version") return Promise.resolve("0.4.6");
  if (command === "get_distribution_channel") return Promise.resolve("direct");
  if (command === "prepare_update") return Promise.resolve(null);
  if (command === "install_prepared_update") return Promise.reject(new Error(t("browserNoUpdate")));
  return Promise.resolve();
}
