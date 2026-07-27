use base64::{engine::general_purpose, Engine as _};
use reqwest::blocking::Client;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    collections::{HashMap, HashSet},
    fs,
    path::{Path, PathBuf},
    process::Command,
    sync::{
        atomic::{AtomicBool, Ordering},
        Mutex, OnceLock,
    },
    thread,
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, TrayIconBuilder, TrayIconEvent},
    Emitter, Manager, PhysicalPosition, PhysicalSize, Position, Size,
};
use tauri_plugin_notification::NotificationExt;
use tauri_plugin_updater::UpdaterExt;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
use windows::{
    core::Interface,
    Services::Store::{StoreContext, StorePackageUpdateState},
    Win32::UI::Shell::IInitializeWithWindow,
    Win32::{
        Foundation::RPC_E_CHANGED_MODE,
        System::WinRT::{RoInitialize, RoUninitialize, RO_INIT_MULTITHREADED},
    },
};

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x08000000;

const DEFAULT_HOTKEY: &str = "F7";
const LEGACY_DEFAULT_HOTKEY: &str = "Ctrl+Shift+L";
const STORE_SCHEMA_VERSION: u32 = 8;

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
struct Player {
    display_name: String,
    game_name: String,
    tag_line: String,
    puuid: String,
    summoner_id: String,
    profile_icon_id: String,
    team: String,
    champion: String,
    source: String,
    is_bot: bool,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
struct RatingEvent {
    id: String,
    time: String,
    game_id: String,
    player: String,
    author_id: String,
    author_name: String,
    rating: i32,
    label: String,
    text: String,
    source: String,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
struct Note {
    id: String,
    game_name: String,
    tag_line: String,
    puuid: String,
    summoner_id: String,
    rating: i32,
    label: String,
    text: String,
    history: Vec<RatingEvent>,
    created_at: String,
    updated_at: String,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
struct GameRecord {
    id: String,
    time: String,
    source: String,
    phase: String,
    signature: String,
    players: Vec<Player>,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
struct StoreFile {
    schema_version: u32,
    owner_id: String,
    owner_name: String,
    hotkey: String,
    settings: UserSettings,
    notes: Vec<Note>,
    games: Vec<GameRecord>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
struct UserSettings {
    postgame_overlay_enabled: bool,
    match_notification_enabled: bool,
    game_bar_enabled: bool,
    locale: String,
}

impl Default for UserSettings {
    fn default() -> Self {
        Self {
            postgame_overlay_enabled: false,
            match_notification_enabled: true,
            game_bar_enabled: true,
            locale: "zh-CN".to_string(),
        }
    }
}

#[derive(Clone, Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
struct PlayerMatch {
    player: Player,
    note: Note,
    reason: String,
}

#[derive(Clone, Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
struct Snapshot {
    phase: String,
    game_id: String,
    players: Vec<Player>,
    source: String,
    status: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct UiState {
    notes: Vec<Note>,
    games: Vec<GameRecord>,
    players: Vec<Player>,
    matches: Vec<PlayerMatch>,
    current_game_id: String,
    status: String,
    store_path: String,
    hotkey: String,
    settings: UserSettings,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct OverlayState {
    mode: String,
    notes: Vec<Note>,
    players: Vec<Player>,
    matches: Vec<PlayerMatch>,
    game_id: String,
    status: String,
    hotkey: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct MatchToastState {
    count: usize,
    players: Vec<MatchToastPlayer>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct MatchToastPlayer {
    name: String,
    team: String,
    likes: usize,
    dislikes: usize,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RatingInput {
    note_id: Option<String>,
    event_id: Option<String>,
    game_id: Option<String>,
    game_name: String,
    tag_line: String,
    puuid: Option<String>,
    summoner_id: Option<String>,
    rating: i32,
    label: Option<String>,
    text: String,
    source: Option<String>,
    client_save_id: Option<u64>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ClearRatingInput {
    note_id: Option<String>,
    game_id: String,
    game_name: String,
    tag_line: String,
    puuid: Option<String>,
    summoner_id: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SettingsInput {
    postgame_overlay_enabled: bool,
    match_notification_enabled: bool,
    game_bar_enabled: bool,
    locale: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct UpdateInfo {
    current_version: String,
    version: String,
    notes: String,
    pub_date: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct UpdateProgress {
    stage: String,
    downloaded: u64,
    total: Option<u64>,
    percentage: Option<u8>,
}

struct PendingUpdate {
    update: tauri_plugin_updater::Update,
    bytes: Vec<u8>,
}

#[derive(Default)]
struct UpdateState {
    pending: Mutex<Option<PendingUpdate>>,
    preparing: AtomicBool,
    store_ready: AtomicBool,
}

struct AppState {
    store_path: PathBuf,
    store: Mutex<StoreFile>,
    snapshot: Mutex<Snapshot>,
    identity_players: Mutex<Vec<Player>>,
    last_roster_players: Mutex<Vec<Player>>,
    last_roster_signature: Mutex<String>,
    last_postgame_signature: Mutex<String>,
    pending_postgame_signature: Mutex<String>,
    last_toast_signature: Mutex<String>,
    last_game_id: Mutex<String>,
    current_hotkey: Mutex<String>,
    latest_rating_save: Mutex<HashMap<String, u64>>,
}

pub fn run() {
    let background_launch = std::env::args().any(|arg| arg == "--background");
    let test_notification = std::env::args().any(|arg| arg == "--test-notification");
    let state = AppState::load();
    tauri::Builder::default()
        .manage(state)
        .manage(UpdateState::default())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            if args.iter().any(|arg| arg == "--test-notification") {
                let _ = show_test_match_notification(app);
            } else if !args.iter().any(|arg| arg == "--background") {
                show_main_window(app);
            }
        }))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            get_app_state,
            get_app_version,
            get_distribution_channel,
            prepare_update,
            install_prepared_update,
            refresh_snapshot,
            save_rating,
            clear_rating,
            delete_note,
            update_settings,
            show_overlay,
            hide_overlay,
            start_drag_overlay,
            start_drag_main,
            window_action
        ])
        .setup(move |app| {
            let open_item = MenuItem::with_id(app, "open", "打开小本本", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "退出", true, None::<&str>)?;
            let tray_menu = Menu::with_items(app, &[&open_item, &quit_item])?;
            let mut tray = TrayIconBuilder::with_id("main-tray")
                .menu(&tray_menu)
                .tooltip("小本本")
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id().as_ref() {
                    "open" => show_main_window(app),
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if matches!(
                        event,
                        TrayIconEvent::DoubleClick {
                            button: MouseButton::Left,
                            ..
                        }
                    ) {
                        show_main_window(tray.app_handle());
                    }
                });
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.build(app)?;

            let app_handle = app.handle().clone();
            thread::spawn(move || loop {
                let _ = refresh_snapshot_inner(&app_handle, true);
                thread::sleep(Duration::from_secs(4));
            });
            if !background_launch {
                show_main_window(app.handle());
            }
            if test_notification {
                let _ = show_test_match_notification(app.handle());
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() == "main" {
                if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("failed to run xiaobenben tauri app");
}

fn show_main_window(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

impl AppState {
    fn load() -> Self {
        let store_path = default_store_path();
        let mut store = load_store(&store_path);
        let loaded_schema_version = store.schema_version;
        if store.schema_version == 0 {
            store.schema_version = STORE_SCHEMA_VERSION;
        }
        if store.owner_id.is_empty() {
            store.owner_id = format!("local-{}", now_stamp());
        }
        if store.owner_name.is_empty() {
            store.owner_name = std::env::var("USERNAME").unwrap_or_else(|_| "我".to_string());
        }
        if store.hotkey.is_empty()
            || (loaded_schema_version < 2
                && store.hotkey.eq_ignore_ascii_case(LEGACY_DEFAULT_HOTKEY))
            || (loaded_schema_version < 4 && store.hotkey.eq_ignore_ascii_case("F8"))
            || (loaded_schema_version < 6 && store.hotkey.eq_ignore_ascii_case("Ctrl+Alt+N"))
            || (loaded_schema_version < 7 && store.hotkey.eq_ignore_ascii_case("F6"))
        {
            store.hotkey = DEFAULT_HOTKEY.to_string();
        }
        if normalize_hotkey(&store.hotkey).is_err() {
            store.hotkey = DEFAULT_HOTKEY.to_string();
        }
        migrate_store(&mut store);
        store.schema_version = STORE_SCHEMA_VERSION;
        if let Ok(data) = serde_json::to_string_pretty(&store) {
            let _ = write_store_atomic(&store_path, &data);
        }
        let current_hotkey = store.hotkey.clone();
        Self {
            store_path,
            store: Mutex::new(store),
            snapshot: Mutex::new(Snapshot {
                players: mock_players(),
                source: "Mock".to_string(),
                status: "未检测到当前对局，正在显示 mock 数据用于界面预览。".to_string(),
                ..Default::default()
            }),
            identity_players: Mutex::new(Vec::new()),
            last_roster_players: Mutex::new(Vec::new()),
            last_roster_signature: Mutex::new(String::new()),
            last_postgame_signature: Mutex::new(String::new()),
            pending_postgame_signature: Mutex::new(String::new()),
            last_toast_signature: Mutex::new(String::new()),
            last_game_id: Mutex::new(String::new()),
            current_hotkey: Mutex::new(current_hotkey),
            latest_rating_save: Mutex::new(HashMap::new()),
        }
    }

    fn hotkey(&self) -> String {
        self.current_hotkey
            .lock()
            .map(|v| v.clone())
            .unwrap_or_else(|_| DEFAULT_HOTKEY.to_string())
    }

    fn save(&self) -> Result<(), String> {
        let store = self.store.lock().map_err(|_| "store lock failed")?;
        let data = serde_json::to_string_pretty(&*store).map_err(|e| e.to_string())?;
        write_store_atomic(&self.store_path, &data)
    }
}

#[tauri::command]
fn get_app_state(state: tauri::State<AppState>) -> Result<UiState, String> {
    Ok(make_ui_state(&state))
}

#[tauri::command]
fn get_app_version(app: tauri::AppHandle) -> String {
    app.package_info().version.to_string()
}

#[tauri::command]
fn get_distribution_channel() -> &'static str {
    distribution_channel()
}

fn distribution_channel() -> &'static str {
    option_env!("XIAOBENBEN_DISTRIBUTION").unwrap_or("direct")
}

#[tauri::command]
async fn prepare_update(
    app: tauri::AppHandle,
    state: tauri::State<'_, UpdateState>,
) -> Result<Option<UpdateInfo>, String> {
    if distribution_channel() == "store" {
        return tauri::async_runtime::spawn_blocking(move || prepare_store_update(app))
            .await
            .map_err(|error| error.to_string())?;
    }
    if let Some(pending) = state
        .pending
        .lock()
        .map_err(|_| "update state lock failed")?
        .as_ref()
    {
        return Ok(Some(update_info(&app, &pending.update)));
    }

    if state.preparing.swap(true, Ordering::AcqRel) {
        return Err("更新正在后台准备中".to_string());
    }

    let _ = app.emit(
        "update-progress",
        UpdateProgress {
            stage: "checking".to_string(),
            downloaded: 0,
            total: None,
            percentage: None,
        },
    );

    let result = async {
        let update = app
            .updater()
            .map_err(|error| error.to_string())?
            .check()
            .await
            .map_err(|error| error.to_string())?;

        let Some(update) = update else {
            let _ = app.emit(
                "update-progress",
                UpdateProgress {
                    stage: "current".to_string(),
                    downloaded: 0,
                    total: None,
                    percentage: None,
                },
            );
            return Ok(None);
        };

        let info = update_info(&app, &update);
        let mut downloaded = 0_u64;
        let progress_app = app.clone();
        let bytes = update
            .download(
                move |chunk_length, content_length| {
                    downloaded += chunk_length as u64;
                    let percentage = content_length
                        .filter(|total| *total > 0)
                        .map(|total| ((downloaded.saturating_mul(100) / total).min(100)) as u8);
                    let _ = progress_app.emit(
                        "update-progress",
                        UpdateProgress {
                            stage: "downloading".to_string(),
                            downloaded,
                            total: content_length,
                            percentage,
                        },
                    );
                },
                || {},
            )
            .await
            .map_err(|error| error.to_string())?;

        *state
            .pending
            .lock()
            .map_err(|_| "update state lock failed")? = Some(PendingUpdate { update, bytes });
        let _ = app.emit(
            "update-progress",
            UpdateProgress {
                stage: "ready".to_string(),
                downloaded: 0,
                total: None,
                percentage: Some(100),
            },
        );
        Ok(Some(info))
    }
    .await;

    state.preparing.store(false, Ordering::Release);
    result
}

fn update_info(app: &tauri::AppHandle, update: &tauri_plugin_updater::Update) -> UpdateInfo {
    UpdateInfo {
        current_version: app.package_info().version.to_string(),
        version: update.version.clone(),
        notes: update.body.clone().unwrap_or_default(),
        pub_date: update.date.map(|date| date.to_string()).unwrap_or_default(),
    }
}

#[tauri::command]
async fn install_prepared_update(
    app: tauri::AppHandle,
    state: tauri::State<'_, UpdateState>,
) -> Result<(), String> {
    if distribution_channel() == "store" {
        return tauri::async_runtime::spawn_blocking(move || install_store_update(app))
            .await
            .map_err(|error| error.to_string())?;
    }
    let pending = state
        .pending
        .lock()
        .map_err(|_| "update state lock failed")?
        .take()
        .ok_or_else(|| "更新还没有准备完成".to_string())?;

    let _ = app.emit(
        "update-progress",
        UpdateProgress {
            stage: "installing".to_string(),
            downloaded: 0,
            total: None,
            percentage: Some(100),
        },
    );
    pending
        .update
        .install(pending.bytes)
        .map_err(|error| error.to_string())
}

#[cfg(windows)]
struct WinRtApartment {
    initialized: bool,
}

#[cfg(windows)]
impl WinRtApartment {
    fn initialize() -> Result<Self, String> {
        match unsafe { RoInitialize(RO_INIT_MULTITHREADED) } {
            Ok(()) => Ok(Self { initialized: true }),
            Err(error) if error.code() == RPC_E_CHANGED_MODE => Ok(Self { initialized: false }),
            Err(error) => Err(error.to_string()),
        }
    }
}

#[cfg(windows)]
impl Drop for WinRtApartment {
    fn drop(&mut self) {
        if self.initialized {
            unsafe { RoUninitialize() };
        }
    }
}

#[cfg(windows)]
fn store_context(app: &tauri::AppHandle) -> Result<StoreContext, String> {
    let context = StoreContext::GetDefault().map_err(|error| error.to_string())?;
    if let Some(window) = app.get_webview_window("main") {
        let hwnd = window.hwnd().map_err(|error| error.to_string())?;
        let initializer: IInitializeWithWindow =
            context.cast().map_err(|error| error.to_string())?;
        // Store consent UI is only allowed after the user clicks the update button.
        unsafe { initializer.Initialize(hwnd) }.map_err(|error| error.to_string())?;
    }
    Ok(context)
}

#[cfg(windows)]
fn store_update_info(app: &tauri::AppHandle) -> UpdateInfo {
    UpdateInfo {
        current_version: app.package_info().version.to_string(),
        version: String::new(),
        notes: String::new(),
        pub_date: String::new(),
    }
}

#[cfg(windows)]
fn ensure_store_update_completed(state: StorePackageUpdateState) -> Result<(), String> {
    if state == StorePackageUpdateState::Completed {
        return Ok(());
    }
    let message = if state == StorePackageUpdateState::Canceled {
        "Microsoft Store 更新已取消"
    } else if state == StorePackageUpdateState::ErrorLowBattery {
        "电量过低，Microsoft Store 暂时无法安装更新"
    } else if state == StorePackageUpdateState::ErrorWiFiRecommended {
        "Microsoft Store 建议连接 Wi-Fi 后更新"
    } else if state == StorePackageUpdateState::ErrorWiFiRequired {
        "Microsoft Store 需要连接 Wi-Fi 才能更新"
    } else {
        "Microsoft Store 更新失败"
    };
    Err(message.to_string())
}

#[cfg(windows)]
fn prepare_store_update(app: tauri::AppHandle) -> Result<Option<UpdateInfo>, String> {
    let _apartment = WinRtApartment::initialize()?;
    let state = app.state::<UpdateState>();
    if state.store_ready.load(Ordering::Acquire) {
        return Ok(Some(store_update_info(&app)));
    }
    if state.preparing.swap(true, Ordering::AcqRel) {
        return Err("更新正在后台准备中".to_string());
    }

    let _ = app.emit(
        "update-progress",
        UpdateProgress {
            stage: "checking".to_string(),
            downloaded: 0,
            total: None,
            percentage: None,
        },
    );

    let result = (|| {
        let context = store_context(&app)?;
        let updates = context
            .GetAppAndOptionalStorePackageUpdatesAsync()
            .map_err(|error| error.to_string())?
            .get()
            .map_err(|error| error.to_string())?;

        if updates.Size().map_err(|error| error.to_string())? == 0 {
            state.store_ready.store(false, Ordering::Release);
            let _ = app.emit(
                "update-progress",
                UpdateProgress {
                    stage: "current".to_string(),
                    downloaded: 0,
                    total: None,
                    percentage: None,
                },
            );
            return Ok(None);
        }

        // Never show a Store consent dialog during the automatic background check.
        if context
            .CanSilentlyDownloadStorePackageUpdates()
            .unwrap_or(false)
        {
            let _ = app.emit(
                "update-progress",
                UpdateProgress {
                    stage: "downloading".to_string(),
                    downloaded: 0,
                    total: None,
                    percentage: None,
                },
            );
            let download_result = context
                .TrySilentDownloadStorePackageUpdatesAsync(&updates)
                .map_err(|error| error.to_string())?
                .get()
                .map_err(|error| error.to_string())?;
            ensure_store_update_completed(
                download_result
                    .OverallState()
                    .map_err(|error| error.to_string())?,
            )?;
        }

        state.store_ready.store(true, Ordering::Release);
        let _ = app.emit(
            "update-progress",
            UpdateProgress {
                stage: "ready".to_string(),
                downloaded: 0,
                total: None,
                percentage: Some(100),
            },
        );
        Ok(Some(store_update_info(&app)))
    })();

    state.preparing.store(false, Ordering::Release);
    result
}

#[cfg(not(windows))]
fn prepare_store_update(_app: tauri::AppHandle) -> Result<Option<UpdateInfo>, String> {
    Err("Microsoft Store updates are only available on Windows.".to_string())
}

#[cfg(windows)]
fn install_store_update(app: tauri::AppHandle) -> Result<(), String> {
    let _apartment = WinRtApartment::initialize()?;
    let state = app.state::<UpdateState>();
    if !state.store_ready.load(Ordering::Acquire) {
        return Err("更新还没有准备完成".to_string());
    }

    let _ = app.emit(
        "update-progress",
        UpdateProgress {
            stage: "installing".to_string(),
            downloaded: 0,
            total: None,
            percentage: Some(100),
        },
    );

    let context = store_context(&app)?;
    let updates = context
        .GetAppAndOptionalStorePackageUpdatesAsync()
        .map_err(|error| error.to_string())?
        .get()
        .map_err(|error| error.to_string())?;
    if updates.Size().map_err(|error| error.to_string())? == 0 {
        state.store_ready.store(false, Ordering::Release);
        app.restart();
    }

    let install_result = if context
        .CanSilentlyDownloadStorePackageUpdates()
        .unwrap_or(false)
    {
        context
            .TrySilentDownloadAndInstallStorePackageUpdatesAsync(&updates)
            .map_err(|error| error.to_string())?
            .get()
            .map_err(|error| error.to_string())?
    } else {
        // This branch runs only after the user explicitly clicks "restart and update".
        context
            .RequestDownloadAndInstallStorePackageUpdatesAsync(&updates)
            .map_err(|error| error.to_string())?
            .get()
            .map_err(|error| error.to_string())?
    };
    ensure_store_update_completed(
        install_result
            .OverallState()
            .map_err(|error| error.to_string())?,
    )?;
    state.store_ready.store(false, Ordering::Release);
    app.restart();
}

#[cfg(not(windows))]
fn install_store_update(_app: tauri::AppHandle) -> Result<(), String> {
    Err("Microsoft Store updates are only available on Windows.".to_string())
}

#[tauri::command]
fn refresh_snapshot(app: tauri::AppHandle) -> Result<UiState, String> {
    refresh_snapshot_inner(&app, false)?;
    let state = app.state::<AppState>();
    Ok(make_ui_state(&state))
}

#[tauri::command]
fn save_rating(
    app: tauri::AppHandle,
    state: tauri::State<AppState>,
    input: RatingInput,
) -> Result<UiState, String> {
    let mut store = state.store.lock().map_err(|_| "store lock failed")?;
    let now = now_string();
    let game_name = clean(&input.game_name);
    if game_name.is_empty() {
        return Err("游戏名不能为空".to_string());
    }
    let tag_line = normalize_tag(&input.tag_line);
    let has_stable_id = input
        .puuid
        .as_deref()
        .map(|v| !v.is_empty())
        .unwrap_or(false)
        || input
            .summoner_id
            .as_deref()
            .map(|v| !v.is_empty())
            .unwrap_or(false);
    if !has_stable_id && tag_line.is_empty() {
        return Err("该玩家尚未公开 Riot ID，暂时无法可靠记录".to_string());
    }
    if !has_stable_id && !tag_line.is_empty() && !valid_tag(&tag_line) {
        return Err("5 位 ID 需要填写 5 位字母或数字".to_string());
    }
    let note_id = input.note_id.unwrap_or_default();
    let rating = normalize_vote(input.rating);
    if rating == 0 {
        return Err("请选择夯或拉".to_string());
    }
    let game_id = input.game_id.unwrap_or_default();
    if let Some(client_save_id) = input.client_save_id {
        let request_key = rating_request_key(
            &game_id,
            note_id.as_str(),
            game_name.as_str(),
            tag_line.as_str(),
            input.puuid.as_deref().unwrap_or_default(),
            input.summoner_id.as_deref().unwrap_or_default(),
        );
        let mut latest = state
            .latest_rating_save
            .lock()
            .map_err(|_| "rating save lock failed")?;
        if latest
            .get(&request_key)
            .map(|seen| client_save_id < *seen)
            .unwrap_or(false)
        {
            drop(latest);
            drop(store);
            return Ok(make_ui_state(&state));
        }
        latest.insert(request_key, client_save_id);
    }
    let label = input
        .label
        .map(|v| clean(&v))
        .filter(|v| !v.is_empty())
        .unwrap_or_else(|| vote_label(rating).to_string());
    let text = clean(&input.text);
    let event = RatingEvent {
        id: input
            .event_id
            .filter(|v| !clean(v).is_empty())
            .unwrap_or_else(|| format!("event-{}", now_stamp())),
        time: now.clone(),
        game_id: game_id.clone(),
        player: display_name(&game_name, &tag_line),
        author_id: store.owner_id.clone(),
        author_name: store.owner_name.clone(),
        rating,
        label: label.clone(),
        text: text.clone(),
        source: input.source.unwrap_or_else(|| "手动评分".to_string()),
    };
    let index = find_note_index(
        &store.notes,
        note_id.as_str(),
        game_name.as_str(),
        tag_line.as_str(),
        input.puuid.as_deref().unwrap_or_default(),
        input.summoner_id.as_deref().unwrap_or_default(),
    );
    if let Some(i) = index {
        let note = &mut store.notes[i];
        note.game_name = game_name;
        note.tag_line = tag_line;
        if let Some(v) = input.puuid {
            if !v.is_empty() {
                note.puuid = v;
            }
        }
        if let Some(v) = input.summoner_id {
            if !v.is_empty() {
                note.summoner_id = v;
            }
        }
        note.rating = rating;
        note.label = label;
        note.text = text;
        note.updated_at = now;
        upsert_rating_event(&mut note.history, event);
    } else {
        store.notes.push(Note {
            id: format!("note-{}", now_stamp()),
            game_name,
            tag_line,
            puuid: input.puuid.unwrap_or_default(),
            summoner_id: input.summoner_id.unwrap_or_default(),
            rating,
            label,
            text,
            history: vec![event],
            created_at: now.clone(),
            updated_at: now,
        });
    }
    drop(store);
    state.save()?;
    let ui = make_ui_state(&state);
    let _ = app.emit("state-changed", ui.clone());
    Ok(ui)
}

#[tauri::command]
fn clear_rating(
    app: tauri::AppHandle,
    state: tauri::State<AppState>,
    input: ClearRatingInput,
) -> Result<UiState, String> {
    if input.game_id.is_empty() {
        return Err("缺少对局 ID".to_string());
    }
    let mut store = state.store.lock().map_err(|_| "store lock failed")?;
    let game_name = clean(&input.game_name);
    let tag_line = normalize_tag(&input.tag_line);
    let note_id = input.note_id.unwrap_or_default();
    let Some(index) = find_note_index(
        &store.notes,
        note_id.as_str(),
        game_name.as_str(),
        tag_line.as_str(),
        input.puuid.as_deref().unwrap_or_default(),
        input.summoner_id.as_deref().unwrap_or_default(),
    ) else {
        drop(store);
        return Ok(make_ui_state(&state));
    };

    let mut remove_note = false;
    {
        let note = &mut store.notes[index];
        note.history.retain(|event| event.game_id != input.game_id);
        if let Some(latest) = latest_history_event(&note.history) {
            note.rating = latest.rating;
            note.label = latest.label.clone();
            note.text = latest.text.clone();
            note.updated_at = latest.time.clone();
        } else {
            remove_note = true;
        }
    }
    if remove_note {
        store.notes.remove(index);
    }
    drop(store);
    state.save()?;
    let ui = make_ui_state(&state);
    let _ = app.emit("state-changed", ui.clone());
    Ok(ui)
}

#[tauri::command]
fn delete_note(state: tauri::State<AppState>, note_id: String) -> Result<UiState, String> {
    let mut store = state.store.lock().map_err(|_| "store lock failed")?;
    store.notes.retain(|note| note.id != note_id);
    drop(store);
    state.save()?;
    Ok(make_ui_state(&state))
}

#[tauri::command]
fn update_settings(
    app: tauri::AppHandle,
    state: tauri::State<AppState>,
    settings: SettingsInput,
) -> Result<UiState, String> {
    {
        let mut store = state.store.lock().map_err(|_| "store lock failed")?;
        store.settings = UserSettings {
            postgame_overlay_enabled: settings.postgame_overlay_enabled,
            match_notification_enabled: settings.match_notification_enabled,
            game_bar_enabled: settings.game_bar_enabled,
            locale: normalize_locale(&settings.locale).to_string(),
        };
    }
    state.save()?;
    if settings.game_bar_enabled {
        let _ = refresh_snapshot_inner(&app, false);
    } else {
        let _ = write_gamebar_empty_state("Game Bar 小组件已关闭，可在桌面端设置中重新开启。");
    }
    let ui = make_ui_state(&state);
    let _ = app.emit("state-changed", ui.clone());
    Ok(ui)
}

#[tauri::command]
fn show_overlay(app: tauri::AppHandle, mode: String) -> Result<(), String> {
    if mode != "postgame" {
        return Ok(());
    }
    show_overlay_inner(&app, "postgame")
}

#[tauri::command]
fn hide_overlay(app: tauri::AppHandle) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("overlay") {
        win.hide().map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn start_drag_overlay(app: tauri::AppHandle) -> Result<(), String> {
    let win = app
        .get_webview_window("overlay")
        .ok_or_else(|| "overlay window not found".to_string())?;
    win.start_dragging().map_err(|e| e.to_string())
}

#[tauri::command]
fn start_drag_main(app: tauri::AppHandle) -> Result<(), String> {
    let win = app
        .get_webview_window("main")
        .ok_or_else(|| "main window not found".to_string())?;
    win.start_dragging().map_err(|e| e.to_string())
}

#[tauri::command]
fn window_action(app: tauri::AppHandle, action: String) -> Result<(), String> {
    let win = app
        .get_webview_window("main")
        .ok_or_else(|| "main window not found".to_string())?;
    match action.as_str() {
        "minimize" => win.minimize().map_err(|e| e.to_string())?,
        "maximize" => {
            if win.is_maximized().map_err(|e| e.to_string())? {
                win.unmaximize().map_err(|e| e.to_string())?;
            } else {
                win.maximize().map_err(|e| e.to_string())?;
            }
        }
        "close" => win.hide().map_err(|e| e.to_string())?,
        _ => return Err("unknown window action".to_string()),
    }
    Ok(())
}

fn make_ui_state(state: &tauri::State<AppState>) -> UiState {
    let store = state.store.lock().unwrap();
    let snapshot = state.snapshot.lock().unwrap();
    let matches = match_notes(&store.notes, &snapshot.players);
    UiState {
        notes: sorted_notes(&store.notes),
        games: sorted_games(&store.games),
        players: snapshot.players.clone(),
        matches,
        current_game_id: snapshot.game_id.clone(),
        status: snapshot.status.clone(),
        store_path: state.store_path.display().to_string(),
        hotkey: state.hotkey(),
        settings: store.settings.clone(),
    }
}

fn make_overlay_state(app: &tauri::AppHandle, mode: &str) -> OverlayState {
    let state = app.state::<AppState>();
    let store = state.store.lock().unwrap();
    let snapshot = state.snapshot.lock().unwrap();
    let last_roster_players = state.last_roster_players.lock().unwrap();
    let using_mock_players =
        snapshot.players.is_empty() && !(mode == "postgame" && !last_roster_players.is_empty());
    let players = if mode == "postgame" && !last_roster_players.is_empty() {
        last_roster_players.clone()
    } else if using_mock_players {
        mock_players()
    } else {
        snapshot.players.clone()
    };
    let notes = if mode == "loading" && using_mock_players {
        mock_loading_notes()
    } else {
        sorted_notes(&store.notes)
    };
    let matches = match_notes(&notes, &players);
    OverlayState {
        mode: mode.to_string(),
        notes,
        matches,
        players,
        game_id: if mode == "postgame" {
            state
                .last_game_id
                .lock()
                .map(|v| v.clone())
                .unwrap_or_default()
        } else if snapshot.game_id.is_empty() && mode != "loading" {
            state
                .last_game_id
                .lock()
                .map(|v| v.clone())
                .unwrap_or_default()
        } else {
            snapshot.game_id.clone()
        },
        status: snapshot.status.clone(),
        hotkey: state.hotkey(),
    }
}

fn show_overlay_inner(app: &tauri::AppHandle, mode: &str) -> Result<(), String> {
    let win = app
        .get_webview_window("overlay")
        .ok_or_else(|| "overlay window not found".to_string())?;
    let monitor_size = app
        .primary_monitor()
        .map_err(|e| e.to_string())?
        .map(|m| *m.size())
        .unwrap_or_else(|| PhysicalSize::new(1920, 1080));
    let (w, h, x, y) = match mode {
        "loading" => {
            let w = monitor_size.width.min(1360);
            let h = monitor_size.height.min(820);
            let x = ((monitor_size.width - w) / 2) as i32;
            let y = ((monitor_size.height - h) / 2) as i32;
            (w, h, x, y)
        }
        "postgame" => {
            let margin = 24;
            let available_w = monitor_size.width.saturating_sub(margin * 2).max(760);
            let available_h = monitor_size.height.saturating_sub(margin * 2).max(560);
            let w = 1120.min(available_w);
            let h = 820.min(available_h);
            let x = ((monitor_size.width.saturating_sub(w)) / 2) as i32;
            let y = (monitor_size.height.saturating_sub(h + margin)) as i32;
            (w, h, x, y)
        }
        _ => {
            let margin = 24;
            let available_w = monitor_size.width.saturating_sub(margin * 2).max(760);
            let available_h = monitor_size.height.saturating_sub(margin * 2).max(560);
            let w = 1120.min(available_w);
            let h = 820.min(available_h);
            let x = (monitor_size.width.saturating_sub(w + margin)) as i32;
            let y = ((monitor_size.height.saturating_sub(h)) / 2) as i32;
            (w, h, x, y)
        }
    };
    win.set_size(Size::Physical(PhysicalSize::new(w, h)))
        .map_err(|e| e.to_string())?;
    win.set_position(Position::Physical(PhysicalPosition::new(x, y)))
        .map_err(|e| e.to_string())?;
    win.set_always_on_top(true).map_err(|e| e.to_string())?;
    win.emit("overlay-state", make_overlay_state(app, mode))
        .map_err(|e| e.to_string())?;
    win.show().map_err(|e| e.to_string())?;
    Ok(())
}

fn show_match_notification(
    app: &tauri::AppHandle,
    toast_state: MatchToastState,
    locale: &str,
) -> Result<(), String> {
    let (title, body) = match_notification_text(&toast_state, locale);
    app.notification()
        .builder()
        .title(title)
        .body(body)
        .show()
        .map_err(|e| e.to_string())
}

fn show_test_match_notification(app: &tauri::AppHandle) -> Result<(), String> {
    show_match_notification(
        app,
        MatchToastState {
            count: 2,
            players: vec![
                MatchToastPlayer {
                    name: "示例玩家甲#10001".to_string(),
                    team: "敌方".to_string(),
                    likes: 5,
                    dislikes: 5,
                },
                MatchToastPlayer {
                    name: "示例玩家戊#10005".to_string(),
                    team: "敌方".to_string(),
                    likes: 0,
                    dislikes: 1,
                },
            ],
        },
        "zh-CN",
    )
}

fn refresh_snapshot_inner(app: &tauri::AppHandle, auto_show: bool) -> Result<(), String> {
    let mut snapshot = read_current_snapshot();
    let state = app.state::<AppState>();
    if !snapshot.players.is_empty() && snapshot.source != "Mock" {
        if snapshot.players.iter().any(has_identity) {
            let cached = state
                .identity_players
                .lock()
                .map_err(|_| "identity lock failed")?
                .clone();
            *state
                .identity_players
                .lock()
                .map_err(|_| "identity lock failed")? =
                merge_identity_cache(cached, &snapshot.players);
        }
    }
    let recordable = is_recordable_snapshot(&snapshot);
    let game_bar_enabled = state
        .store
        .lock()
        .map_err(|_| "store lock failed")?
        .settings
        .game_bar_enabled;
    if recordable {
        remember_snapshot_game(&state, &mut snapshot)?;
        let (matches, games) = {
            let store = state.store.lock().map_err(|_| "store lock failed")?;
            (
                match_notes(&store.notes, &snapshot.players),
                store.games.clone(),
            )
        };
        if game_bar_enabled {
            let _ = write_gamebar_state(&snapshot, &matches, &games);
        }
    } else if game_bar_enabled && snapshot.source != "Mock" {
        let status = if snapshot_has_bots(&snapshot) {
            "检测到人机对局，本局不会记录。"
        } else {
            "等待当前对局名单..."
        };
        let _ = write_gamebar_empty_state(status);
    }
    let mut previous = state.snapshot.lock().unwrap();
    let previous_was_recordable = is_recordable_snapshot(&previous);
    *previous = snapshot.clone();
    drop(previous);

    if auto_show && previous_was_recordable && !recordable {
        let sig = {
            let last = state.last_roster_signature.lock().unwrap();
            last.clone()
        };
        if !sig.is_empty() {
            let postgame_enabled = state
                .store
                .lock()
                .map(|store| store.settings.postgame_overlay_enabled)
                .unwrap_or(true);
            let last_postgame = state
                .last_postgame_signature
                .lock()
                .map_err(|_| "postgame lock failed")?;
            if should_queue_postgame(postgame_enabled, &sig, &last_postgame) {
                *state
                    .pending_postgame_signature
                    .lock()
                    .map_err(|_| "pending postgame lock failed")? = sig;
            }
        }
    }

    if auto_show && !recordable {
        let postgame_enabled = state
            .store
            .lock()
            .map(|store| store.settings.postgame_overlay_enabled)
            .unwrap_or(false);
        let pending_sig = state
            .pending_postgame_signature
            .lock()
            .map_err(|_| "pending postgame lock failed")?
            .clone();
        let last_postgame = state
            .last_postgame_signature
            .lock()
            .map_err(|_| "postgame lock failed")?
            .clone();
        let foreground_fullscreen = is_foreground_fullscreen();
        if should_show_pending_postgame(
            postgame_enabled,
            foreground_fullscreen,
            &pending_sig,
            &last_postgame,
        ) && show_overlay_inner(app, "postgame").is_ok()
        {
            *state
                .last_postgame_signature
                .lock()
                .map_err(|_| "postgame lock failed")? = pending_sig;
            state
                .pending_postgame_signature
                .lock()
                .map_err(|_| "pending postgame lock failed")?
                .clear();
        } else if !postgame_enabled {
            state
                .pending_postgame_signature
                .lock()
                .map_err(|_| "pending postgame lock failed")?
                .clear();
        }
    }

    if auto_show && recordable {
        let store = state.store.lock().map_err(|_| "store lock failed")?;
        let notification_enabled = store.settings.match_notification_enabled;
        let notification_locale = store.settings.locale.clone();
        let matches = match_notes(&store.notes, &snapshot.players);
        drop(store);
        if notification_enabled && should_show_match_toast(&snapshot, &matches) {
            let signature = match_toast_signature(&snapshot);
            let mut last = state
                .last_toast_signature
                .lock()
                .map_err(|_| "toast lock failed")?;
            if !signature.is_empty() && *last != signature {
                *last = signature;
                let _ = show_match_notification(
                    app,
                    make_match_toast_state(&matches),
                    &notification_locale,
                );
            }
        }
    }

    if recordable {
        *state.last_roster_signature.lock().unwrap() = roster_signature(&snapshot.players);
        *state.last_roster_players.lock().unwrap() = snapshot.players.clone();
        *state.last_game_id.lock().unwrap() = snapshot.game_id.clone();
    }
    let _ = app.emit("state-changed", make_ui_state(&state));
    Ok(())
}

fn should_queue_postgame(enabled: bool, signature: &str, last_shown: &str) -> bool {
    enabled && !signature.is_empty() && signature != last_shown
}

fn should_show_pending_postgame(
    enabled: bool,
    foreground_fullscreen: bool,
    pending_signature: &str,
    last_shown: &str,
) -> bool {
    enabled
        && !foreground_fullscreen
        && !pending_signature.is_empty()
        && pending_signature != last_shown
}

#[cfg(windows)]
#[allow(dead_code)]
fn is_foreground_fullscreen() -> bool {
    use std::ffi::c_void;

    #[repr(C)]
    #[derive(Clone, Copy, Default)]
    struct Rect {
        left: i32,
        top: i32,
        right: i32,
        bottom: i32,
    }

    #[repr(C)]
    struct MonitorInfo {
        cb_size: u32,
        rc_monitor: Rect,
        rc_work: Rect,
        dw_flags: u32,
    }

    #[link(name = "user32")]
    extern "system" {
        fn GetForegroundWindow() -> *mut c_void;
        fn GetWindowRect(hwnd: *mut c_void, rect: *mut Rect) -> i32;
        fn MonitorFromWindow(hwnd: *mut c_void, flags: u32) -> *mut c_void;
        fn GetMonitorInfoW(monitor: *mut c_void, info: *mut MonitorInfo) -> i32;
    }

    const MONITOR_DEFAULTTONEAREST: u32 = 2;
    unsafe {
        let hwnd = GetForegroundWindow();
        if hwnd.is_null() {
            return false;
        }
        let mut window_rect = Rect::default();
        if GetWindowRect(hwnd, &mut window_rect) == 0 {
            return false;
        }
        let monitor = MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST);
        if monitor.is_null() {
            return false;
        }
        let mut info = MonitorInfo {
            cb_size: std::mem::size_of::<MonitorInfo>() as u32,
            rc_monitor: Rect::default(),
            rc_work: Rect::default(),
            dw_flags: 0,
        };
        if GetMonitorInfoW(monitor, &mut info) == 0 {
            return false;
        }
        let tolerance = 2;
        (window_rect.left - info.rc_monitor.left).abs() <= tolerance
            && (window_rect.top - info.rc_monitor.top).abs() <= tolerance
            && (window_rect.right - info.rc_monitor.right).abs() <= tolerance
            && (window_rect.bottom - info.rc_monitor.bottom).abs() <= tolerance
    }
}

#[cfg(not(windows))]
#[allow(dead_code)]
fn is_foreground_fullscreen() -> bool {
    false
}

fn read_current_snapshot() -> Snapshot {
    let mut errors = Vec::new();
    if let Ok(players) = read_live_client_players() {
        if !players.is_empty() {
            return Snapshot {
                phase: "InProgress".to_string(),
                game_id: String::new(),
                players,
                source: "Live Client".to_string(),
                status: "已连接 Live Client，游戏中名单可用。".to_string(),
            };
        }
    } else {
        errors.push("Live Client 未就绪".to_string());
    }

    match read_lcu_snapshot() {
        Ok(snapshot) if !snapshot.players.is_empty() || !snapshot.phase.is_empty() => snapshot,
        Ok(_) | Err(_) => Snapshot {
            players: mock_players(),
            source: "Mock".to_string(),
            status: format!(
                "未检测到当前对局。启动并登录 League 客户端后自动连接。{}",
                if errors.is_empty() {
                    ""
                } else {
                    " 现在显示 mock 数据。"
                }
            ),
            ..Default::default()
        },
    }
}

fn read_live_client_players() -> Result<Vec<Player>, String> {
    let client = Client::builder()
        .timeout(Duration::from_millis(900))
        .danger_accept_invalid_certs(true)
        .build()
        .map_err(|e| e.to_string())?;
    let self_player: Player = client
        .get("https://127.0.0.1:2999/liveclientdata/activeplayer")
        .send()
        .or_else(|_| {
            client
                .get("http://127.0.0.1:2999/liveclientdata/activeplayer")
                .send()
        })
        .ok()
        .and_then(|response| response.json::<Value>().ok())
        .and_then(|value| live_client_player_from_value(&value))
        .ok_or_else(|| "Live Client activeplayer 未就绪".to_string())?;
    let value: Value = client
        .get("https://127.0.0.1:2999/liveclientdata/playerlist")
        .send()
        .or_else(|_| {
            client
                .get("http://127.0.0.1:2999/liveclientdata/playerlist")
                .send()
        })
        .map_err(|e| e.to_string())?
        .json()
        .map_err(|e| e.to_string())?;
    let mut players = value
        .as_array()
        .ok_or_else(|| "Live Client playerlist 格式异常".to_string())?
        .iter()
        .filter_map(live_client_player_from_value)
        .collect::<Vec<_>>();
    normalize_live_client_teams(&mut players, &self_player);
    players = filter_self_players(dedupe_players(players), Some(&self_player));
    if players.len() > 9 {
        return Err(format!(
            "Live Client 玩家数量异常：{}，已忽略这次快照",
            players.len()
        ));
    }
    Ok(players)
}

fn read_lcu_snapshot() -> Result<Snapshot, String> {
    let lockfile = find_lockfile().ok_or_else(|| "未找到 League lockfile".to_string())?;
    let parts: Vec<String> = fs::read_to_string(lockfile)
        .map_err(|e| e.to_string())?
        .trim()
        .split(':')
        .map(|s| s.to_string())
        .collect();
    if parts.len() < 5 {
        return Err("lockfile 格式不完整".to_string());
    }
    let port = &parts[2];
    let password = &parts[3];
    let protocol = &parts[4];
    let client = Client::builder()
        .timeout(Duration::from_millis(1200))
        .danger_accept_invalid_certs(true)
        .build()
        .map_err(|e| e.to_string())?;
    let auth = general_purpose::STANDARD.encode(format!("riot:{password}"));
    let base = format!("{protocol}://127.0.0.1:{port}");
    let self_player = lcu_get(&client, &base, &auth, "/lol-summoner/v1/current-summoner")
        .ok()
        .and_then(|value| player_from_value(&value, "LCU 自己", "ally"));
    let phase = lcu_get(&client, &base, &auth, "/lol-gameflow/v1/gameflow-phase")
        .ok()
        .and_then(|v| v.as_str().map(|s| s.to_string()))
        .unwrap_or_default();
    let mut players = Vec::new();
    if let Ok(session) = lcu_get(&client, &base, &auth, "/lol-gameflow/v1/session") {
        players.extend(extract_players(&session, "LCU", ""));
    }
    if let Ok(champ) = lcu_get(&client, &base, &auth, "/lol-champ-select/v1/session") {
        players.extend(extract_players(&champ["myTeam"], "LCU 选人", "ally"));
        players.extend(extract_players(&champ["theirTeam"], "LCU 选人", "enemy"));
    }
    if let Ok(lobby) = lcu_get(&client, &base, &auth, "/lol-lobby/v2/lobby/members") {
        players.extend(extract_players(&lobby, "LCU 房间", "ally"));
    }
    if let Ok(chat_me) = lcu_get(&client, &base, &auth, "/lol-chat/v1/me") {
        if let Some(player) = player_from_value(&chat_me, "LCU 聊天", "ally") {
            players.push(player);
        }
    }
    if let Ok(conversations) = lcu_get(&client, &base, &auth, "/lol-chat/v1/conversations") {
        players.extend(extract_players(&conversations, "LCU 聊天", ""));
        for conversation_id in conversation_ids(&conversations) {
            let path = format!("/lol-chat/v1/conversations/{conversation_id}/messages");
            if let Ok(messages) = lcu_get(&client, &base, &auth, &path) {
                players.extend(extract_players(&messages, "LCU 聊天消息", ""));
            }
        }
    }
    enrich_lcu_players(&client, &base, &auth, &mut players);
    players = filter_self_players(dedupe_players(players), self_player.as_ref());
    Ok(Snapshot {
        phase,
        game_id: String::new(),
        players,
        source: "LCU".to_string(),
        status: "已连接 League Client。".to_string(),
    })
}

fn lcu_get(client: &Client, base: &str, auth: &str, path: &str) -> Result<Value, String> {
    client
        .get(format!("{base}{path}"))
        .header("Authorization", format!("Basic {auth}"))
        .header("Accept", "application/json")
        .send()
        .map_err(|e| e.to_string())?
        .json()
        .map_err(|e| e.to_string())
}

fn enrich_lcu_players(client: &Client, base: &str, auth: &str, players: &mut [Player]) {
    for player in players {
        if !needs_lcu_summoner_lookup(player) {
            continue;
        }
        let mut candidates = Vec::new();
        if !player.summoner_id.is_empty() {
            candidates.push(format!("/lol-summoner/v1/summoners/{}", player.summoner_id));
        }
        if !player.puuid.is_empty() {
            candidates.push(format!("/lol-summoner/v2/summoners/puuid/{}", player.puuid));
        }
        for path in candidates {
            let Ok(value) = lcu_get(client, base, auth, &path) else {
                continue;
            };
            let Some(hit) = player_from_value(&value, "LCU 召唤师", &player.team) else {
                continue;
            };
            merge_player_fields(player, &hit);
            if !needs_lcu_summoner_lookup(player) {
                break;
            }
        }
    }
}

fn needs_lcu_summoner_lookup(player: &Player) -> bool {
    (!player.summoner_id.is_empty() || !player.puuid.is_empty())
        && (player.game_name.is_empty()
            || player.display_name.is_empty()
            || player.profile_icon_id.is_empty()
            || player.tag_line.is_empty())
}

fn find_lockfile() -> Option<PathBuf> {
    let mut candidates = Vec::new();
    if let Ok(env) = std::env::var("LOL_LOCKFILE") {
        candidates.push(PathBuf::from(env));
    }
    for drive in 'C'..='Z' {
        let root = format!("{drive}:\\");
        if Path::new(&root).exists() {
            candidates.push(PathBuf::from(format!(
                "{root}Riot Games\\League of Legends\\lockfile"
            )));
            candidates.push(PathBuf::from(format!(
                "{root}Program Files\\Riot Games\\League of Legends\\lockfile"
            )));
            candidates.push(PathBuf::from(format!(
                "{root}Program Files (x86)\\Riot Games\\League of Legends\\lockfile"
            )));
            candidates.push(PathBuf::from(format!(
                "{root}WeGameApps\\英雄联盟\\LeagueClient\\lockfile"
            )));
        }
    }
    if let Some(path) = process_lockfile() {
        candidates.push(path);
    }
    candidates.into_iter().find(|p| valid_lockfile_candidate(p))
}

fn valid_lockfile_candidate(path: &Path) -> bool {
    let Ok(text) = fs::read_to_string(path) else {
        return false;
    };
    let parts = text.trim().split(':').collect::<Vec<_>>();
    parts.len() >= 5
        && !parts[2].is_empty()
        && parts[2].parse::<u16>().is_ok()
        && !parts[3].is_empty()
        && matches!(parts[4].trim(), "http" | "https")
}

fn process_lockfile() -> Option<PathBuf> {
    let mut command = Command::new("powershell");
    command.args([
        "-NoProfile",
        "-WindowStyle",
        "Hidden",
        "-ExecutionPolicy",
        "Bypass",
        "-Command",
        "Get-CimInstance Win32_Process | Where-Object { $_.Name -in @('LeagueClientUx.exe','LeagueClient.exe') } | Select-Object -First 1 -ExpandProperty CommandLine",
    ]);
    #[cfg(windows)]
    command.creation_flags(CREATE_NO_WINDOW);
    let output = command.output().ok()?;
    let text = String::from_utf8_lossy(&output.stdout);
    let marker = "--install-directory=";
    let index = text.find(marker)?;
    let mut rest = text[index + marker.len()..].trim().to_string();
    if rest.starts_with('"') {
        rest.remove(0);
        let end = rest.find('"')?;
        Some(PathBuf::from(&rest[..end]).join("lockfile"))
    } else {
        let end = rest.find(' ').unwrap_or(rest.len());
        Some(PathBuf::from(&rest[..end]).join("lockfile"))
    }
}

fn extract_players(value: &Value, source: &str, team_hint: &str) -> Vec<Player> {
    let mut out = Vec::new();
    match value {
        Value::Array(items) => {
            for item in items {
                if let Some(p) = player_from_value(item, source, team_hint) {
                    out.push(p);
                }
                out.extend(extract_players(item, source, team_hint));
            }
        }
        Value::Object(map) => {
            for (key, value) in map {
                let team = match key.as_str() {
                    "teamOne" | "myTeam" => "ally",
                    "teamTwo" | "theirTeam" => "enemy",
                    _ => team_hint,
                };
                out.extend(extract_players(value, source, team));
            }
            if let Some(p) = player_from_value(value, source, team_hint) {
                out.push(p);
            }
        }
        _ => {}
    }
    dedupe_players(out)
}

fn player_from_value(value: &Value, source: &str, team_hint: &str) -> Option<Player> {
    let map = value.as_object()?;
    let mut name = first_json_text(
        map,
        &[
            "riotIdGameName",
            "gameName",
            "summonerName",
            "summonerDisplayName",
            "displayName",
        ],
    );
    let mut tag = first_json_text(
        map,
        &[
            "riotIdTagLine",
            "riotIdTagline",
            "tagLine",
            "tagline",
            "tag",
        ],
    );
    for key in ["riotId", "riotID", "riotIdFull", "gameNameAndTagLine"] {
        let full = json_text(map.get(key));
        if let Some((n, t)) = split_riot_id(&full) {
            if !n.is_empty() {
                name = n;
            }
            if !t.is_empty() {
                tag = t;
            }
        }
    }
    if name.contains('#') {
        if let Some((n, t)) = split_riot_id(&name) {
            name = n;
            if tag.is_empty() {
                tag = t;
            }
        }
    }
    let puuid = first_json_text(map, &["puuid", "obfuscatedPuuid"]);
    let summoner_id = first_json_text(map, &["summonerId", "obfuscatedSummonerId", "summonerID"]);
    if name.is_empty() && puuid.is_empty() && summoner_id.is_empty() {
        return None;
    }
    let tag_line = normalize_tag(&tag);
    let is_bot = json_player_is_bot(map, &tag_line);
    Some(Player {
        display_name: display_name(&name, &tag_line),
        game_name: name,
        tag_line,
        puuid,
        summoner_id,
        profile_icon_id: first_json_text(map, &["profileIconId", "profileIconID", "iconId"]),
        team: normalize_team_label(
            &first_json_text(map, &["team", "teamId", "teamID"]),
            team_hint,
        ),
        champion: first_json_text(map, &["championName", "champion", "championId"]),
        source: source.to_string(),
        is_bot,
    })
}

fn live_client_player_from_value(value: &Value) -> Option<Player> {
    let map = value.as_object()?;
    let mut name = first_json_text(map, &["riotIdGameName", "gameName", "summonerName"]);
    let mut tag = first_json_text(map, &["riotIdTagLine", "riotIdTagline", "tagLine"]);
    for key in ["riotId", "riotID", "riotIdFull", "gameNameAndTagLine"] {
        let full = json_text(map.get(key));
        if let Some((n, t)) = split_riot_id(&full) {
            if !n.is_empty() {
                name = n;
            }
            if !t.is_empty() {
                tag = t;
            }
        }
    }
    if name.contains('#') {
        if let Some((n, t)) = split_riot_id(&name) {
            name = n;
            if tag.is_empty() {
                tag = t;
            }
        }
    }
    if name.is_empty() {
        return None;
    }
    let tag_line = normalize_tag(&tag);
    let is_bot = json_player_is_bot(map, &tag_line);
    Some(Player {
        display_name: display_name(&name, &tag_line),
        game_name: name,
        tag_line,
        puuid: first_json_text(map, &["puuid", "obfuscatedPuuid"]),
        summoner_id: first_json_text(map, &["summonerId", "obfuscatedSummonerId", "summonerID"]),
        profile_icon_id: first_json_text(map, &["profileIconId", "profileIconID", "iconId"]),
        team: first_json_text(map, &["team", "teamId", "teamID"]),
        champion: first_json_text(map, &["championName", "champion", "championId"]),
        source: "Live Client".to_string(),
        is_bot,
    })
}

fn normalize_live_client_teams(players: &mut [Player], self_player: &Player) {
    let self_team = players
        .iter()
        .find(|player| is_self_player(player, self_player))
        .map(|player| player.team.clone())
        .unwrap_or_default();
    for player in players {
        if !self_team.is_empty() && !player.team.is_empty() {
            player.team = if player.team.eq_ignore_ascii_case(&self_team) {
                "ally".to_string()
            } else {
                "enemy".to_string()
            };
        } else {
            player.team = normalize_team_label(&player.team, "");
        }
    }
}

fn normalize_team_label(raw: &str, team_hint: &str) -> String {
    let value = raw.trim().to_ascii_lowercase();
    match value.as_str() {
        "enemy" | "theirteam" | "teamtwo" | "chaos" | "200" => "enemy".to_string(),
        "ally" | "myteam" | "teamone" | "order" | "100" => "ally".to_string(),
        _ => team_hint.to_string(),
    }
}

fn conversation_ids(value: &Value) -> Vec<String> {
    let mut ids = Vec::new();
    collect_conversation_ids(value, &mut ids);
    ids.sort();
    ids.dedup();
    ids
}

fn collect_conversation_ids(value: &Value, ids: &mut Vec<String>) {
    match value {
        Value::Array(items) => {
            for item in items {
                collect_conversation_ids(item, ids);
            }
        }
        Value::Object(map) => {
            for key in ["id", "conversationId"] {
                if let Some(text) = map.get(key).and_then(|v| v.as_str()) {
                    if !text.is_empty() && (text.contains('@') || text.contains("champ-select")) {
                        ids.push(text.to_string());
                    }
                }
            }
            for value in map.values() {
                collect_conversation_ids(value, ids);
            }
        }
        _ => {}
    }
}

fn has_identity(player: &Player) -> bool {
    !clean(&player.puuid).is_empty()
        || !clean(&player.summoner_id).is_empty()
        || is_usable_tag(&player.tag_line)
}

fn is_usable_tag(value: &str) -> bool {
    let normalized = clean(value).to_lowercase();
    !normalized.is_empty()
        && !matches!(
            normalized.as_str(),
            "无 riot id" | "no riot id" | "riot id 暂未公开" | "riot id is not available yet"
        )
}

fn is_unidentified_champion_player(player: &Player) -> bool {
    !has_identity(player)
        && !player.champion.is_empty()
        && normalize_name(&player.game_name) == normalize_name(&player.champion)
}

fn player_name_key(player: &Player) -> String {
    let name = if !player.game_name.is_empty() {
        &player.game_name
    } else {
        &player.display_name
    };
    normalize_name(name)
}

fn merge_identity_cache(mut cached: Vec<Player>, players: &[Player]) -> Vec<Player> {
    for player in players.iter().filter(|player| has_identity(player)) {
        let key = player_name_key(player);
        if key.is_empty() {
            continue;
        }
        if let Some(existing) = cached
            .iter_mut()
            .find(|item| player_name_key(item) == key || players_same(item, player))
        {
            if existing.puuid.is_empty() {
                existing.puuid = player.puuid.clone();
            }
            if existing.summoner_id.is_empty() {
                existing.summoner_id = player.summoner_id.clone();
            }
            if existing.profile_icon_id.is_empty() {
                existing.profile_icon_id = player.profile_icon_id.clone();
            }
            if existing.tag_line.is_empty() {
                existing.tag_line = player.tag_line.clone();
            }
            if existing.game_name.is_empty() {
                existing.game_name = player.game_name.clone();
            }
            if existing.display_name.is_empty() {
                existing.display_name = player.display_name.clone();
            }
            if existing.champion.is_empty() {
                existing.champion = player.champion.clone();
            }
        } else {
            cached.push(player.clone());
        }
    }
    if cached.len() > 100 {
        cached.drain(0..cached.len() - 100);
    }
    cached
}

fn find_note_index(
    notes: &[Note],
    note_id: &str,
    game_name: &str,
    tag_line: &str,
    puuid: &str,
    summoner_id: &str,
) -> Option<usize> {
    notes.iter().position(|note| {
        (!note_id.is_empty() && note.id == note_id)
            || (!puuid.is_empty() && note.puuid == puuid)
            || (!summoner_id.is_empty() && note.summoner_id == summoner_id)
            || (!tag_line.is_empty()
                && !note.tag_line.is_empty()
                && normalize_name(&note.game_name) == normalize_name(game_name)
                && normalize_tag(&note.tag_line) == tag_line)
    })
}

fn rating_request_key(
    game_id: &str,
    note_id: &str,
    game_name: &str,
    tag_line: &str,
    puuid: &str,
    summoner_id: &str,
) -> String {
    let player = if !note_id.is_empty() {
        format!("note:{note_id}")
    } else if !puuid.is_empty() {
        format!("puuid:{puuid}")
    } else if !summoner_id.is_empty() {
        format!("summoner:{summoner_id}")
    } else {
        format!(
            "riot:{}#{}",
            normalize_name(game_name),
            normalize_tag(tag_line)
        )
    };
    format!("{}|{}", game_id, player)
}

fn match_notes(notes: &[Note], players: &[Player]) -> Vec<PlayerMatch> {
    let mut out = Vec::new();
    let mut seen = HashSet::new();
    let mut name_counts: HashMap<String, usize> = HashMap::new();
    for player in players {
        let name = normalize_name(&player.game_name);
        if !name.is_empty() {
            *name_counts.entry(name).or_insert(0) += 1;
        }
    }
    for note in notes {
        for player in players {
            let reason = if !note.puuid.is_empty() && note.puuid == player.puuid {
                "PUUID 命中"
            } else if !note.summoner_id.is_empty() && note.summoner_id == player.summoner_id {
                "召唤师 ID 命中"
            } else if is_usable_tag(&note.tag_line)
                && is_usable_tag(&player.tag_line)
                && normalize_name(&note.game_name) == normalize_name(&player.game_name)
                && normalize_tag(&note.tag_line) == normalize_tag(&player.tag_line)
            {
                "Riot ID 命中"
            } else if normalize_tag(&note.tag_line).is_empty()
                && normalize_tag(&player.tag_line).is_empty()
                && has_identity(player)
                && !is_unidentified_champion_player(player)
                && !note.game_name.is_empty()
                && normalize_name(&note.game_name) == normalize_name(&player.game_name)
                && name_counts
                    .get(&normalize_name(&player.game_name))
                    .copied()
                    .unwrap_or(0)
                    == 1
            {
                "名字兜底命中"
            } else {
                continue;
            };
            let key = format!("{}:{}", note.id, player.display_name);
            if seen.insert(key) {
                out.push(PlayerMatch {
                    player: player.clone(),
                    note: note.clone(),
                    reason: reason.to_string(),
                });
            }
        }
    }
    out
}

fn sorted_notes(notes: &[Note]) -> Vec<Note> {
    let mut out = notes.to_vec();
    out.sort_by(|a, b| b.updated_at.cmp(&a.updated_at));
    out
}

fn sorted_games(games: &[GameRecord]) -> Vec<GameRecord> {
    let mut out = games.to_vec();
    out.sort_by(|a, b| b.time.cmp(&a.time));
    out
}

fn should_show_match_toast(snapshot: &Snapshot, matches: &[PlayerMatch]) -> bool {
    is_recordable_snapshot(snapshot) && !matches.is_empty()
}

fn is_recordable_snapshot(snapshot: &Snapshot) -> bool {
    snapshot.source != "Mock"
        && (8..=10).contains(&snapshot.players.len())
        && !snapshot_has_bots(snapshot)
}

fn snapshot_has_bots(snapshot: &Snapshot) -> bool {
    snapshot.players.iter().any(is_bot_player)
}

fn is_bot_player(player: &Player) -> bool {
    player.is_bot || normalize_tag(&player.tag_line) == "BOT"
}

fn match_toast_signature(snapshot: &Snapshot) -> String {
    if snapshot.game_id.is_empty() {
        roster_signature(&snapshot.players)
    } else {
        snapshot.game_id.clone()
    }
}

fn make_match_toast_state(matches: &[PlayerMatch]) -> MatchToastState {
    let players = matches
        .iter()
        .take(4)
        .map(|m| {
            let (likes, dislikes) = note_vote_totals(&m.note);
            MatchToastPlayer {
                name: if !m.player.display_name.is_empty() {
                    m.player.display_name.clone()
                } else {
                    display_name(&m.note.game_name, &m.note.tag_line)
                },
                team: m.player.team.clone(),
                likes,
                dislikes,
            }
        })
        .collect::<Vec<_>>();
    MatchToastState {
        count: matches.len(),
        players,
    }
}

fn normalize_locale(value: &str) -> &'static str {
    let locale = value.trim().to_ascii_lowercase();
    if locale.starts_with("zh-tw") || locale.starts_with("zh-hant") || locale.starts_with("zh-hk") {
        "zh-TW"
    } else if locale.starts_with("zh") {
        "zh-CN"
    } else if locale.starts_with("ko") {
        "ko-KR"
    } else if locale.starts_with("vi") {
        "vi-VN"
    } else if locale.starts_with("pt") {
        "pt-BR"
    } else if locale.starts_with("ja") {
        "ja-JP"
    } else {
        "en"
    }
}

fn match_notification_text(state: &MatchToastState, locale: &str) -> (String, String) {
    let locale = normalize_locale(locale);
    let (title, ally, enemy, current, up, down) = match locale {
        "zh-CN" => ("本局遇到评价过的玩家", "我方", "敌方", "本局", "夯", "拉"),
        "zh-TW" => ("本局遇到評價過的玩家", "我方", "敵方", "本局", "讚", "踩"),
        "ko-KR" => (
            "기록한 플레이어가 이번 경기에 있습니다",
            "아군",
            "적군",
            "경기",
            "좋음",
            "피함",
        ),
        "vi-VN" => (
            "Có người chơi đã ghi trong trận này",
            "Đồng minh",
            "Đối thủ",
            "Trận",
            "Tốt",
            "Tránh",
        ),
        "pt-BR" => (
            "Há jogadores registrados nesta partida",
            "Aliado",
            "Inimigo",
            "Partida",
            "Bom",
            "Evitar",
        ),
        "ja-JP" => (
            "記録済みプレイヤーがこの試合にいます",
            "味方",
            "敵",
            "試合",
            "良い",
            "避ける",
        ),
        _ => (
            "Recorded players are in this match",
            "Ally",
            "Enemy",
            "Match",
            "Good",
            "Avoid",
        ),
    };
    let players = state
        .players
        .iter()
        .take(3)
        .map(|player| {
            let team = match player.team.as_str() {
                "ally" => ally,
                "enemy" => enemy,
                _ => current,
            };
            let punctuation = if matches!(locale, "zh-CN" | "zh-TW" | "ja-JP") {
                "："
            } else {
                ": "
            };
            let score = if matches!(locale, "zh-CN" | "zh-TW" | "ja-JP") {
                format!("{}{} · {}{}", player.likes, up, player.dislikes, down)
            } else {
                format!("{} {} · {} {}", player.likes, up, player.dislikes, down)
            };
            format!("{team} {}{punctuation}{score}", player.name,)
        })
        .collect::<Vec<_>>();
    let remaining = state.count.saturating_sub(players.len());
    let suffix = if remaining == 0 {
        String::new()
    } else {
        match locale {
            "zh-CN" => format!("还有 {remaining} 人"),
            "zh-TW" => format!("還有 {remaining} 人"),
            "ko-KR" => format!("{remaining}명 더"),
            "vi-VN" => format!("Còn {remaining} người"),
            "pt-BR" => format!("Mais {remaining}"),
            "ja-JP" => format!("ほか {remaining} 人"),
            _ => format!("{remaining} more"),
        }
    };
    let mut lines = players;
    if !suffix.is_empty() {
        lines.push(suffix);
    }
    (title.to_string(), lines.join("\n"))
}

fn notification_player_name(player: &Player) -> String {
    if !player.game_name.is_empty() {
        return display_name(&player.game_name, &player.tag_line);
    }
    player.display_name.clone()
}

fn gamebar_avatar_source(player: &Player) -> String {
    static CHAMPION_ASSETS: OnceLock<HashMap<String, String>> = OnceLock::new();
    let assets = CHAMPION_ASSETS.get_or_init(|| {
        let mut result = HashMap::new();
        let parsed = serde_json::from_str::<Value>(include_str!(
            "../../frontend/assets/champions/champion-map.json"
        ));
        if let Ok(value) = parsed {
            if let Some(champions) = value.get("champions").and_then(Value::as_object) {
                for (key, asset) in champions {
                    if let Some(asset) = asset.as_str() {
                        result.insert(key.clone(), asset.to_string());
                        result.insert(key.to_lowercase(), asset.to_string());
                    }
                }
            }
        }
        result
    });

    let champion = player.champion.trim();
    if !champion.is_empty() {
        if let Some(asset) = assets
            .get(champion)
            .or_else(|| assets.get(&champion.to_lowercase()))
        {
            return format!("ms-appx:///Assets/Champions/{asset}.png");
        }
    }

    let profile_icon_id = player.profile_icon_id.trim();
    if !profile_icon_id.is_empty() {
        return format!(
            "https://ddragon.leagueoflegends.com/cdn/16.13.1/img/profileicon/{profile_icon_id}.png"
        );
    }

    "ms-appx:///Assets/Square44x44Logo.targetsize-48.png".to_string()
}

fn write_gamebar_state(
    snapshot: &Snapshot,
    matches: &[PlayerMatch],
    games: &[GameRecord],
) -> Result<(), String> {
    let players = snapshot
        .players
        .iter()
        .map(|player| {
            let matched = matches.iter().find(|m| players_same(&m.player, player));
            let note = matched.map(|m| &m.note);
            let (likes, dislikes) = note.map(note_vote_totals).unwrap_or((0, 0));
            let mut history = note
                .map(|note| note.history.clone())
                .unwrap_or_default();
            history.sort_by(|a, b| b.time.cmp(&a.time));
            json!({
                "name": if player.game_name.is_empty() {
                    player.display_name.clone()
                } else {
                    player.game_name.clone()
                },
                "tag": if player.tag_line.is_empty() {
                    "无 Riot ID".to_string()
                } else {
                    format!("#{}", player.tag_line)
                },
                "riotId": notification_player_name(player),
                "identifiable": has_identity(player),
                "champion": player.champion,
                "avatarSource": gamebar_avatar_source(player),
                "team": player.team,
                "teamLabel": match player.team.as_str() {
                    "enemy" => "敌方",
                    "ally" => "我方",
                    _ => "本局",
                },
                "likes": likes,
                "dislikes": dislikes,
                "historyCount": note.map(|note| note.history.len()).unwrap_or(0),
                "latestText": note.map(latest_note_text).unwrap_or_default(),
                "history": history.into_iter().take(20).map(|event| {
                    json!({
                        "rating": event.rating,
                        "label": if event.label.is_empty() { vote_label(event.rating) } else { event.label.as_str() },
                        "text": event.text,
                        "gameLabel": gamebar_event_label(&event, games),
                    })
                }).collect::<Vec<_>>()
            })
        })
        .collect::<Vec<_>>();
    let enemies = enemy_notification_players(&snapshot.players);
    let state = json!({
        "gameId": snapshot.game_id,
        "gameTime": gamebar_time_label(snapshot),
        "status": "小本本主程序正在同步。",
        "hitCount": matches.len(),
        "totalPlayers": snapshot.players.len(),
        "players": players,
        "enemies": enemies.iter().map(|player| {
            json!({
                "name": if player.game_name.is_empty() {
                    player.display_name.clone()
                } else {
                    player.game_name.clone()
                },
                "tag": if player.tag_line.is_empty() {
                    "无 Riot ID".to_string()
                } else {
                    format!("#{}", player.tag_line)
                },
                "champion": player.champion,
                "avatarSource": gamebar_avatar_source(player)
            })
        }).collect::<Vec<_>>()
    });
    let data = serde_json::to_string_pretty(&state).map_err(|e| e.to_string())?;
    for path in gamebar_state_paths() {
        if let Some(parent) = path.parent() {
            let _ = fs::create_dir_all(parent);
        }
        fs::write(path, &data).map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn write_gamebar_empty_state(status: &str) -> Result<(), String> {
    let state = json!({
        "gameId": "",
        "gameTime": "",
        "status": status,
        "hitCount": 0,
        "totalPlayers": 0,
        "players": [],
        "enemies": []
    });
    let data = serde_json::to_string_pretty(&state).map_err(|e| e.to_string())?;
    for path in gamebar_state_paths() {
        if let Some(parent) = path.parent() {
            let _ = fs::create_dir_all(parent);
        }
        fs::write(path, &data).map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn gamebar_event_label(event: &RatingEvent, games: &[GameRecord]) -> String {
    if event.game_id.is_empty() {
        return "手动添加".to_string();
    }
    games
        .iter()
        .find(|game| game.id == event.game_id)
        .map(|game| format!("对局 {}", gamebar_compact_time(&game.time)))
        .unwrap_or_else(|| "历史对局".to_string())
}

fn gamebar_compact_time(value: &str) -> String {
    if value.len() >= 13 && value.chars().all(|c| c.is_ascii_digit()) {
        return value.to_string();
    }
    value.to_string()
}

fn enemy_notification_players(players: &[Player]) -> Vec<Player> {
    let mut enemies = players
        .iter()
        .filter(|player| player.team == "enemy")
        .cloned()
        .collect::<Vec<_>>();
    if enemies.is_empty() && players.len() > 5 {
        enemies = players
            .iter()
            .skip(players.len().saturating_sub(5))
            .cloned()
            .collect();
    }
    enemies.into_iter().take(5).collect()
}

fn gamebar_state_paths() -> Vec<PathBuf> {
    let mut paths = Vec::new();
    if let Ok(local_app_data) = std::env::var("LOCALAPPDATA") {
        paths.push(
            PathBuf::from(&local_app_data)
                .join("小本本")
                .join("gamebar-state.json"),
        );
        let packages = PathBuf::from(&local_app_data).join("Packages");
        if let Some(family) = current_package_family_name() {
            paths.push(
                packages
                    .join(family)
                    .join("LocalState")
                    .join("gamebar-state.json"),
            );
        }
        if let Ok(entries) = fs::read_dir(packages) {
            for entry in entries.flatten() {
                let name = entry.file_name().to_string_lossy().to_string();
                if name.starts_with("XiaoBenBen.GameBarWidget_") {
                    paths.push(entry.path().join("LocalState").join("gamebar-state.json"));
                }
            }
        }
    }
    paths
}

#[cfg(windows)]
fn current_package_family_name() -> Option<String> {
    const ERROR_INSUFFICIENT_BUFFER: i32 = 122;
    #[link(name = "kernel32")]
    extern "system" {
        fn GetCurrentPackageFamilyName(length: *mut u32, family_name: *mut u16) -> i32;
    }

    let mut length = 0_u32;
    let first = unsafe { GetCurrentPackageFamilyName(&mut length, std::ptr::null_mut()) };
    if first != ERROR_INSUFFICIENT_BUFFER || length == 0 {
        return None;
    }
    let mut buffer = vec![0_u16; length as usize];
    let result = unsafe { GetCurrentPackageFamilyName(&mut length, buffer.as_mut_ptr()) };
    if result != 0 {
        return None;
    }
    let end = buffer
        .iter()
        .position(|value| *value == 0)
        .unwrap_or(buffer.len());
    String::from_utf16(&buffer[..end]).ok()
}

#[cfg(not(windows))]
fn current_package_family_name() -> Option<String> {
    None
}

fn gamebar_time_label(_snapshot: &Snapshot) -> String {
    String::new()
}

fn note_vote_totals(note: &Note) -> (usize, usize) {
    let likes = note.history.iter().filter(|event| event.rating > 0).count();
    let dislikes = note.history.iter().filter(|event| event.rating < 0).count();
    if likes == 0 && dislikes == 0 {
        (
            if note.rating > 0 { 1 } else { 0 },
            if note.rating < 0 { 1 } else { 0 },
        )
    } else {
        (likes, dislikes)
    }
}

fn latest_note_text(note: &Note) -> String {
    note.history
        .iter()
        .rev()
        .find_map(|event| {
            let text = event.text.trim();
            (!text.is_empty()).then(|| text.to_string())
        })
        .or_else(|| {
            let text = note.text.trim();
            (!text.is_empty()).then(|| text.to_string())
        })
        .unwrap_or_default()
}

fn remember_snapshot_game(
    state: &tauri::State<AppState>,
    snapshot: &mut Snapshot,
) -> Result<(), String> {
    if snapshot.players.len() > 10 {
        return Ok(());
    }
    let signature = roster_signature(&snapshot.players);
    if signature.is_empty() {
        return Ok(());
    }
    let mut should_save = false;
    let game_id = {
        let mut store = state.store.lock().map_err(|_| "store lock failed")?;
        let preferred_game_id = state
            .last_game_id
            .lock()
            .map(|v| v.clone())
            .unwrap_or_default();
        if let Some(index) = matching_game_index(
            &store.games,
            signature.as_str(),
            &snapshot.players,
            preferred_game_id.as_str(),
        ) {
            let game = &mut store.games[index];
            let next_players = merged_roster(&game.players, &snapshot.players);
            let changed = game.source != snapshot.source
                || game.phase != snapshot.phase
                || game.signature != signature.as_str()
                || roster_signature(&game.players) != roster_signature(&next_players);
            if changed {
                game.source = snapshot.source.clone();
                game.phase = snapshot.phase.clone();
                game.signature = signature;
                game.players = next_players;
                should_save = true;
            }
            game.id.clone()
        } else {
            let id = format!("game-{}", now_stamp());
            store.games.push(GameRecord {
                id: id.clone(),
                time: now_string(),
                source: snapshot.source.clone(),
                phase: snapshot.phase.clone(),
                signature,
                players: snapshot.players.clone(),
            });
            if store.games.len() > 500 {
                store.games.sort_by(|a, b| b.time.cmp(&a.time));
                store.games.truncate(500);
            }
            should_save = true;
            id
        }
    };
    snapshot.game_id = game_id;
    if should_save {
        state.save()?;
    }
    Ok(())
}

fn matching_game_index(
    games: &[GameRecord],
    signature: &str,
    players: &[Player],
    preferred_game_id: &str,
) -> Option<usize> {
    if let Some(index) = games.iter().position(|game| game.signature == signature) {
        return Some(index);
    }
    if !preferred_game_id.is_empty() {
        if let Some(index) = games.iter().position(|game| {
            game.id == preferred_game_id && roster_overlap_count(&game.players, players) >= 5
        }) {
            return Some(index);
        }
    }
    games
        .iter()
        .enumerate()
        .filter_map(|(index, game)| {
            let overlap = roster_overlap_count(&game.players, players);
            (overlap >= 7).then_some((index, overlap))
        })
        .max_by_key(|(_, overlap)| *overlap)
        .map(|(index, _)| index)
}

fn roster_overlap_count(a: &[Player], b: &[Player]) -> usize {
    a.iter()
        .filter(|left| b.iter().any(|right| players_same(left, right)))
        .count()
}

fn merged_roster(existing: &[Player], incoming: &[Player]) -> Vec<Player> {
    let mut merged = existing.to_vec();
    merged.extend(incoming.iter().cloned());
    let merged = dedupe_players(merged);
    if merged.len() <= 10 {
        merged
    } else {
        incoming.to_vec()
    }
}

fn migrate_store(store: &mut StoreFile) {
    store
        .games
        .retain(|game| valid_game_record(game) && !game.players.iter().any(is_bot_player));
    for game in &mut store.games {
        for player in &mut game.players {
            normalize_saved_player_assets(player);
        }
    }
    for note in &mut store.notes {
        note.rating = normalize_vote(note.rating);
        if note.label.is_empty() {
            note.label = vote_label(note.rating).to_string();
        }
        for event in &mut note.history {
            event.rating = normalize_vote(event.rating);
            if event.label.is_empty() {
                event.label = vote_label(event.rating).to_string();
            }
        }
    }
}

fn normalize_saved_player_assets(player: &mut Player) {
    let expected_mock_profile_icon_id = mock_profile_icon_id(&player.game_name, &player.tag_line);
    if player.source.eq_ignore_ascii_case("Mock") && player.profile_icon_id.is_empty() {
        player.profile_icon_id = expected_mock_profile_icon_id.to_string();
    } else if !player.source.eq_ignore_ascii_case("Mock")
        && !player.profile_icon_id.is_empty()
        && player.profile_icon_id == expected_mock_profile_icon_id
    {
        player.profile_icon_id.clear();
    }
    if player.champion.is_empty() || looks_like_role_name(&player.champion) {
        let champion = mock_champion_name(&player.game_name, &player.tag_line);
        if !champion.is_empty() {
            player.champion = champion.to_string();
        }
    }
}

fn looks_like_role_name(value: &str) -> bool {
    matches!(
        value.trim(),
        "上单" | "中单" | "打野" | "辅助" | "ADC" | "下路"
    )
}

fn mock_profile_icon_id(name: &str, tag: &str) -> &'static str {
    match (normalize_name(name).as_str(), normalize_tag(tag).as_str()) {
        ("示例玩家甲", "10001") => "588",
        ("示例玩家乙", "10002") => "539",
        ("示例玩家丙", "10003") => "29",
        ("甜味汽水", "30021") => "29",
        ("示例玩家丁", "10004") => "25",
        ("示例玩家戊", "10005") => "7",
        ("示例玩家己", "10006") => "4",
        ("示例玩家庚", "10007") => "8",
        ("示例玩家辛", "10008") => "9",
        ("示例玩家壬", "10009") => "10",
        ("北极星", "44502") => "6",
        ("风继续吹", "21009") => "11",
        ("雨后晴天", "76300") => "12",
        ("橙子汽水", "11309") => "13",
        ("小猫咪", "77880") => "14",
        ("海边看雪", "55120") => "15",
        ("猫薄荷", "80808") => "16",
        ("不近女色", "11010") => "17",
        ("好喜欢呆欲啊", "54321") => "18",
        ("队友一号", "11111") => "19",
        ("队友二号", "22222") => "20",
        ("队友三号", "33333") => "21",
        ("队友四号", "44444") => "22",
        _ => "",
    }
}

fn mock_champion_name(name: &str, tag: &str) -> &'static str {
    match (normalize_name(name).as_str(), normalize_tag(tag).as_str()) {
        ("示例玩家甲", "10001") => "Aatrox",
        ("示例玩家乙", "10002") => "Talon",
        ("示例玩家丙", "10003") => "Mordekaiser",
        ("甜味汽水", "30021") => "Jinx",
        ("示例玩家丁", "10004") => "Ashe",
        ("示例玩家戊", "10005") => "Riven",
        ("示例玩家己", "10006") => "Alistar",
        ("示例玩家庚", "10007") => "Katarina",
        ("示例玩家辛", "10008") => "Zed",
        ("示例玩家壬", "10009") => "Yasuo",
        ("北极星", "44502") => "Nami",
        ("风继续吹", "21009") => "Ezreal",
        ("雨后晴天", "76300") => "Ahri",
        ("橙子汽水", "11309") => "Braum",
        ("小猫咪", "77880") => "Yuumi",
        ("海边看雪", "55120") => "Lulu",
        ("猫薄荷", "80808") => "Sona",
        ("不近女色", "11010") => "Akali",
        ("好喜欢呆欲啊", "54321") => "MissFortune",
        ("队友一号", "11111") => "Nautilus",
        ("队友二号", "22222") => "Sivir",
        ("队友三号", "33333") => "Janna",
        ("队友四号", "44444") => "Morgana",
        _ => "",
    }
}

fn valid_game_record(game: &GameRecord) -> bool {
    !game.players.is_empty() && game.players.len() <= 10
}

fn upsert_rating_event(history: &mut Vec<RatingEvent>, event: RatingEvent) {
    if !event.id.is_empty() {
        if let Some(existing) = history.iter_mut().find(|item| item.id == event.id) {
            *existing = event;
            return;
        }
    }
    if !event.game_id.is_empty() {
        if let Some(existing) = history
            .iter_mut()
            .find(|item| item.game_id == event.game_id)
        {
            *existing = event;
            return;
        }
    }
    history.push(event);
}

fn latest_history_event(history: &[RatingEvent]) -> Option<&RatingEvent> {
    history.iter().max_by(|a, b| a.time.cmp(&b.time))
}

fn normalize_vote(value: i32) -> i32 {
    if value > 0 {
        1
    } else if value < 0 {
        -1
    } else {
        0
    }
}

fn vote_label(value: i32) -> &'static str {
    if value > 0 {
        "点夯"
    } else if value < 0 {
        "点拉"
    } else {
        "未评价"
    }
}

fn dedupe_players(players: Vec<Player>) -> Vec<Player> {
    let mut out: Vec<Player> = Vec::new();
    for player in players {
        if let Some(existing) = out.iter_mut().find(|p| players_same(p, &player)) {
            merge_player_fields(existing, &player);
        } else {
            out.push(player);
        }
    }
    out
}

fn merge_player_fields(existing: &mut Player, incoming: &Player) {
    if existing.display_name.is_empty() {
        existing.display_name = incoming.display_name.clone();
    }
    if existing.game_name.is_empty() {
        existing.game_name = incoming.game_name.clone();
    }
    if existing.tag_line.is_empty() {
        existing.tag_line = incoming.tag_line.clone();
    }
    if existing.puuid.is_empty() {
        existing.puuid = incoming.puuid.clone();
    }
    if existing.summoner_id.is_empty() {
        existing.summoner_id = incoming.summoner_id.clone();
    }
    if existing.profile_icon_id.is_empty() {
        existing.profile_icon_id = incoming.profile_icon_id.clone();
    }
    if existing.team.is_empty() {
        existing.team = incoming.team.clone();
    }
    if existing.champion.is_empty() {
        existing.champion = incoming.champion.clone();
    }
    if existing.source.is_empty() {
        existing.source = incoming.source.clone();
    } else if !incoming.source.is_empty() && !existing.source.contains(&incoming.source) {
        existing.source = format!("{}, {}", existing.source, incoming.source);
    }
    existing.is_bot |= incoming.is_bot;
    if !existing.game_name.is_empty() {
        existing.display_name = display_name(&existing.game_name, &existing.tag_line);
    }
}

fn players_same(a: &Player, b: &Player) -> bool {
    if !a.puuid.is_empty() && a.puuid == b.puuid {
        return true;
    }
    if !a.summoner_id.is_empty() && a.summoner_id == b.summoner_id {
        return true;
    }
    if is_unidentified_champion_player(a) || is_unidentified_champion_player(b) {
        return is_unidentified_champion_player(a)
            && is_unidentified_champion_player(b)
            && normalize_name(&a.champion) == normalize_name(&b.champion)
            && a.team == b.team;
    }
    !a.game_name.is_empty()
        && normalize_name(&a.game_name) == normalize_name(&b.game_name)
        && (a.tag_line.is_empty()
            || b.tag_line.is_empty()
            || normalize_tag(&a.tag_line) == normalize_tag(&b.tag_line))
}

fn filter_self_players(players: Vec<Player>, self_player: Option<&Player>) -> Vec<Player> {
    let Some(me) = self_player else {
        return players;
    };
    players
        .into_iter()
        .filter(|player| !is_self_player(player, me))
        .collect()
}

fn is_self_player(player: &Player, me: &Player) -> bool {
    if !me.puuid.is_empty() && !player.puuid.is_empty() && me.puuid == player.puuid {
        return true;
    }
    if !me.summoner_id.is_empty()
        && !player.summoner_id.is_empty()
        && me.summoner_id == player.summoner_id
    {
        return true;
    }
    if me.game_name.is_empty() || player.game_name.is_empty() {
        return false;
    }
    if normalize_name(&me.game_name) != normalize_name(&player.game_name) {
        return false;
    }
    me.tag_line.is_empty()
        || player.tag_line.is_empty()
        || normalize_tag(&me.tag_line) == normalize_tag(&player.tag_line)
}

fn mock_players() -> Vec<Player> {
    [
        ("示例玩家甲", "10001", "ally", "Aatrox", "588"),
        ("示例玩家乙", "10002", "ally", "Talon", "539"),
        ("示例玩家丙", "10003", "ally", "Mordekaiser", "29"),
        ("示例玩家丁", "10004", "ally", "Ashe", "25"),
        ("示例玩家戊", "10005", "enemy", "Riven", "7"),
        ("示例玩家己", "10006", "enemy", "Alistar", "4"),
        ("示例玩家庚", "10007", "enemy", "Katarina", "8"),
        ("示例玩家辛", "10008", "enemy", "Zed", "9"),
        ("示例玩家壬", "10009", "enemy", "Yasuo", "10"),
    ]
    .iter()
    .map(|(name, tag, team, champion, profile_icon_id)| Player {
        display_name: display_name(name, tag),
        game_name: name.to_string(),
        tag_line: tag.to_string(),
        profile_icon_id: profile_icon_id.to_string(),
        team: team.to_string(),
        champion: champion.to_string(),
        source: "Mock".to_string(),
        ..Default::default()
    })
    .collect()
}

fn mock_loading_notes() -> Vec<Note> {
    let now = now_stamp();
    let cases: Vec<(&str, &str, i32, Vec<(i32, &str, u128)>)> = vec![
        (
            "示例玩家甲",
            "10001",
            1,
            vec![
                (1, "团战开得很稳，能主动开也会等队友。", 12_000),
                (1, "补位认真，资源团沟通舒服。", 86_400_000),
                (-1, "之前有一局前期没跟团，这次再观察。", 172_800_000),
            ],
        ),
        (
            "示例玩家乙",
            "10002",
            1,
            vec![
                (1, "上次大乱斗会让经济，节奏不错。", 3_600_000),
                (1, "不吵架，逆风也能稳住。", 259_200_000),
            ],
        ),
        (
            "示例玩家戊",
            "10005",
            -1,
            vec![
                (-1, "一直单带不看团，资源点容易掉。", 20_000),
                (-1, "上一把心态一般，输了以后开始阴阳怪气。", 86_400_000),
                (1, "操作还行，如果这把愿意跟团可以再观察。", 604_800_000),
            ],
        ),
        (
            "示例玩家庚",
            "10007",
            -1,
            vec![
                (-1, "资源团不来，容易把队友节奏带歪。", 7_200_000),
                (-1, "信号很多但执行不一致。", 345_600_000),
            ],
        ),
        (
            "示例玩家壬",
            "10009",
            1,
            vec![
                (1, "愿意补控制，上一把团战保护做得不错。", 42_000),
                (1, "交流少但不乱送，适合稳扎稳打。", 432_000_000),
            ],
        ),
    ];

    cases
        .iter()
        .enumerate()
        .map(|(index, (name, tag, rating, events))| {
            let history = events
                .iter()
                .enumerate()
                .map(|(event_index, (event_rating, text, ago))| RatingEvent {
                    id: format!("mock-loading-event-{index}-{event_index}"),
                    time: now.saturating_sub(*ago).to_string(),
                    game_id: format!("mock-loading-old-{event_index}"),
                    player: display_name(name, tag),
                    rating: *event_rating,
                    label: vote_label(*event_rating).to_string(),
                    text: text.to_string(),
                    source: "Loading 样式预览".to_string(),
                    ..Default::default()
                })
                .collect::<Vec<_>>();
            let latest_text = history
                .first()
                .map(|event| event.text.clone())
                .unwrap_or_default();
            Note {
                id: format!("mock-loading-note-{index}"),
                game_name: name.to_string(),
                tag_line: tag.to_string(),
                rating: *rating,
                label: vote_label(*rating).to_string(),
                text: latest_text,
                history,
                created_at: now.saturating_sub(604_800_000).to_string(),
                updated_at: now.saturating_sub(index as u128 * 1_000).to_string(),
                ..Default::default()
            }
        })
        .collect()
}

fn first_json_text(map: &serde_json::Map<String, Value>, keys: &[&str]) -> String {
    keys.iter()
        .map(|key| json_text(map.get(*key)))
        .find(|v| !v.is_empty())
        .unwrap_or_default()
}

fn json_player_is_bot(map: &serde_json::Map<String, Value>, tag_line: &str) -> bool {
    if normalize_tag(tag_line) == "BOT" {
        return true;
    }
    if ["isBot", "bot", "isAI", "isComputer"]
        .iter()
        .filter_map(|key| map.get(*key))
        .any(json_truthy)
    {
        return true;
    }
    ["playerType", "participantType"]
        .iter()
        .map(|key| json_text(map.get(*key)))
        .any(|value| {
            matches!(
                value.to_ascii_uppercase().as_str(),
                "BOT" | "AI" | "COMPUTER"
            )
        })
}

fn json_truthy(value: &Value) -> bool {
    match value {
        Value::Bool(value) => *value,
        Value::Number(value) => value.as_i64().unwrap_or_default() != 0,
        Value::String(value) => matches!(
            value.trim().to_ascii_lowercase().as_str(),
            "true" | "1" | "bot" | "ai" | "computer"
        ),
        _ => false,
    }
}

fn json_text(value: Option<&Value>) -> String {
    match value {
        Some(Value::String(s)) => clean(s),
        Some(Value::Number(n)) => n.to_string(),
        Some(Value::Bool(v)) => v.to_string(),
        _ => String::new(),
    }
}

fn split_riot_id(value: &str) -> Option<(String, String)> {
    let i = value.rfind('#')?;
    Some((clean(&value[..i]), normalize_tag(&value[i + 1..])))
}

fn clean(value: &str) -> String {
    value.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn normalize_name(value: &str) -> String {
    clean(value).to_lowercase()
}

fn normalize_tag(value: &str) -> String {
    clean(value).trim_start_matches('#').to_uppercase()
}

fn valid_tag(value: &str) -> bool {
    value.len() == 5 && value.chars().all(|c| c.is_ascii_alphanumeric())
}

fn display_name(name: &str, tag: &str) -> String {
    if tag.is_empty() {
        name.to_string()
    } else {
        format!("{name}#{tag}")
    }
}

fn load_store(path: &Path) -> StoreFile {
    let Ok(data) = fs::read_to_string(path) else {
        return StoreFile::default();
    };
    match serde_json::from_str::<StoreFile>(&data) {
        Ok(store) => store,
        Err(_) => {
            let backup = path.with_extension(format!("corrupt.{}.json", now_stamp()));
            let _ = fs::copy(path, backup);
            StoreFile::default()
        }
    }
}

fn write_store_atomic(path: &Path, data: &str) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let tmp = path.with_extension("json.tmp");
    let bak = path.with_extension("json.bak");
    fs::write(&tmp, data).map_err(|e| e.to_string())?;
    if path.exists() {
        let _ = fs::remove_file(&bak);
        fs::rename(path, &bak).map_err(|e| e.to_string())?;
    }
    if let Err(err) = fs::rename(&tmp, path) {
        if bak.exists() {
            let _ = fs::rename(&bak, path);
        }
        return Err(err.to_string());
    }
    Ok(())
}

fn default_store_path() -> PathBuf {
    dirs::config_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join("小本本")
        .join("notes.json")
}

fn normalize_hotkey(value: &str) -> Result<String, String> {
    let hotkey = value.split_whitespace().collect::<String>();
    if hotkey.is_empty() {
        return Err("快捷键不能为空".to_string());
    }
    let upper = hotkey.to_uppercase();
    if is_lol_default_hotkey(&upper) || is_system_reserved_hotkey(&upper) {
        return Err(
            "这个键是英雄联盟、录制工具或系统常用默认键，换一个不冲突的热键。推荐 F7。".to_string(),
        );
    }
    if upper == "F7" {
        return Ok(upper);
    }
    if !hotkey.contains('+') {
        return Err("快捷键需要是 F7，或包含修饰键，例如 Ctrl+Alt+N".to_string());
    }
    if hotkey.len() > 48 {
        return Err("快捷键过长".to_string());
    }
    Ok(hotkey)
}

fn is_lol_default_hotkey(hotkey: &str) -> bool {
    let key = hotkey.split('+').next_back().unwrap_or(hotkey).trim();
    matches!(
        key,
        "F1" | "F2"
            | "F3"
            | "F4"
            | "F5"
            | "F6"
            | "F8"
            | "F9"
            | "F12"
            | "Q"
            | "W"
            | "E"
            | "R"
            | "D"
            | "F"
            | "A"
            | "X"
            | "J"
            | "S"
            | "H"
            | "B"
            | "P"
            | "Y"
            | "G"
            | "V"
            | "N"
            | "U"
            | "T"
            | "Z"
            | "O"
            | "C"
            | "L"
            | "M"
            | "1"
            | "2"
            | "3"
            | "4"
            | "5"
            | "6"
            | "7"
            | "TAB"
            | "SPACE"
            | "ESC"
            | "ESCAPE"
            | "ENTER"
            | "`"
            | "BACKQUOTE"
            | "GRAVE"
            | "ARROWUP"
            | "ARROWDOWN"
            | "ARROWLEFT"
            | "ARROWRIGHT"
    )
}

fn is_system_reserved_hotkey(hotkey: &str) -> bool {
    let parts = hotkey
        .split('+')
        .map(str::trim)
        .filter(|part| !part.is_empty())
        .collect::<Vec<_>>();
    let Some(key) = parts.last() else {
        return true;
    };
    let has_alt = parts.iter().any(|part| *part == "ALT");
    let has_ctrl = parts
        .iter()
        .any(|part| *part == "CTRL" || *part == "CONTROL");
    let has_shift = parts.iter().any(|part| *part == "SHIFT");
    let has_win = parts
        .iter()
        .any(|part| matches!(*part, "WIN" | "WINDOWS" | "META" | "CMD" | "SUPER"));

    has_win
        || matches!(*key, "PRINTSCREEN" | "SYSRQ")
        || (has_alt && matches!(*key, "TAB" | "F4" | "SPACE" | "ENTER"))
        || (has_ctrl && *key == "ESC")
        || (has_ctrl && has_shift && *key == "ESC")
        || (has_shift && *key == "F10")
        || (!has_alt && !has_ctrl && !has_shift && matches!(*key, "F10" | "F11"))
}

fn now_stamp() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis()
}

fn now_string() -> String {
    format!("{}", now_stamp())
}

fn roster_signature(players: &[Player]) -> String {
    let mut parts = players
        .iter()
        .map(|p| {
            format!(
                "{}:{}:{}",
                normalize_name(&p.game_name),
                normalize_tag(&p.tag_line),
                p.puuid
            )
        })
        .collect::<Vec<_>>();
    parts.sort();
    parts.join("\n")
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn test_player(name: &str, tag: &str, puuid: &str, summoner_id: &str) -> Player {
        Player {
            game_name: name.to_string(),
            tag_line: tag.to_string(),
            puuid: puuid.to_string(),
            summoner_id: summoner_id.to_string(),
            display_name: display_name(name, tag),
            ..Default::default()
        }
    }

    fn test_note(id: &str, name: &str, tag: &str, puuid: &str, summoner_id: &str) -> Note {
        Note {
            id: id.to_string(),
            game_name: name.to_string(),
            tag_line: tag.to_string(),
            puuid: puuid.to_string(),
            summoner_id: summoner_id.to_string(),
            ..Default::default()
        }
    }

    #[test]
    fn player_from_value_accepts_summoner_id_only() {
        let value = json!({
            "summonerId": 12345,
            "team": 100
        });

        let player = player_from_value(&value, "LCU 选人", "").expect("player");

        assert_eq!(player.summoner_id, "12345");
        assert_eq!(player.team, "ally");
        assert!(player.game_name.is_empty());
    }

    #[test]
    fn player_from_value_detects_bots_from_tag_and_explicit_flag() {
        let tagged = json!({
            "riotIdGameName": "Kassadin",
            "riotIdTagLine": "BOT",
            "team": 100
        });
        let flagged = json!({
            "summonerName": "Training Dummy",
            "isBot": true,
            "team": 200
        });

        assert!(player_from_value(&tagged, "LCU", "").unwrap().is_bot);
        assert!(player_from_value(&flagged, "LCU", "").unwrap().is_bot);
    }

    #[test]
    fn recordable_snapshot_rejects_entire_bot_match() {
        let mut players = (1..=9)
            .map(|i| test_player(&format!("Player{i}"), &format!("{i:05}"), "", ""))
            .collect::<Vec<_>>();
        let snapshot = Snapshot {
            source: "Live Client".to_string(),
            players: players.clone(),
            ..Default::default()
        };
        assert!(is_recordable_snapshot(&snapshot));

        players[8].tag_line = "BOT".to_string();
        let bot_snapshot = Snapshot {
            source: "Live Client".to_string(),
            players,
            ..Default::default()
        };
        assert!(!is_recordable_snapshot(&bot_snapshot));
    }

    #[test]
    fn notification_state_only_contains_matched_players() {
        let players = (1..=9)
            .map(|i| test_player(&format!("Player{i}"), &format!("{i:05}"), "", ""))
            .collect::<Vec<_>>();
        let snapshot = Snapshot {
            source: "Live Client".to_string(),
            players,
            ..Default::default()
        };
        let no_matches = make_match_toast_state(&[]);
        assert_eq!(no_matches.count, 0);
        assert!(no_matches.players.is_empty());
        assert!(!should_show_match_toast(&snapshot, &[]));

        let player = test_player("Astra", "72149", "", "");
        let matched = PlayerMatch {
            player,
            note: Note {
                rating: 1,
                ..Default::default()
            },
            reason: "Riot ID 命中".to_string(),
        };
        assert!(should_show_match_toast(
            &snapshot,
            std::slice::from_ref(&matched)
        ));
        let state = make_match_toast_state(&[matched]);
        let (title, body) = match_notification_text(&state, "zh-CN");
        assert_eq!(title, "本局遇到评价过的玩家");
        assert!(body.contains("Astra#72149"));

        let (english_title, english_body) = match_notification_text(&state, "en");
        assert_eq!(english_title, "Recorded players are in this match");
        assert!(english_body.contains("Good"));
    }

    #[test]
    fn legacy_settings_enable_game_bar_by_default() {
        let settings: UserSettings = serde_json::from_value(json!({
            "postgameOverlayEnabled": false,
            "matchNotificationEnabled": true
        }))
        .expect("legacy settings");

        assert!(settings.game_bar_enabled);
        assert_eq!(settings.locale, "zh-CN");
    }

    #[test]
    fn migrate_store_removes_saved_bot_games() {
        let human_game = GameRecord {
            id: "human".to_string(),
            players: vec![test_player("Astra", "72149", "", "")],
            ..Default::default()
        };
        let bot_game = GameRecord {
            id: "bot".to_string(),
            players: vec![test_player("Kassadin", "BOT", "", "")],
            ..Default::default()
        };
        let mut store = StoreFile {
            games: vec![human_game, bot_game],
            ..Default::default()
        };

        migrate_store(&mut store);

        assert_eq!(store.games.len(), 1);
        assert_eq!(store.games[0].id, "human");
    }

    #[test]
    fn dedupe_players_merges_partial_lcu_sources() {
        let players = vec![
            Player {
                game_name: "DawnMark".to_string(),
                tag_line: "15501".to_string(),
                display_name: "DawnMark#15501".to_string(),
                team: "ally".to_string(),
                source: "LCU 聊天".to_string(),
                ..Default::default()
            },
            Player {
                game_name: "DawnMark".to_string(),
                summoner_id: "12345".to_string(),
                profile_icon_id: "539".to_string(),
                champion: "Talon".to_string(),
                source: "LCU 选人".to_string(),
                ..Default::default()
            },
        ];

        let deduped = dedupe_players(players);

        assert_eq!(deduped.len(), 1);
        assert_eq!(deduped[0].display_name, "DawnMark#15501");
        assert_eq!(deduped[0].summoner_id, "12345");
        assert_eq!(deduped[0].profile_icon_id, "539");
        assert_eq!(deduped[0].champion, "Talon");
        assert_eq!(deduped[0].team, "ally");
    }

    #[test]
    fn dedupe_players_keeps_same_name_with_different_tags() {
        let players = vec![
            Player {
                game_name: "Astra".to_string(),
                tag_line: "72149".to_string(),
                display_name: "Astra#72149".to_string(),
                ..Default::default()
            },
            Player {
                game_name: "Astra".to_string(),
                tag_line: "00001".to_string(),
                display_name: "Astra#00001".to_string(),
                ..Default::default()
            },
        ];

        assert_eq!(dedupe_players(players).len(), 2);
    }

    #[test]
    fn find_note_index_uses_stable_ids_before_changed_tag() {
        let notes = vec![
            test_note("note-1", "Astra", "00001", "puuid-1", ""),
            test_note("note-2", "DawnMark", "15501", "", "summoner-2"),
        ];

        assert_eq!(
            find_note_index(&notes, "", "Astra", "99999", "puuid-1", ""),
            Some(0)
        );
        assert_eq!(
            find_note_index(&notes, "", "DawnMark", "", "", "summoner-2"),
            Some(1)
        );
    }

    #[test]
    fn match_notes_does_not_name_fallback_when_names_are_ambiguous() {
        let notes = vec![test_note("note-1", "Astra", "", "", "")];
        let players = vec![
            test_player("Astra", "", "", "summoner-1"),
            test_player("Astra", "", "", "summoner-2"),
        ];

        assert!(match_notes(&notes, &players).is_empty());
    }

    #[test]
    fn anonymous_champion_name_does_not_match_a_legacy_note() {
        let notes = vec![test_note("note-1", "战争之影", "", "", "")];
        let mut player = test_player("战争之影", "", "", "");
        player.champion = "战争之影".to_string();
        player.team = "ally".to_string();

        assert!(is_unidentified_champion_player(&player));
        assert!(match_notes(&notes, &[player]).is_empty());
    }

    #[test]
    fn unidentified_player_never_uses_legacy_name_fallback() {
        let notes = vec![test_note("note-1", "战争之影", "", "", "")];
        let mut player = test_player("战争之影", "", "", "");
        player.champion = "Hecarim".to_string();
        player.team = "ally".to_string();

        assert!(!has_identity(&player));
        assert!(match_notes(&notes, &[player]).is_empty());
    }

    #[test]
    fn identity_display_labels_are_not_stable_ids() {
        for tag in ["无 Riot ID", "No Riot ID", "Riot ID 暂未公开"] {
            let player = test_player("战争之影", tag, "", "");
            assert!(!has_identity(&player), "display label was accepted: {tag}");
            assert!(
                match_notes(&[test_note("note-1", "战争之影", tag, "", "")], &[player]).is_empty()
            );
        }
    }

    #[test]
    fn matching_game_index_reuses_preferred_game_with_roster_overlap() {
        let existing_players = (1..=5)
            .map(|i| test_player(&format!("Player{i}"), "", &format!("puuid-{i}"), ""))
            .collect::<Vec<_>>();
        let incoming_players = (1..=9)
            .map(|i| test_player(&format!("Player{i}"), "", &format!("puuid-{i}"), ""))
            .collect::<Vec<_>>();
        let games = vec![GameRecord {
            id: "game-existing".to_string(),
            signature: roster_signature(&existing_players),
            players: existing_players,
            ..Default::default()
        }];

        assert_eq!(
            matching_game_index(
                &games,
                &roster_signature(&incoming_players),
                &incoming_players,
                "game-existing",
            ),
            Some(0)
        );
    }

    #[test]
    fn upsert_rating_event_replaces_same_game_even_if_display_name_changes() {
        let mut history = vec![RatingEvent {
            game_id: "game-1".to_string(),
            player: "Astra#00001".to_string(),
            rating: 1,
            ..Default::default()
        }];

        upsert_rating_event(
            &mut history,
            RatingEvent {
                game_id: "game-1".to_string(),
                player: "Astra#99999".to_string(),
                rating: -1,
                ..Default::default()
            },
        );

        assert_eq!(history.len(), 1);
        assert_eq!(history[0].player, "Astra#99999");
        assert_eq!(history[0].rating, -1);
    }

    #[test]
    fn postgame_overlay_waits_until_foreground_is_not_fullscreen() {
        assert!(should_queue_postgame(true, "roster-1", ""));
        assert!(!should_show_pending_postgame(true, true, "roster-1", ""));
        assert!(should_show_pending_postgame(true, false, "roster-1", ""));
    }

    #[test]
    fn postgame_overlay_does_not_queue_when_disabled_or_already_shown() {
        assert!(!should_queue_postgame(false, "roster-1", ""));
        assert!(!should_queue_postgame(true, "roster-1", "roster-1"));
        assert!(!should_show_pending_postgame(false, false, "roster-1", ""));
    }
}
