//! Settings → Hub: the PIN shown to pair a phone and the last pairing error.
use crate::protocol::workspace::PairingInfo;

#[derive(Debug, Default)]
pub struct PairingState {
    pub info: Option<PairingInfo>,
    pub error: Option<String>,
}
