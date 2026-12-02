//! How a persona looks: shape, colour, coordinator star and role hat (Compose `PersonaLooks`), and how a
//! session state maps to a mascot state.
use super::outfit::{Hat, Outfit};
use super::spec::{legacy_color, MascotState};
use crate::protocol::models::SessionState;
use crate::protocol::persona::PersonaSummary;

#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct MascotLook {
    pub shape: String,
    pub color: String,
    pub primary: bool,
    pub outfit: Outfit,
}

const FALLBACK_COLORS: [&str; 8] = ["teal", "azure", "violet", "orchid", "moss", "ember", "honey", "berry"];

impl MascotLook {
    pub fn of(persona: Option<&PersonaSummary>) -> Self {
        let Some(p) = persona else {
            return Self { shape: "circle".into(), color: "slate".into(), primary: false, outfit: Outfit::default() };
        };
        let color = match p.color.as_deref() {
            Some(c) => legacy_color(c).unwrap_or(c).to_string(),
            None => FALLBACK_COLORS[(java_hash(&p.id) & 0x7fff_ffff) as usize % FALLBACK_COLORS.len()].to_string(),
        };
        let shape = p.shape.clone().unwrap_or_else(|| shape_for_role(&p.role).to_string());
        let outfit = Outfit { hat: hat_for_role(&p.role), ..Outfit::default() };
        Self { shape, color, primary: p.role == "coordinador", outfit }
    }
}

fn shape_for_role(role: &str) -> &'static str {
    match role {
        "coordinador" => "flask",
        "verificador" => "triangle",
        "revisor" => "hexagon",
        _ => "circle",
    }
}

/// One hat per built-in role (ADR 0023); custom roles go bare-headed.
pub fn hat_for_role(role: &str) -> Hat {
    match role {
        "coordinador" => Hat::Captain,
        "worker" => Hat::HardHat,
        "verificador" => Hat::Detective,
        "revisor" => Hat::GradCap,
        _ => Hat::None,
    }
}

/// Kotlin's `String.hashCode()`, so a persona without a colour gets the same fallback as on Android.
fn java_hash(s: &str) -> i32 {
    s.encode_utf16().fold(0i32, |h, c| h.wrapping_mul(31).wrapping_add(c as i32))
}

pub fn mascot_state(status: Option<SessionState>) -> MascotState {
    match status {
        Some(SessionState::Starting) => MascotState::Starting,
        Some(SessionState::Running) => MascotState::Running,
        Some(SessionState::WaitingPermission) => MascotState::WaitingPermission,
        Some(SessionState::Error) => MascotState::Error,
        Some(SessionState::Stopped) => MascotState::Stopped,
        Some(SessionState::Queued | SessionState::Idle) | None => MascotState::Idle,
    }
}
