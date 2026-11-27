use nexus_core::event_engine::{EventSink, NexusEvent};
use tauri::{AppHandle, Emitter};

pub const NEXUS_EVENT_CHANNEL: &str = "nexus://event";

pub struct TauriEventBridge {
    app_handle: AppHandle,
}

impl TauriEventBridge {
    pub fn new(app_handle: AppHandle) -> Self {
        Self { app_handle }
    }
}

impl EventSink for TauriEventBridge {
    fn emit(&self, event: &NexusEvent) {
        if let Err(err) = self.app_handle.emit(NEXUS_EVENT_CHANNEL, event) {
            tracing::debug!("failed to emit nexus event to webview: {err}");
        }
    }
}
