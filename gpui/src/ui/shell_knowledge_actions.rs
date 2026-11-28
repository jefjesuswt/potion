use crate::protocol::persona::{PersonaProfile, UserProfile};
use crate::protocol::requests::PersonaIdPayload;
use crate::ui::phase4_inputs::write_textarea;
use crate::ui::shell::ShellView;
use gpui_kit::{Context, Window};
use std::sync::Arc;

impl ShellView {
    pub fn open_knowledge_persona(&mut self, persona_id: String, cx: &mut Context<Self>) {
        self.state.phase4.knowledge_expanded = Some(persona_id.clone());
        self.state.phase4.knowledge_memory_error = None;
        if !self.state.phase4.persona_profiles.contains_key(&persona_id) {
            self.state.phase4.knowledge_loading = Some(persona_id.clone());
        }
        cx.notify();
        self.refresh_knowledge_persona(persona_id, cx);
    }

    pub fn refresh_knowledge_persona(&mut self, persona_id: String, cx: &mut Context<Self>) {
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let result = client
                .call::<_, PersonaProfile>("persona.get", &PersonaIdPayload { persona_id: persona_id.clone() })
                .await;
            let _ = this.update_in(cx, |view, window, cx| {
                if view.state.phase4.knowledge_loading.as_deref() == Some(persona_id.as_str()) {
                    view.state.phase4.knowledge_loading = None;
                }
                match result {
                    Ok(profile) => {
                        if view.state.phase4.knowledge_expanded.as_deref() == Some(persona_id.as_str()) {
                            write_textarea(&view.phase4_inputs.knowledge_memory, profile.memory.clone(), window, cx);
                        }
                        view.state.phase4.persona_profiles.insert(persona_id, profile);
                    }
                    Err(error) => {
                        if view.state.phase4.knowledge_expanded.as_deref() == Some(persona_id.as_str()) {
                            view.state.phase4.knowledge_memory_error = Some(error.to_string());
                        }
                    }
                }
                cx.notify();
            });
        })
        .detach();
    }

    pub fn load_user_profile(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let client = Arc::clone(&self.client);
        cx.spawn_in(window, async move |this, cx| {
            let empty = serde_json::json!({});
            let result = client.call::<_, UserProfile>("user.get", &empty).await;
            let _ = this.update_in(cx, |view, window, cx| {
                match result {
                    Ok(profile) => {
                        view.state.phase4.user_profile = profile.text.clone();
                        view.state.phase4.user_error = None;
                        write_textarea(
                            &view.phase4_inputs.user_profile,
                            profile.text,
                            window,
                            cx,
                        );
                    }
                    Err(error) => {
                        view.state.phase4.user_error = Some(error.to_string());
                    }
                }
                cx.notify();
            });
        })
        .detach();
    }
}
