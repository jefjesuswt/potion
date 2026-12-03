//! What plan review asks of the hub (`plans.list`, `plan.*`), as typed calls. Every command answers with
//! the updated plan.
pub use super::api::Call;
use super::api::hub_call;
use super::ws::HubClient;
use crate::protocol::plan::{
    PlanCommentDeletePayload, PlanCommentPayload, PlanEditPayload, PlanIdPayload, PlanRequestChangesPayload, PlanReview,
    PlanVersion, PlanVersionPayload, PlansListPayload,
};
use std::sync::Arc;

pub trait PlanApi {
    fn list(&self) -> Call<Vec<PlanReview>>;
    fn version(&self, payload: PlanVersionPayload) -> Call<PlanVersion>;
    fn comment(&self, payload: PlanCommentPayload) -> Call<PlanReview>;
    fn delete_comment(&self, payload: PlanCommentDeletePayload) -> Call<PlanReview>;
    fn edit(&self, payload: PlanEditPayload) -> Call<PlanReview>;
    fn approve(&self, payload: PlanIdPayload) -> Call<PlanReview>;
    fn request_changes(&self, payload: PlanRequestChangesPayload) -> Call<PlanReview>;
}

pub struct HubPlanApi(pub Arc<HubClient>);

impl PlanApi for HubPlanApi {
    fn list(&self) -> Call<Vec<PlanReview>> {
        hub_call(&self.0, "plans.list", PlansListPayload::default())
    }
    fn version(&self, payload: PlanVersionPayload) -> Call<PlanVersion> {
        hub_call(&self.0, "plan.version", payload)
    }
    fn comment(&self, payload: PlanCommentPayload) -> Call<PlanReview> {
        hub_call(&self.0, "plan.comment", payload)
    }
    fn delete_comment(&self, payload: PlanCommentDeletePayload) -> Call<PlanReview> {
        hub_call(&self.0, "plan.comment.delete", payload)
    }
    fn edit(&self, payload: PlanEditPayload) -> Call<PlanReview> {
        hub_call(&self.0, "plan.edit", payload)
    }
    fn approve(&self, payload: PlanIdPayload) -> Call<PlanReview> {
        hub_call(&self.0, "plan.approve", payload)
    }
    fn request_changes(&self, payload: PlanRequestChangesPayload) -> Call<PlanReview> {
        hub_call(&self.0, "plan.requestChanges", payload)
    }
}
