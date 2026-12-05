//! Content of each settings section (Compose `SettingsSections.kt`). Rows that the hub can't change
//! from the app yet show their value or a "Soon" tag, like in Compose.
use crate::i18n::{lang, tr, Lang};
use crate::state::app_state::SettingsSection;
use crate::ui::settings::SettingsPage;
use crate::theme::pref::ThemePref;
use crate::theme::theme_colors;
use crate::theme::PotionColors;
use crate::ui::chat::model_labels::provider_label;
use crate::ui::kit::{page_section, pill, pill_button, segment, setting_row, soon_tag, PillSize, PillVariant, SegmentLook, Tone};
use crate::ui::mascot::persona_mascot;
use crate::ui::playful::{mode as playful_mode, PlayfulMode};
use gpui_kit::base::TestSupportExt;
use gpui_kit::InteractiveElement;
use crate::ui::settings::SettingsHost;
use crate::ui::settings_knowledge::render_knowledge_section;
use crate::ui::settings_pairing::pairing_section;
use crate::ui::settings_services::local_services_section;
use crate::ui::sidebar_state::role_label;
use gpui_kit::component::switch::Switch;
use gpui_kit::{div, px, AnyElement, Context, IntoElement, ParentElement, SharedString, Styled, Window};

fn value(text: impl Into<SharedString>, c: PotionColors) -> Option<AnyElement> {
    Some(div().text_color(c.muted).child(text.into()).into_any_element())
}

fn detail(text: &'static str) -> Option<SharedString> {
    Some(tr(text).into())
}

