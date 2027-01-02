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
        None => postral::workspace::default_database()?,
    };
    if !db.is_absolute() || db.file_name().is_none() {
        return Err(io::Error::other("Expected an absolute database path"));
    }
    Ok(db)
}

fn local_document(url: &tauri::Url) -> bool {
    let allowed = matches!(
        url.as_str(),
        "http://tauri.localhost/"
            | "http://tauri.localhost/index.html"
            // Tauri drops index.html. A custom scheme can have an empty path.
            | "tauri://localhost"
            | "tauri://localhost/"
            | "tauri://localhost/index.html"
    );
    diagnostic(if allowed {
        "navigation_local"
    } else {
        "navigation_denied"
    });
    allowed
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
    diagnostic("dispatch");
    let mut db = db.lock().map_err(|_| "Workspace unavailable")?;
    #[cfg(all(target_os = "macos", debug_assertions))]
    let verify = request["op"] == "snapshot" && env::args_os().any(|a| a == "--verify-studio");
    let result = postral::dispatch(&mut db, request)
        .map_err(|_| String::from("Workspace command failed"))?;
    drop(db);
    // The bundled page itself must request the snapshot through the bridge.
    #[cfg(all(target_os = "macos", debug_assertions))]
    if verify {
        if let Some(brands) = result["brands"].as_array() {
            eprintln!("POSTRAL_STUDIO_SNAPSHOT {}", brands.len());
            let app = window.app_handle().clone();
            thread::spawn(move || app.exit(0));
        }
    }
    Ok(result)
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

fn diagnostic(stage: &str) {
    if cfg!(all(target_os = "macos", debug_assertions))
        && env::args_os().any(|a| a == "--verify-studio")
    {
        eprintln!("STUDIO_STAGE {}", postral::redact::redact_line(stage));
    }
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    diagnostic("startup");
    let path = database_path()?;
    let dir = path
        .parent()
        .ok_or_else(|| io::Error::other("Missing workspace directory"))?;
    fs::create_dir_all(dir)?;
    #[cfg(not(target_os = "macos"))]
    let profile = dir.join("WebView2");
    let mut conn = postral::open(&path).map_err(io::Error::other)?;
    let _ = postral::recover_now(&mut conn).map_err(io::Error::other)?;
    let db = Arc::new(Mutex::new(conn));
    let background = env::args_os().any(|arg| arg == "--background");
    let keep_running = !env::args_os().any(|arg| arg == "--exit-on-close");

    let app = tauri::Builder::default()
        .manage(db.clone())
        .invoke_handler(tauri::generate_handler![dispatch])
        .setup(move |app| {
            diagnostic("setup");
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

            diagnostic("tray_ready");
            let builder =
                WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()));
            #[cfg(not(target_os = "macos"))]
            let builder = builder.data_directory(profile);
            #[cfg(all(target_os = "macos", debug_assertions))]
            let builder = if env::args_os().any(|a| a == "--verify-studio") {
                builder.initialization_script(r#"
                    addEventListener('error', () => document.title = 'JS_ERROR');
                    addEventListener('unhandledrejection', () => document.title = 'JS_REJECTION');
                    addEventListener('securitypolicyviolation', e =>
                        document.title = e.effectiveDirective.startsWith('script') ? 'CSP_SCRIPT' : 'CSP_OTHER');
                    addEventListener('DOMContentLoaded', () => {
                        document.title = window.__TAURI__?.core ? 'BRIDGE_PRESENT' : 'BRIDGE_MISSING';
                    });
                "#).on_document_title_changed(|_, title| {
                    match title.as_str() {
                        "JS_ERROR" | "JS_REJECTION" | "CSP_SCRIPT" | "CSP_OTHER"
                        | "BRIDGE_PRESENT" | "BRIDGE_MISSING" => diagnostic(&title),
                        _ => diagnostic("document_title"),
                    }
                }).on_page_load(|_, _| diagnostic("page_load"))
            } else { builder };
            let window = builder
                .title(TIP)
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
            diagnostic("webview_created");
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
    diagnostic("event_loop");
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_bundled_studio_documents_can_navigate() {
        for base in ["tauri://localhost", "http://tauri.localhost"] {
            for path in ["", "/", "/index.html"] {
                assert!(local_document(
                    &tauri::Url::parse(&format!("{base}{path}")).unwrap()
                ));
            }
            for suffix in [
                ".invalid/",
                ":8080/",
                "/other.html",
                "/?external=1",
                "/index.html#other",
            ] {
                assert!(!local_document(
                    &tauri::Url::parse(&format!("{base}{suffix}")).unwrap()
                ));
            }
        }
    }
}
