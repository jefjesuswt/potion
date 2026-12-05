//! SettingsView handlers for the overlay itself (sections, close, edit persona), the appearance and the
//! local services (the shell runs the hub and the search service; the view asks for it).
use crate::protocol::search::SearchControlAction;
use crate::state::app_state::SettingsSection;
use crate::ui::settings::{AppearanceHost, SettingsHost};
use crate::ui::settings_pairing::PairingHost;
use crate::ui::settings_services::LocalServicesHost;
use crate::ui::settings_view::{SettingsEvent, SettingsView};
use gpui_kit::{Context, Window};

impl SettingsHost for SettingsView {
    fn on_select_settings_section(&mut self, section: SettingsSection, cx: &mut Context<Self>) {
        self.section = section;
        cx.emit(SettingsEvent::SelectSection(section));
        cx.notify();
        if section == SettingsSection::Knowledge {
            self.load_memory(cx);
        } else if section == SettingsSection::Hub {
            PairingHost::on_refresh_pairing(self, cx);
        }
    }

    fn on_close_settings(&mut self, cx: &mut Context<Self>) {
        self.open = false;
        cx.emit(SettingsEvent::Close);
        cx.notify();
    }

    fn on_edit_persona_page(&mut self, persona_id: String, cx: &mut Context<Self>) {
        self.open = false;
        cx.emit(SettingsEvent::EditPersona(persona_id));
    }
}

impl AppearanceHost for SettingsView {
    fn on_set_theme(&mut self, pref: crate::theme::pref::ThemePref, cx: &mut Context<Self>) {
        crate::theme::pref::set(pref);
        let dark = pref.is_dark(cx.window_appearance());
        self.context.dark = dark;
        crate::theme::apply_component_theme(dark, cx);
        cx.emit(SettingsEvent::Appearance);
        cx.notify();
    }

    fn on_set_language(&mut self, lang: crate::i18n::Lang, window: &mut Window, cx: &mut Context<Self>) {
        crate::i18n::set_lang(lang);
        crate::ui::kit::relocalize_placeholders(window, cx);
        cx.emit(SettingsEvent::Language);
        cx.notify();
    }

    fn on_set_reduce_motion(&mut self, reduced: bool, cx: &mut Context<Self>) {
        crate::theme::pref::set_reduce_motion(reduced);
        cx.set_reduce_motion(reduced);
        cx.emit(SettingsEvent::Appearance);
        cx.notify();
    }
}

impl LocalServicesHost for SettingsView {
    fn on_start_hub(&mut self, cx: &mut Context<Self>) {
        cx.emit(SettingsEvent::StartHub);
    }

    fn on_stop_hub(&mut self, cx: &mut Context<Self>) {
        cx.emit(SettingsEvent::StopHub);
    }

    fn on_restart_hub(&mut self, cx: &mut Context<Self>) {
        cx.emit(SettingsEvent::RestartHub);
    }

    fn on_check_update(&mut self, cx: &mut Context<Self>) {
        cx.emit(SettingsEvent::CheckUpdate);
    }

    fn on_start_update(&mut self, cx: &mut Context<Self>) {
        cx.emit(SettingsEvent::StartUpdate);
    }

    fn on_control_search(&mut self, action: SearchControlAction, cx: &mut Context<Self>) {
        cx.emit(SettingsEvent::Search(action));
    }
}
