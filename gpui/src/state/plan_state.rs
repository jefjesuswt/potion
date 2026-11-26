//! Plans of the sessions and the open plan document (docs/features/plan-review.md).
use crate::protocol::plan::PlanReview;
use std::collections::HashMap;

/// What the document view shows instead of the rendered plan.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum PlanMode {
    #[default]
    Read,
    /// Diff of the shown version against the one before it.
    Compare,
    /// Raw markdown editor.
    Edit,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PlanDoc {
    pub plan_id: String,
    pub shown: u32,
    pub mode: PlanMode,
    /// Block whose comment box is open.
    pub commenting: Option<usize>,
}

#[derive(Debug, Default)]
pub struct PlanState {
    pub reviews: Vec<PlanReview>,
    pub open: Option<PlanDoc>,
    /// Text of each loaded version, by (plan id, version).
    pub texts: HashMap<(String, u32), String>,
    /// Last error from the hub on a plan command (e.g. `not_pending`), shown in the decision bar.
    pub error: Option<String>,
}

impl PlanState {
    pub fn set_all(&mut self, list: Vec<PlanReview>) {
        self.reviews = list;
    }

    /// Stores a plan; if it is open and a new version arrived, shows that one.
    pub fn upsert(&mut self, review: PlanReview) {
        if let Some(doc) = self.open.as_mut().filter(|d| d.plan_id == review.id) {
            let before = self.reviews.iter().find(|r| r.id == review.id).map(|r| r.latest_version()).unwrap_or(0);
            if review.latest_version() > before {
                doc.shown = review.latest_version();
                doc.mode = PlanMode::Read;
                doc.commenting = None;
            }
        }
        match self.reviews.iter_mut().find(|r| r.id == review.id) {
            Some(existing) => *existing = review,
            None => self.reviews.insert(0, review),
        }
    }

    pub fn for_session(&self, session_id: &str) -> Option<&PlanReview> {
        self.reviews.iter().find(|r| r.session_id == session_id)
    }

    pub fn get(&self, plan_id: &str) -> Option<&PlanReview> {
        self.reviews.iter().find(|r| r.id == plan_id)
    }

    pub fn open_plan(&mut self, plan_id: &str) {
        let Some(latest) = self.get(plan_id).map(|r| r.latest_version()) else { return };
        self.open = Some(PlanDoc { plan_id: plan_id.to_string(), shown: latest, mode: PlanMode::Read, commenting: None });
    }

    pub fn open_review(&self) -> Option<(&PlanReview, &PlanDoc)> {
        let doc = self.open.as_ref()?;
        Some((self.get(&doc.plan_id)?, doc))
    }

    pub fn text(&self, plan_id: &str, version: u32) -> Option<&str> {
        self.texts.get(&(plan_id.to_string(), version)).map(String::as_str)
    }

    /// The version a diff of the shown one compares against.
    pub fn previous_version(&self) -> Option<u32> {
        let (review, doc) = self.open_review()?;
        review.versions.iter().map(|v| v.version).filter(|&v| v < doc.shown).max()
    }

    /// Versions the open document needs and has not loaded: the shown one and the one before it.
    pub fn missing_texts(&self) -> Vec<(String, u32)> {
        let Some((review, doc)) = self.open_review() else { return Vec::new() };
        [Some(doc.shown), self.previous_version()]
            .into_iter()
            .flatten()
            .filter(|&v| self.text(&review.id, v).is_none())
            .map(|v| (review.id.clone(), v))
            .collect()
    }
}
