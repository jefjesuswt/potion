//! What the Browser pane shows: the project's shared browser (tabs, URL), its last frame and artifacts.
use crate::protocol::browser::{Artifact, BrowserFrame, BrowserState};
use base64::Engine;
use gpui_kit::RenderImage;
use std::sync::Arc;

/// A decoded frame ready to paint, with the page size it was taken at (CSS px).
#[derive(Clone)]
pub struct PaneFrame {
    pub image: Arc<RenderImage>,
    pub width: f32,
    pub height: f32,
}

#[derive(Default)]
pub struct BrowserPaneState {
    /// Project whose browser the pane shows (the active session's folder).
    pub project_dir: Option<String>,
    pub state: Option<BrowserState>,
    pub frame: Option<PaneFrame>,
    /// Newest frame not decoded yet. Only the latest is kept: decoding happens once per paint, so a fast
    /// stream can't pile up work or memory on the UI thread.
    pending: Option<BrowserFrame>,
    /// Frames replaced since the last paint: their textures must be freed (`App::drop_image`).
    pub stale_frames: Vec<Arc<RenderImage>>,
    /// Artifacts of every project with sessions, for the Artifacts page (bottom menu).
    pub library: Vec<Artifact>,
    pub library_loading: bool,
    pub loading: bool,
    pub error: Option<String>,
    /// Size last sent with `browser.watch` (to re-send when the pane resizes).
    pub watched_size: Option<(u32, u32)>,
}

impl std::fmt::Debug for BrowserPaneState {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("BrowserPaneState").field("project_dir", &self.project_dir).field("state", &self.state).finish()
    }
}

impl BrowserPaneState {
    fn is_mine(&self, project_dir: &str) -> bool {
        self.project_dir.as_deref() == Some(project_dir)
    }

    /// Switches the pane to another project: forgets what it showed.
    pub fn show_project(&mut self, project_dir: String) {
        if self.is_mine(&project_dir) {
            return;
        }
        self.project_dir = Some(project_dir);
        self.state = None;
        self.watched_size = None;
        self.pending = None;
        if let Some(f) = self.frame.take() {
            self.stale_frames.push(f.image);
        }
    }

    pub fn apply_state(&mut self, state: BrowserState) {
        if !self.is_mine(&state.project_dir) {
            return;
        }
        if !state.running {
            self.watched_size = None;
            if let Some(f) = self.frame.take() {
                self.stale_frames.push(f.image);
            }
        }
        self.error = state.error.clone();
        self.state = Some(state);
    }

    /// Keeps the newest frame of the active tab; [`Self::decode_pending`] turns it into an image.
    pub fn apply_frame(&mut self, frame: BrowserFrame) {
        if self.is_mine(&frame.project_dir) {
            self.pending = Some(frame);
        }
    }

    /// Decodes the newest frame, if any arrived since the last paint. Bad data is dropped.
    pub fn decode_pending(&mut self) {
        let Some(frame) = self.pending.take() else { return };
        let Some(image) = decode_jpeg(&frame.data) else { return };
        if let Some(old) = self.frame.replace(PaneFrame { image, width: frame.width as f32, height: frame.height as f32 }) {
            self.stale_frames.push(old.image);
        }
    }

    /// A new version from `artifact.changed`: newest first, one row per (project, name).
    pub fn upsert_artifact(&mut self, artifact: Artifact) {
        self.library.retain(|a| !(a.project_dir == artifact.project_dir && a.name == artifact.name));
        self.library.insert(0, artifact);
    }

    pub fn active_url(&self) -> Option<&str> {
        self.state.as_ref()?.active_tab().map(|t| t.url.as_str())
    }
}

/// JPEG (base64) → BGRA frame for GPUI, as `gpui::Image` decodes them.
pub fn decode_jpeg(b64: &str) -> Option<Arc<RenderImage>> {
    let bytes = base64::engine::general_purpose::STANDARD.decode(b64).ok()?;
    let mut rgba = image::load_from_memory_with_format(&bytes, image::ImageFormat::Jpeg).ok()?.into_rgba8();
    for px in rgba.chunks_exact_mut(4) {
        px.swap(0, 2);
    }
    Some(Arc::new(RenderImage::new(vec![image::Frame::new(rgba)])))
}
