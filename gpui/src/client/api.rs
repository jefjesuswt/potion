//! Shared piece of the typed feature gateways (`BoardApi`, `RoutinesApi`, …): one pending hub call that
//! owns everything it needs, so a view can hold it across an `await`.
use super::ws::HubClient;
use super::HubError;
use serde::de::DeserializeOwned;
use serde::Serialize;
use std::future::Future;
use std::pin::Pin;
use std::sync::Arc;

/// One pending hub call.
pub type Call<T> = Pin<Box<dyn Future<Output = Result<T, HubError>>>>;

/// `msg_type` with `payload` on the hub, answered as `R`.
pub fn hub_call<P, R>(client: &Arc<HubClient>, msg_type: &'static str, payload: P) -> Call<R>
where
    P: Serialize + 'static,
    R: DeserializeOwned + 'static,
{
    let client = Arc::clone(client);
    Box::pin(async move { client.call(msg_type, &payload).await })
}

/// The same call when only success matters (the hub's answer is ignored).
pub fn hub_send<P: Serialize + 'static>(client: &Arc<HubClient>, msg_type: &'static str, payload: P) -> Call<()> {
    let call: Call<serde_json::Value> = hub_call(client, msg_type, payload);
    Box::pin(async move { call.await.map(|_| ()) })
}
