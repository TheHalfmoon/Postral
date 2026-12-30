#![cfg_attr(target_os = "windows", windows_subsystem = "windows")]
#![forbid(unsafe_code)]

use rusqlite::Connection;
use serde_json::Value;
use std::{
    env, fs, io,
    path::PathBuf,
    sync::{Arc, Mutex, mpsc},
    thread,
    time::Duration,
};
use tauri::{
    AppHandle, Manager, RunEvent, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
    WindowEvent,
    menu::{CheckMenuItem, Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    webview::NewWindowResponse,
};

type Database = Arc<Mutex<Connection>>;
const TIP: &str = "Postral · Local rehearsal";

fn database_path() -> Result<PathBuf, io::Error> {
    let db = match env::var_os("POSTRAL_DB") {
        Some(file) => PathBuf::from(file),
        None => PathBuf::from(
            env::var_os("LOCALAPPDATA").ok_or_else(|| io::Error::other("Missing LOCALAPPDATA"))?,
        )
        .join("Postral")
        .join("postral.db"),
    };
    if !db.is_absolute() || db.file_name().is_none() {
        return Err(io::Error::other("Expected an absolute database path"));
    }
    Ok(db)
}

fn local_document(url: &tauri::Url) -> bool {
    matches!(
        url.as_str(),
        "http://tauri.localhost/"
            | "http://tauri.localhost/index.html"
            | "tauri://localhost/"
            | "tauri://localhost/index.html"
    )
}

// Expose only the studio contract. Backup paths, scheduler controls and shell access
// never come from web content.
#[tauri::command]
fn dispatch(
    window: WebviewWindow,
    db: State<'_, Database>,
    request: Value,
) -> Result<Value, String> {
    if window.label() != "main"
        || !matches!(
            request.get("op").and_then(Value::as_str),
            Some("snapshot" | "brand" | "draft" | "edit" | "approve" | "schedule" | "cancel")
        )
    {
        return Err("Unsupported studio command".into());
    }
    let mut db = db.lock().map_err(|_| "Workspace unavailable")?;
    postral::dispatch(&mut db, request).map_err(|_| "Workspace command failed".into())
}

fn show(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

fn scheduler(app: AppHandle, db: Database, stop: mpsc::Receiver<()>) {
    let mut failed = false;
    loop {
        let ok = db.lock().is_ok_and(|mut db| postral::tick(&mut db).is_ok());
        if failed == ok {
            failed = !ok;
            let handle = app.clone();
            // Never wait on a UI operation while holding the database or shutting down.
            let _ = app.run_on_main_thread(move || {
                if let Some(tray) = handle.tray_by_id("postral") {
                    let _ = tray.set_tooltip(Some(if failed {
                        "Postral · Scheduler error, retrying"
                    } else {
                        TIP
                    }));
                }
            });
        }
        match stop.recv_timeout(Duration::from_secs(3)) {
            Err(mpsc::RecvTimeoutError::Timeout) => (),
            _ => break,
        }
    }
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let path = database_path()?;
    let dir = path
        .parent()
        .ok_or_else(|| io::Error::other("Missing workspace directory"))?;
    fs::create_dir_all(dir)?;
    let profile = dir.join("WebView2");
    let db = Arc::new(Mutex::new(postral::open(&path).map_err(io::Error::other)?));
    let background = env::args_os().any(|arg| arg == "--background");
    let keep_running = !env::args_os().any(|arg| arg == "--exit-on-close");

    let app = tauri::Builder::default()
        .manage(db.clone())
        .invoke_handler(tauri::generate_handler![dispatch])
        .setup(move |app| {
            let open = MenuItem::with_id(app, "show", "Show Postral", true, None::<&str>)?;
            let keep = CheckMenuItem::with_id(
                app,
                "keep",
                "Keep running on close",
                true,
                keep_running,
                None::<&str>,
            )?;
            let quit = MenuItem::with_id(app, "quit", "Quit Postral", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&open, &keep, &quit])?;
            let icon = app
                .default_window_icon()
                .ok_or_else(|| io::Error::other("Missing Postral icon"))?;
            TrayIconBuilder::with_id("postral")
                .icon(icon.clone())
                .tooltip(TIP)
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id().as_ref() {
                    "show" => show(app),
                    "quit" => app.exit(0),
                    _ => (),
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        show(tray.app_handle());
                    }
                })
                .build(app)?;

            let window =
                WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                    .title(TIP)
                    .data_directory(profile)
                    .inner_size(1180., 800.)
                    .min_inner_size(420., 500.)
                    .center()
                    .visible(!background)
                    .devtools(false)
                    .disable_drag_drop_handler()
                    .on_navigation(local_document)
                    .on_new_window(|_, _| NewWindowResponse::Deny)
                    .build()?;
            let handle = app.handle().clone();
            window.on_window_event(move |event| {
                if let WindowEvent::CloseRequested { api, .. } = event
                    && keep.is_checked().unwrap_or(false)
                    && let Some(window) = handle.get_webview_window("main")
                    && window.hide().is_ok()
                {
                    api.prevent_close();
                }
            });
            Ok(())
        })
        .build(tauri::generate_context!())?;

    let (stop, shutdown) = mpsc::channel();
    let handle = app.handle().clone();
    let mut worker = Some(
        thread::Builder::new()
            .name("postral-scheduler".into())
            .spawn(move || scheduler(handle, db, shutdown))?,
    );
    app.run(move |_, event| {
        if let RunEvent::Exit = event {
            let _ = stop.send(());
            if let Some(worker) = worker.take() {
                let _ = worker.join();
            }
        }
    });
    Ok(())
}
