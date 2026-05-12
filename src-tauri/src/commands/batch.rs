//! Tauri commands for the Batch Processing page.
//!
//! `start_batch` returns a job id and spawns a blocking task that
//! drives `core::batch::run`. Progress + per-file status events flow
//! back through `AppHandle::emit` so the frontend can update each
//! row reactively without polling.
//!
//! `cancel_batch` flips a shared `AtomicBool` keyed by job id; the
//! batch runner short-circuits new files (in-flight files complete
//! their current stage). Multiple concurrent jobs are supported in
//! principle, but the UI only drives one at a time.

use crate::core::batch::{run, BatchOutput, BatchReport, BatchSettings, FileProgress, FileResult};
use crate::error::AppResult;
use once_cell::sync::Lazy;
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter};

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StartBatchInput {
    pub files: Vec<PathBuf>,
    pub settings: BatchSettings,
    pub output: BatchOutput,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StartBatchResult {
    pub job_id: String,
}

static CANCEL_FLAGS: Lazy<Mutex<HashMap<String, Arc<AtomicBool>>>> =
    Lazy::new(|| Mutex::new(HashMap::new()));

fn new_job_id() -> String {
    use std::time::{SystemTime, UNIX_EPOCH};
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    format!("batch_{:x}", nanos)
}

#[tauri::command]
pub fn start_batch(app: AppHandle, input: StartBatchInput) -> AppResult<StartBatchResult> {
    let job_id = new_job_id();
    let cancel = Arc::new(AtomicBool::new(false));
    CANCEL_FLAGS
        .lock()
        .map(|mut m| m.insert(job_id.clone(), cancel.clone()))
        .ok();

    let app_clone = app.clone();
    let job_id_clone = job_id.clone();
    let files = input.files.clone();
    let settings = input.settings;
    let output = input.output;

    // Move the actual run off the IPC thread — rayon does the CPU
    // work but the call into `run` itself blocks until every file
    // finishes. `std::thread::spawn` plus emit events as we go.
    std::thread::spawn(move || {
        let app_for_progress = app_clone.clone();
        let job_for_progress = job_id_clone.clone();
        let progress = Arc::new(move |p: FileProgress| {
            let _ = app_for_progress.emit(
                "batch:file-progress",
                json!({
                    "jobId": job_for_progress,
                    "source": p.source,
                    "percent": p.percent,
                    "stage": p.stage,
                }),
            );
        }) as Arc<crate::core::batch::ProgressCallback>;

        let _ = app_clone.emit(
            "batch:started",
            json!({ "jobId": job_id_clone, "fileCount": files.len() }),
        );

        let report: BatchReport = run(files, settings, output, cancel.clone(), progress);

        for r in &report.results {
            emit_file_result(&app_clone, &job_id_clone, r);
        }
        let _ = app_clone.emit(
            "batch:completed",
            json!({
                "jobId": job_id_clone,
                "cancelled": report.cancelled,
                "successes": report.results.iter().filter(|r| r.error.is_none()).count(),
                "failures": report.results.iter().filter(|r| r.error.is_some()).count(),
            }),
        );

        CANCEL_FLAGS.lock().map(|mut m| m.remove(&job_id_clone)).ok();
    });

    Ok(StartBatchResult { job_id })
}

fn emit_file_result(app: &AppHandle, job_id: &str, r: &FileResult) {
    let kind = if r.error.is_some() {
        "batch:file-failed"
    } else {
        "batch:file-done"
    };
    let _ = app.emit(
        kind,
        json!({
            "jobId": job_id,
            "source": r.source,
            "output": r.output,
            "bytesWritten": r.bytes_written,
            "error": r.error,
            "elapsedMs": r.elapsed_ms,
        }),
    );
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CancelBatchInput {
    pub job_id: String,
}

#[tauri::command]
pub fn cancel_batch(input: CancelBatchInput) -> AppResult<bool> {
    if let Ok(map) = CANCEL_FLAGS.lock() {
        if let Some(flag) = map.get(&input.job_id) {
            flag.store(true, Ordering::Relaxed);
            log::info!("batch {} cancellation requested", input.job_id);
            return Ok(true);
        }
    }
    Ok(false)
}
