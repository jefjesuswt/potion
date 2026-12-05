//! Artifacts page and viewer: every project's artifacts, their previews and the viewer's own browser.
use crate::protocol::browser::{Artifact, BrowserFrame, BrowserState, ARTIFACT_VIEWER};
use crate::state::browser_state::{decode_image, BrowserPaneState};
use gpui_kit::RenderImage;
use std::collections::HashMap;
use std::sync::Arc;

/// (project folder, artifact name).
pub type ArtifactKey = (String, String);

#[derive(Default)]
pub struct ArtifactsState {
    /// Newest version first; one entry per artifact.
    pub library: Vec<Artifact>,
    pub loading: bool,
    /// Preview of each artifact and the version it shows.
    pub thumbs: HashMap<ArtifactKey, (u32, Arc<RenderImage>)>,
    /// The viewer's browser (`ARTIFACT_VIEWER`), separate from the projects' shared browsers.
    pub viewer: BrowserPaneState,
}

impl std::fmt::Debug for ArtifactsState {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("ArtifactsState").field("library", &self.library.len()).finish()
    }
}

pub fn key_of(a: &Artifact) -> ArtifactKey {
    (a.project_dir.clone(), a.name.clone())
}

impl ArtifactsState {
    pub fn set_library(&mut self, mut list: Vec<Artifact>) {
        list.sort_by_key(|a| std::cmp::Reverse(a.versions.last().map_or(0, |v| v.created_at)));
        self.library = list;
        self.loading = false;
    }

    /// A new version from `artifact.changed`: moves to the top (its preview is refetched).
    pub fn upsert(&mut self, artifact: Artifact) {
        self.library.retain(|a| key_of(a) != key_of(&artifact));
        self.library.insert(0, artifact);
    }

    /// One project's list (`artifacts.list`), replacing what the library had for that folder.
    pub fn merge_project(&mut self, project_dir: &str, list: Vec<Artifact>) {
        let mut all: Vec<Artifact> = self.library.drain(..).filter(|a| a.project_dir != project_dir).collect();
        all.extend(list);
        let loading = self.loading;
        self.set_library(all);
        self.loading = loading;
    }

    /// Artifacts a session published (any of their versions), newest first: the Agent tab's "Outputs".
    pub fn outputs_of(&self, session_id: &str) -> Vec<&Artifact> {
        self.library.iter().filter(|a| a.versions.iter().any(|v| v.session_id.as_deref() == Some(session_id))).collect()
    }

    pub fn find(&self, key: &ArtifactKey) -> Option<&Artifact> {
        self.library.iter().find(|a| &key_of(a) == key)
    }

    /// Artifacts whose preview is missing or older than their latest version.
    pub fn stale_thumbs(&self) -> Vec<ArtifactKey> {
        self.library
            .iter()
            .filter(|a| self.thumbs.get(&key_of(a)).is_none_or(|(v, _)| *v != a.latest))
            .map(key_of)
            .collect()
    }

    /// Keeps a PNG preview (base64); returns the replaced image so its texture can be freed.
    pub fn set_thumb(&mut self, key: ArtifactKey, version: u32, png_b64: &str) -> Option<Arc<RenderImage>> {
        let image = decode_image(png_b64, image::ImageFormat::Png)?;
        self.thumbs.insert(key, (version, image)).map(|(_, old)| old)
    }

    pub fn apply_state(&mut self, state: &BrowserState) {
        if state.project_dir == ARTIFACT_VIEWER {
            self.viewer.apply_state(state.clone());
        }
    }

    pub fn apply_frame(&mut self, frame: &BrowserFrame) -> bool {
        let mine = frame.project_dir == ARTIFACT_VIEWER;
        if mine {
            self.viewer.apply_frame(frame.clone());
        }
        mine
    }
}
