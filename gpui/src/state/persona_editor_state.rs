//! The persona editor: the profile being edited, its look tabs and its evals.
use crate::protocol::eval::EvalResult;
use crate::protocol::persona::PersonaProfile;

#[derive(Debug, Default)]
pub struct PersonaEditorState {
    pub editing: Option<PersonaProfile>,
    pub creating: bool,
    /// Colour swatches instead of shapes.
    pub color_tab: bool,
    /// The model list unfolded.
    pub models_open: bool,
    pub evals: Option<Vec<EvalResult>>,
    pub evals_loading: bool,
    pub evals_error: Option<String>,
}

impl PersonaEditorState {
    pub fn begin_evals(&mut self) {
        self.evals = None;
        self.evals_loading = true;
        self.evals_error = None;
    }

    pub fn set_evals(&mut self, list: Vec<EvalResult>) {
        self.evals = Some(list);
        self.evals_loading = false;
        self.evals_error = None;
    }

    pub fn fail_evals(&mut self, detail: String) {
        self.evals = None;
        self.evals_loading = false;
        self.evals_error = Some(detail);
    }

    pub fn clear_evals(&mut self) {
        self.evals = None;
        self.evals_loading = false;
        self.evals_error = None;
    }
}
