//! A persona's profile and evals on the hub (`persona.get`, `persona.save`, `evals.list`), as typed calls.
//! Used by the persona editor and by Settings → Knowledge (each persona's MEMORY.md).
pub use super::api::Call;
use super::api::hub_call;
use super::ws::HubClient;
use crate::protocol::eval::EvalResult;
use crate::protocol::persona::{PersonaProfile, PersonaSummary};
use crate::protocol::requests::{EvalsListPayload, PersonaIdPayload, PersonaSavePayload};
use std::sync::Arc;

pub trait PersonaApi {
    fn profile(&self, persona_id: String) -> Call<PersonaProfile>;
    /// Creates (`create`) or updates a persona; the hub answers with its summary.
    fn save(&self, profile: PersonaProfile, create: bool) -> Call<PersonaSummary>;
    fn evals(&self, persona_id: String) -> Call<Vec<EvalResult>>;
}

pub struct HubPersonaApi(pub Arc<HubClient>);

impl PersonaApi for HubPersonaApi {
    fn profile(&self, persona_id: String) -> Call<PersonaProfile> {
        hub_call(&self.0, "persona.get", PersonaIdPayload { persona_id })
    }
    fn save(&self, profile: PersonaProfile, create: bool) -> Call<PersonaSummary> {
        hub_call(&self.0, "persona.save", PersonaSavePayload { profile, create })
    }
    fn evals(&self, persona_id: String) -> Call<Vec<EvalResult>> {
        hub_call(&self.0, "evals.list", EvalsListPayload { persona_id: Some(persona_id) })
    }
}
