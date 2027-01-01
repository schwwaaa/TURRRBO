// src-tauri/src/sidecar.rs
// Launches the bundled Python backend in release mode using std::process::Command.
// The sidecar binary sits next to the main executable inside the .app bundle.

use std::time::Duration;
use tauri::{AppHandle, Manager};
use crate::AppState;

const HEALTH_URL: &str = "http://127.0.0.1:47474/health";
// The first launch is the slowest: macOS checks the new app and the backend
// unpacks itself. Allow two minutes before giving up.
const MAX_RETRIES: u32 = 240;
const RETRY_MS:   u64  = 500;
#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

pub async fn launch_backend(app: AppHandle) -> Result<(), String> {
    let port = {
        let s = app.state::<AppState>();
        let x = *s.sidecar_port.lock().unwrap(); x
    };

    // The model and presets are written while the app runs, so they live in the
    // user's app data folder (~/Library/Application Support/art.turrrbo.app/ on
    // macOS), never inside the .app. Updating the app doesn't delete them.
    let data_dir = app
        .path_resolver()
        .app_data_dir()
        .ok_or("Could not resolve the app data directory")?;

    // Sidecar sits next to the main binary at Contents/MacOS/
    let exe_dir = std::env::current_exe()
        .map_err(|e| format!("Cannot find current exe: {}", e))?;
    let exe_dir = exe_dir.parent()
        .ok_or("Cannot find exe directory")?;

    // Try both the exact triple name and a plain name
    let sidecar_triple = format!("turrrbo-backend-{}", get_target_triple());
    let sidecar_path = exe_dir.join(&sidecar_triple);
    let sidecar_path = if sidecar_path.exists() {
        sidecar_path
    } else {
        exe_dir.join("turrrbo-backend")
    };

    let models_dir  = data_dir.join("models");
    let presets_dir = data_dir.join("presets");
    for dir in [&models_dir, &presets_dir] {
        std::fs::create_dir_all(dir)
            .map_err(|e| format!("Could not create {:?}: {}", dir, e))?;
    }

    println!("[sidecar] exe_dir:     {:?}", exe_dir);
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
        .spawn()
        .map_err(|e| format!("Failed to spawn sidecar {:?}: {}", sidecar_path, e))?;

    // Keep the process handle so stop_backend() can end it when the app quits.
    {
        let s = app.state::<AppState>();
        *s.sidecar_child.lock().unwrap() = Some(child);
    }

    println!("[sidecar] spawned, polling health...");

    let client = reqwest::Client::new();
    for i in 0..MAX_RETRIES {
        tokio::time::sleep(Duration::from_millis(RETRY_MS)).await;
        // If the backend has already quit, waiting longer won't help.
        {
            let s = app.state::<AppState>();
            let mut guard = s.sidecar_child.lock().unwrap();
            if let Some(child) = guard.as_mut() {
                if let Ok(Some(status)) = child.try_wait() {
                    return Err(format!("The backend quit while starting ({})", status));
                }
            }
        }
        if let Ok(r) = client.get(HEALTH_URL).send().await {
            if r.status().is_success() {
                println!("[sidecar] healthy after {}ms", (i + 1) as u64 * RETRY_MS);
                return Ok(());
            }
        }
    }

    Err("The backend took too long to start".into())
}

/// Stops the backend started by launch_backend(), if there is one.
/// On macOS/Linux it sends SIGTERM first: the PyInstaller one-file launcher passes
/// that on to the Python process it started, so both exit. A hard kill
/// (SIGKILL) would only end the launcher and leave the Python process running.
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

    // Windows has no SIGTERM, and kill() would only end the launcher. /T ends the
    // Python process it started as well.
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

fn get_target_triple() -> &'static str {
    #[cfg(all(target_os = "macos", target_arch = "aarch64"))]
    return "aarch64-apple-darwin";
    #[cfg(all(target_os = "macos", target_arch = "x86_64"))]
    return "x86_64-apple-darwin";
    #[cfg(target_os = "windows")]
    return "x86_64-pc-windows-msvc";
    #[cfg(target_os = "linux")]
    return "x86_64-unknown-linux-gnu";
}
