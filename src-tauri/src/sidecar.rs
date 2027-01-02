// src-tauri/src/sidecar.rs
// Starts the packed Python backend in release builds and waits until it answers.

use std::fs::File;
use std::net::TcpListener;
use std::path::{Path, PathBuf};
use std::sync::atomic::Ordering;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager};
use crate::commands::{api, client, PORT};
use crate::AppState;

// The first start is the slowest, because macOS and Windows check every new file.
// As long as the backend is running, keep waiting. Only give up after ten minutes.
const GIVE_UP: Duration = Duration::from_secs(600);
#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const BACKEND: &str = if cfg!(windows) { "turrrbo-backend.exe" } else { "turrrbo-backend" };

/// The usual port, or any free one if another program has it.
fn free_port(usual: u16) -> Result<u16, String> {
    TcpListener::bind(("127.0.0.1", usual))
        .or_else(|_| TcpListener::bind(("127.0.0.1", 0)))
        .and_then(|l| l.local_addr())
        .map(|a| a.port())
        .map_err(|e| format!("No free port: {}", e))
}

/// In the Mac app: Contents/Resources/backend. On Windows: binaries\backend, next to TURRRBO.exe.
fn find_backend(app: &AppHandle) -> Result<PathBuf, String> {
    let resources = app.path_resolver().resource_dir().ok_or("Could not find the app's own files")?;
    ["backend", "binaries/backend"].iter()
        .map(|dir| resources.join(dir).join(BACKEND))
        .find(|p| p.exists())
        .ok_or_else(|| format!("The backend is missing from {}", resources.display()))
}

/// The last line the backend wrote, to show the reason in the window.
fn last_line(log: &Path) -> String {
    let text = std::fs::read(log).map(|b| String::from_utf8_lossy(&b).into_owned()).unwrap_or_default();
    text.lines().rev().find(|l| !l.trim().is_empty()).unwrap_or("").trim().chars().take(200).collect()
}

pub async fn launch_backend(app: AppHandle) -> Result<(), String> {
    let port = free_port(PORT.load(Ordering::Relaxed))?;
    PORT.store(port, Ordering::Relaxed);

    // The model and presets are written while the app runs, so they live in the
    // user's app data folder (~/Library/Application Support/art.turrrbo.app/ on
    // macOS), never inside the .app. Updating the app doesn't delete them.
    let data_dir = app
        .path_resolver()
        .app_data_dir()
        .ok_or("Could not resolve the app data directory")?;

    let sidecar_path = find_backend(&app)?;

    let models_dir  = data_dir.join("models");
    let presets_dir = data_dir.join("presets");
    for dir in [&models_dir, &presets_dir] {
        std::fs::create_dir_all(dir)
            .map_err(|e| format!("Could not create {:?}: {}", dir, e))?;
    }

    // Everything the backend says goes here, so a failed start can be explained.
    let log_path = data_dir.join("backend.log");
    let log = File::create(&log_path).map_err(|e| format!("Could not create {:?}: {}", log_path, e))?;
    let log_too = log.try_clone().map_err(|e| e.to_string())?;

    println!("[sidecar] port:        {}", port);
    println!("[sidecar] log:         {:?}", log_path);
    println!("[sidecar] sidecar:     {:?}", sidecar_path);
    println!("[sidecar] models_dir:  {:?}", models_dir);

    let mut command = std::process::Command::new(&sidecar_path);
    // The backend is a command-line program. Without this, Windows opens a black window for it.
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    let child = command
        .args([
            "--port",        &port.to_string(),
            "--models-dir",  models_dir.to_str().unwrap_or(""),
            "--presets-dir", presets_dir.to_str().unwrap_or(""),
        ])
        .stdin(std::process::Stdio::null())
        .stdout(log)
        .stderr(log_too)
        .spawn()
        .map_err(|e| format!("Failed to spawn sidecar {:?}: {}", sidecar_path, e))?;

    // Keep the process handle so stop_backend() can end it when the app quits.
    {
        let s = app.state::<AppState>();
        *s.sidecar_child.lock().unwrap() = Some(child);
    }

    println!("[sidecar] spawned, polling health...");

    let started = Instant::now();
    while started.elapsed() < GIVE_UP {
        tokio::time::sleep(Duration::from_millis(500)).await;
        // If the backend has already quit, waiting longer won't help.
        {
            let s = app.state::<AppState>();
            let mut guard = s.sidecar_child.lock().unwrap();
            if let Some(child) = guard.as_mut() {
                if let Ok(Some(status)) = child.try_wait() {
                    return Err(format!("It quit while starting ({}). {} The details are in {}",
                        status, last_line(&log_path), log_path.display()));
                }
            }
        }
        // Without a time limit, one request that is never answered would wait forever.
        if let Ok(r) = client().get(api("/health")).timeout(Duration::from_secs(5)).send().await {
            if r.status().is_success() {
                println!("[sidecar] healthy after {:.1}s", started.elapsed().as_secs_f32());
                return Ok(());
            }
        }
    }

    Err(format!("It took longer than ten minutes. The details are in {}", log_path.display()))
}

/// Stops the backend started by launch_backend(), if there is one.
/// On macOS and Linux it asks first (SIGTERM) and only ends it by force if that takes too long.
pub fn stop_backend(app: &AppHandle) {
    let state = app.state::<AppState>();
    let mut guard = match state.sidecar_child.lock() {
        Ok(g) => g,
        Err(_) => return,
    };
    let Some(mut child) = guard.take() else { return };

    #[cfg(unix)]
    {
        let _ = std::process::Command::new("kill")
            .args(["-TERM", &child.id().to_string()])
            .status();
        // Give it up to 3 seconds to shut down cleanly.
        for _ in 0..30 {
            if let Ok(Some(_)) = child.try_wait() {
                println!("[sidecar] stopped");
                return;
            }
            std::thread::sleep(Duration::from_millis(100));
        }
    }

    // Windows has no SIGTERM. /T also ends anything the backend started.
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let _ = std::process::Command::new("taskkill")
            .args(["/PID", &child.id().to_string(), "/T", "/F"])
            .creation_flags(CREATE_NO_WINDOW)
            .status();
    }

    let _ = child.kill();
    let _ = child.wait();
    println!("[sidecar] killed");
}
