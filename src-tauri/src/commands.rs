// src-tauri/src/commands.rs
use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicU16, Ordering};
use std::time::Duration;
use tauri::State;
use crate::AppState;

/// Where the backend listens. sidecar.rs changes it if something else has this port.
pub static PORT: AtomicU16 = AtomicU16::new(47474);

/// The backend is on this computer, so a proxy or VPN setting must never apply to it.
pub fn client() -> reqwest::Client {
    reqwest::Client::builder().no_proxy().build().unwrap_or_default()
}
pub fn api(path: &str) -> String { format!("http://127.0.0.1:{}{}", PORT.load(Ordering::Relaxed), path) }

// ── Types ─────────────────────────────────────────────────────────────────────

#[derive(Debug, Serialize, Deserialize)]
pub struct GenerateRequest {
    pub model_id: String,
    /// Passed through as it is. The backend checks every value, so a new control
    /// doesn't need a change here.
    pub params: serde_json::Value,
    pub style_route: Option<String>,
    pub text_prompt: Option<String>,
    pub clip_steps: u32,
    pub clip_lr: f32,
    pub output_dir: Option<String>,
    pub session_note: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct GenerateResponse {
    pub ok: bool,
    pub output_image: Option<String>,
    pub preview_image: Option<String>,
    pub model_id: String,
    pub run_id: String,
    pub timing_ms: u64,
    pub warnings: Vec<String>,
    pub error: Option<String>,
    pub effective_params: Option<serde_json::Value>,
    pub clip_guided: bool,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct ModelInfo {
    pub id: String,
    pub name: String,
    pub description: String,
    pub resolution: u32,
    pub category: String,
    pub provenance: String,
    pub checkpoint_file: String,
    pub recommended_psi: f32,
    pub tags: Vec<String>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct BackendStatus {
    pub healthy: bool,
    pub gpu_available: bool,
    pub device: String,
    pub loaded_model: Option<String>,
    pub version: String,
    pub clip_available: bool,
}

// ── Commands ──────────────────────────────────────────────────────────────────

#[tauri::command]
pub async fn generate_image(
    state: State<'_, AppState>,
    request: GenerateRequest,
) -> Result<GenerateResponse, String> {
    // Ask the backend itself if startup hasn't been confirmed yet. A slow first
    // launch must not leave Generate disabled for the rest of the session.
    let ready = *state.sidecar_ready.lock().unwrap();
    let ready = ready || get_backend_status(state.clone()).await.map(|s| s.healthy).unwrap_or(false);
    if ready {
        *state.sidecar_ready.lock().unwrap() = true;
    }
    if !ready {
        return Ok(GenerateResponse {
            ok: false, output_image: None, preview_image: None,
            model_id: request.model_id, run_id: String::new(),
            timing_ms: 0, warnings: vec![],
            error: Some("Backend not ready".into()),
            effective_params: None, clip_guided: false,
        });
    }
    let resp = client().post(api("/generate")).json(&request).send().await
        .map_err(|e| format!("Request failed: {}", e))?;
    resp.json::<GenerateResponse>().await
        .map_err(|e| format!("Parse error: {}", e))
}

#[tauri::command]
pub async fn list_models(_state: State<'_, AppState>) -> Result<Vec<ModelInfo>, String> {
    let resp = client().get(api("/models")).send().await
        .map_err(|e| format!("Request failed: {}", e))?;
    resp.json::<Vec<ModelInfo>>().await.map_err(|e| format!("Parse error: {}", e))
}

// ── Model downloads (the backend does the work) ───────────────────────────────

async fn model_call(req: reqwest::RequestBuilder) -> Result<serde_json::Value, String> {
    let resp = req.send().await.map_err(|e| format!("Request failed: {}", e))?;
    resp.json::<serde_json::Value>().await.map_err(|e| format!("Parse error: {}", e))
}

/// Cuts the subject out of a finished image. Returns {ok, path, error}.
#[tauri::command]
pub async fn cut_out(run_id: String) -> Result<serde_json::Value, String> {
    model_call(client().post(api("/cutout")).json(&serde_json::json!({ "run_id": run_id }))).await
}

#[tauri::command]
pub async fn list_catalog() -> Result<serde_json::Value, String> {
    model_call(client().get(api("/catalog"))).await
}

#[tauri::command]
pub async fn start_model_download(model_id: String) -> Result<serde_json::Value, String> {
    model_call(client().post(api(&format!("/models/{}/download", model_id)))).await
}

#[tauri::command]
pub async fn cancel_model_download(model_id: String) -> Result<serde_json::Value, String> {
    model_call(client().post(api(&format!("/models/{}/cancel", model_id)))).await
}

#[tauri::command]
pub async fn get_model_info(model_id: String) -> Result<ModelInfo, String> {
    let resp = client().get(api(&format!("/models/{}", model_id))).send().await
        .map_err(|e| format!("Request failed: {}", e))?;
    resp.json::<ModelInfo>().await.map_err(|e| format!("Parse error: {}", e))
}

#[tauri::command]
pub async fn get_layer_count(model_id: String) -> Result<u32, String> {
    let resp = client().get(api(&format!("/models/{}/layer-count", model_id))).send().await
        .map_err(|e| format!("Request failed: {}", e))?;
    let data: serde_json::Value = resp.json().await.map_err(|e| format!("Parse error: {}", e))?;
    Ok(data["layer_count"].as_u64().unwrap_or(18) as u32)
}

#[tauri::command]
pub async fn list_style_routes() -> Result<serde_json::Value, String> {
    let resp = client().get(api("/style-routes")).send().await
        .map_err(|e| format!("Request failed: {}", e))?;
    resp.json::<serde_json::Value>().await.map_err(|e| format!("Parse error: {}", e))
}

#[tauri::command]
pub async fn list_templates() -> Result<serde_json::Value, String> {
    let resp = client().get(api("/templates")).send().await
        .map_err(|e| format!("Request failed: {}", e))?;
    resp.json::<serde_json::Value>().await.map_err(|e| format!("Parse error: {}", e))
}

#[tauri::command]
pub async fn list_presets() -> Result<serde_json::Value, String> {
    let resp = client().get(api("/presets")).send().await
        .map_err(|e| format!("Request failed: {}", e))?;
    resp.json::<serde_json::Value>().await.map_err(|e| format!("Parse error: {}", e))
}

#[tauri::command]
pub async fn save_preset(preset: serde_json::Value) -> Result<serde_json::Value, String> {
    let resp = client().post(api("/presets")).json(&preset).send().await
        .map_err(|e| format!("Request failed: {}", e))?;
    resp.json::<serde_json::Value>().await.map_err(|e| format!("Parse error: {}", e))
}

#[tauri::command]
pub async fn get_backend_status(state: State<'_, AppState>) -> Result<BackendStatus, String> {
    let resp = client().get(api("/health")).timeout(Duration::from_secs(5)).send().await.map_err(|e| {
        match state.sidecar_error.lock().unwrap().as_ref() {
            Some(msg) => format!("BACKEND_FAILED:{}", msg),
            None => format!("Request failed: {}", e),
        }
    })?;
    resp.json::<BackendStatus>().await.map_err(|e| format!("Parse error: {}", e))
}

#[tauri::command]
pub async fn open_output_folder(path: String) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    std::process::Command::new("open").arg(&path).spawn().map_err(|e| e.to_string())?;
    #[cfg(target_os = "windows")]
    std::process::Command::new("explorer").arg(&path).spawn().map_err(|e| e.to_string())?;
    #[cfg(target_os = "linux")]
    std::process::Command::new("xdg-open").arg(&path).spawn().map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub async fn export_image(source_path: String) -> Result<Option<String>, String> {
    use tauri::api::dialog::blocking::FileDialogBuilder;
    let dest = FileDialogBuilder::new()
        .set_title("Export Image")
        .add_filter("PNG Image", &["png"])
        .save_file();
    match dest {
        Some(dest_path) => {
            std::fs::copy(&source_path, &dest_path)
                .map_err(|e| format!("Copy failed: {}", e))?;
            Ok(Some(dest_path.to_string_lossy().into_owned()))
        }
        None => Ok(None),
    }
}

#[tauri::command]
pub async fn pick_export_path(_app: tauri::AppHandle) -> Result<Option<String>, String> {
    Ok(None)
}

#[tauri::command]
pub async fn load_preset(preset_id: String) -> Result<serde_json::Value, String> {
    let resp = client().get(api(&format!("/presets/{}", preset_id))).send().await
        .map_err(|e| format!("Request failed: {}", e))?;
    resp.json::<serde_json::Value>().await.map_err(|e| format!("Parse error: {}", e))
}