/// Segmented choice (Compose `SettingChoices`).
fn choices<V: SettingsHost, const N: usize>(
    id: &'static str,
    options: [(&'static str, bool); N],
    on_pick: impl Fn(&mut V, usize, &mut Window, &mut Context<V>) + Clone + 'static,
    cx: &mut Context<V>,
) -> Option<AnyElement> {
    let row = div().flex().gap(px(4.0)).children(options.into_iter().enumerate().map(|(ix, (label, on))| {
        let pick = on_pick.clone();
        segment((id, ix), label, on, SegmentLook::Ghost, None).on_click(cx.listener(move |v, _, w, cx| pick(v, ix, w, cx)))
    }));
    Some(row.into_any_element())
}

pub fn render_section<V: SettingsHost>(host: &V, state: &SettingsPage, section: SettingsSection, cx: &mut Context<V>) -> Vec<AnyElement> {
    let dark = state.dark_mode;
    let c = theme_colors(dark);
    match section {
        SettingsSection::Knowledge => render_knowledge_section(host, state, cx),
        SettingsSection::General => {
            let now = crate::theme::pref::current();
            let theme = choices("theme_choice", ThemePref::ALL.map(|p| (tr(p.label()), p == now)), |v: &mut V, ix, _, cx| {
                v.on_set_theme(ThemePref::ALL[ix], cx)
            }, cx);
            let es = lang() == Lang::Es;
            let language = choices("lang_choice", [("English", !es), ("Español", es)], |v: &mut V, ix, w, cx| {
                v.on_set_language(if ix == 1 { Lang::Es } else { Lang::En }, w, cx)
            }, cx);
            let playful_now = playful_mode::current();
            let playful = choices("playful_choice", PlayfulMode::ALL.map(|m| (tr(m.label()), m == playful_now)), |_: &mut V, ix, _, cx| {
                playful_mode::set(PlayfulMode::ALL[ix]);
                cx.notify();
            }, cx)
            .map(|e| div().id("settings_playful_mode").child(e).test_support().into_any_element());
            let reduced = cx.reduce_motion() || crate::theme::pref::reduce_motion();
            let weak = cx.weak_entity();
            let reduce_motion = Some(
                Switch::new("reduce_motion_toggle")
                    .checked(reduced)
                    .accessibility_label(tr("Reduce motion"))
                    .on_change(move |checked, _, cx| {
                        let _ = weak.update(cx, |v, cx| v.on_set_reduce_motion(*checked, cx));
                    })
                    .into_any_element(),
            );
            vec![
                page_section("Appearance", None, vec![
                    setting_row(tr("Theme"), detail("Follow the system, or always light or dark"), theme, c),
                    setting_row(tr("Language"), detail("English, or Spanish as a translation"), language, c),
                    setting_row(tr("Reduce motion"), detail("Softer breathing, no bounces or idle gestures"), reduce_motion, c),
                    setting_row(tr("Playful mode"), detail("How the mascots react when you save or approve"), playful, c),
                ], c).into_any_element(),
                page_section("Coming soon", None, vec![setting_row(tr("Keyboard shortcuts"), None, Some(soon_tag(c).into_any_element()), c)], c).into_any_element(),
            ]
        }
        SettingsSection::Providers => {
            let mut runtimes: Vec<(String, usize)> = Vec::new();
            for m in state.models.iter() {
                match runtimes.iter_mut().find(|(r, _)| *r == m.runtime) {
                    Some((_, n)) => *n += 1,
                    None => runtimes.push((m.runtime.clone(), 1)),
                }
            }
            let rows = runtimes
                .into_iter()
                .map(|(r, n)| setting_row(provider_label(&r).to_string(), Some(format!("{n} {}", tr("models")).into()), None, c))
                .collect();
            vec![page_section("Agent runtimes", Some("Who runs the agents. Each runtime has its own concurrency limit and model catalog."), rows, c).into_any_element()]
        }
        SettingsSection::Personas => {
            let rows = state
                .personas
                .iter()
                .enumerate()
                .map(|(ix, p)| {
                    let pid = p.id.clone();
                    div()
                        .py(px(10.0))
                        .flex()
                        .items_center()
                        .gap(px(12.0))
                        .child(persona_mascot(p, 32.0, dark, None))
                        .child(setting_row(p.name.clone(), Some(format!("{} · {}", role_label(&p.role), p.model).into()), None, c))
                        .child(
                            pill_button(("settings_edit_persona", ix), tr("Edit"), PillVariant::Ghost)
                                .on_click(cx.listener(move |v, _, _, cx| v.on_edit_persona_page(pid.clone(), cx))),
                        )
                        .into_any_element()
                })
                .collect();
            vec![page_section("Personas", Some("Each persona has a soul, a memory and a model. The coordinator splits the work; the rest build, review and verify."), rows, c).into_any_element()]
        }
        SettingsSection::Sessions => vec![page_section("Limits", Some("Each runtime has its own concurrency limit so they don't block each other."), vec![
            setting_row(tr("Concurrent sessions per runtime"), detail("Configure runtimeLimits in config.yaml; extras wait in their runtime's queue"), value(tr("config.yaml"), c), c),
            setting_row(tr("Max turns per session"), detail("Worker 60 · Verifier 25 · Coordinator 40. Stops loops before they eat quota."), value(tr("By role"), c), c),
            setting_row(tr("Pause the queue at"), detail("Share of the 5-hour window; asks you before starting more"), value("70 %", c), c),
            setting_row(tr("Free memory needed to start"), detail("Shared across all runtimes; checked before each session"), value("2 GB", c), c),
        ], c).into_any_element()],
        SettingsSection::Skills => vec![
            page_section("MCP servers", None, vec![
                setting_row("potion", detail("Built into the hub: sessions, board, evidence and verdicts. Each role gets only its tools."), Some(pill(tr("Built in"), Tone::Ok, PillSize::Small, c).into_any_element()), c),
                setting_row(tr("Add an MCP server"), None, Some(soon_tag(c).into_any_element()), c),
            ], c).into_any_element(),
            page_section("Skills", Some("Reusable instructions a persona can load."), vec![
                setting_row("show-me-your-work", detail("Keep a decisions.tsv while working"), value(tr("Suggested"), c), c),
                setting_row("create-verification-skill", detail("Turn a manual check into a script"), value(tr("Suggested"), c), c),
                setting_row(tr("Install and manage skills"), None, Some(soon_tag(c).into_any_element()), c),
            ], c).into_any_element(),
        ],
        SettingsSection::Evals => vec![
            page_section("Blind soul evals", Some("The reviewer scores two variants of a soul.md under neutral labels, so it can't tell which is which."), vec![
                setting_row(tr("Runs per persona"), detail("Open a persona to see its evals"), None, c),
                setting_row(tr("New eval from the app"), None, Some(soon_tag(c).into_any_element()), c),
            ], c).into_any_element(),
            page_section("Decision logs", Some("Each card keeps .potion/runs/<card>/decisions.tsv; the reviewer audits it."), vec![
                setting_row(tr("Open them from a card's evidence on the Board"), None, None, c),
            ], c).into_any_element(),
        ],
        SettingsSection::Notifications => vec![page_section("Push", None, vec![
            setting_row(tr("Push with ntfy"), detail("Approve or deny permissions from the notification"), Some(soon_tag(c).into_any_element()), c),
            setting_row(tr("When a card needs your verdict"), None, Some(soon_tag(c).into_any_element()), c),
            setting_row(tr("When the quota passes 70 %"), None, Some(soon_tag(c).into_any_element()), c),
        ], c).into_any_element()],
        SettingsSection::Hub => vec![
            local_services_section(state, cx).into_any_element(),
            crate::ui::settings_nodes::nodes_section(state, std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_millis() as i64), cx).into_any_element(),
            pairing_section(host, state, cx).into_any_element(),
            crate::ui::settings_update::update_section(state, cx),
        ],
    }
}
