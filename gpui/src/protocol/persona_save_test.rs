//! persona.save: the hub declares agent, effort, color and shape as optional (absent), not nullable.
//! Sending `null` makes the hub reject the save with `invalid_payload` (seen saving MEMORY.md from Knowledge).
use super::persona::PersonaProfile;

#[test]
fn a_profile_without_optional_fields_omits_them_instead_of_sending_null() {
    let profile: PersonaProfile =
        serde_json::from_str(r#"{"id":"kai","name":"Kai","role":"worker","model":"haiku","memory":"- a"}"#).unwrap();
    let json = serde_json::to_value(&profile).unwrap();
    let obj = json.as_object().unwrap();
    for field in ["agent", "effort", "color", "shape"] {
        assert!(!obj.contains_key(field), "{field} must be omitted, got {:?}", obj.get(field));
    }
    assert_eq!(obj["memory"], "- a");
}
