use crate::protocol::persona::{PersonaProfile, UserProfile};
use crate::protocol::requests::PersonaIdPayload;
use crate::i18n::{fill, tr};
use crate::protocol::persona::{PersonaSummary, MEMORY_MAX, USER_MAX};
use crate::protocol::requests::PersonaSavePayload;
use crate::ui::phase4_inputs::{read_textarea, write_textarea};
use crate::ui::settings_knowledge::KnowledgeHost;
use gpui_kit::component::notification::Notification;
use gpui_kit::component::WindowExt;
use crate::ui::shell::ShellView;
use gpui_kit::{Context, Window};
use std::sync::Arc;

impl KnowledgeHost for ShellView {
    fn knowledge_inputs(&self) -> &crate::ui::phase4_inputs::Phase4Inputs {
        &self.phase4_inputs
    }

    fn on_save_user(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let text = read_textarea(&self.phase4_inputs.user_profile, cx);
        if text.chars().count() > USER_MAX {
            self.state.phase4.user_error = Some(fill(
                tr("USER.md exceeds {} characters."),
                &[&USER_MAX.to_string()],
            ));
            cx.notify();
            return;
        }
        self.state.phase4.user_profile = text.clone();
        self.state.phase4.user_error = None;
        let client = Arc::clone(&self.client);
        cx.spawn_in(window, async move |this, cx| {
            let result = client
                .call::<_, serde_json::Value>("user.save", &UserProfile { text })
                .await;
            let _ = this.update_in(cx, |view, window, cx| {
                match result {
                    Ok(_) => {
                        view.state.phase4.user_error = None;
                        window.push_notification(Notification::info(tr("USER.md saved.")), cx);
                    }
                    Err(error) => {
                        window.push_notification(Notification::error(error.to_string()), cx);
                        view.state.phase4.user_error = Some(error.to_string());
                    }
                }
                cx.notify();
            });
        })
        .detach();
    }

    fn on_toggle_persona_memory(&mut self, persona_id: String, window: &mut Window, cx: &mut Context<Self>) {
        if self.state.phase4.knowledge_expanded.as_deref() == Some(persona_id.as_str()) {
            self.state.phase4.knowledge_expanded = None;
            self.state.phase4.knowledge_loading = None;
            self.state.phase4.knowledge_memory_error = None;
            cx.notify();
            return;
        }
        if let Some(cached) = self.state.phase4.persona_profiles.get(&persona_id).cloned() {
            write_textarea(&self.phase4_inputs.knowledge_memory, cached.memory, window, cx);
        }
        self.open_knowledge_persona(persona_id, cx);
    }

    fn on_save_persona_memory(&mut self, persona_id: String, window: &mut Window, cx: &mut Context<Self>) {
        let memory = read_textarea(&self.phase4_inputs.knowledge_memory, cx);
        if memory.chars().count() > MEMORY_MAX {
            self.state.phase4.knowledge_memory_error = Some(fill(
                tr("MEMORY.md exceeds {} characters. Trim it before saving."),
                &[&MEMORY_MAX.to_string()],
            ));
            cx.notify();
            return;
        }
        let Some(mut profile) = self.state.phase4.persona_profiles.get(&persona_id).cloned() else {
            return;
        };
        profile.memory = memory;
        self.state.phase4.knowledge_memory_error = None;
        let saved_profile = profile.clone();
        let client = Arc::clone(&self.client);
        cx.spawn_in(window, async move |this, cx| {
            let payload = PersonaSavePayload { profile, create: false };
            let result = client.call::<_, PersonaSummary>("persona.save", &payload).await;
            let _ = this.update_in(cx, |view, window, cx| {
                match result {
                    Ok(summary) => {
                        view.state.phase4.persona_profiles.insert(summary.id.clone(), saved_profile);
                        if let Some(p) = view.state.personas.iter_mut().find(|p| p.id == summary.id) {
                            *p = summary;
                        }
                        view.state.phase4.knowledge_memory_error = None;
                        window.push_notification(Notification::info(tr("MEMORY.md saved.")), cx);
                    }
                    Err(error) => {
                        view.state.phase4.knowledge_memory_error = Some(error.to_string());
                        window.push_notification(Notification::error(error.to_string()), cx);
                    }
                }
                cx.notify();
            });
        })
        .detach();
    }
}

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
