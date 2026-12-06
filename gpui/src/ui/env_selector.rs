//! Environment selector (docs/features/selector-environment.md): a ghost button with the chosen
//! environment and a menu with «All environments», one option per environment and «No environment».
//! The sidebar and the board both show it; the choice is the same one ([`environment_pref`]).
use crate::i18n::{fill, tr};
use crate::state::environment_pref;
use crate::state::environments::{EnvChoice, EnvOptions};
use crate::theme::PotionColors;
use crate::ui::kit::{popover_card, PopoverState};
use crate::ui::menu::menu_option;
use gpui_kit::base::TestSupportExt;
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::prelude::FluentBuilder;
use gpui_kit::{
    anchored, deferred, div, px, Anchor, ClickEvent, Context, InteractiveElement, IntoElement, ParentElement,
    StatefulInteractiveElement, Styled,
};

pub trait EnvSelectorHost: Sized + 'static {
    fn env_menu(&mut self) -> &mut PopoverState;
    /// After the choice is saved: redraw what it filters.
    fn on_environment_chosen(&mut self, cx: &mut Context<Self>);
}

/// Text of a choice: the environment's name, or «All environments» / «No environment».
pub fn choice_label(choice: &EnvChoice, opts: &EnvOptions) -> String {
    match choice {
        EnvChoice::All => tr("All environments").into(),
        EnvChoice::NoEnv => tr("No environment").into(),
        EnvChoice::Env(dir) => opts.label_of(choice).map_or_else(|| dir.clone(), str::to_string),
    }
}

/// «No sessions in {name}» when one environment is chosen (`env_empty`).
pub fn env_empty_text(choice: &EnvChoice, opts: &EnvOptions) -> String {
    fill(tr("No sessions in {}"), &[&choice_label(choice, opts)])
}

/// The selector with its menu below (`menu`: the host's popover state).
pub fn env_selector<V: EnvSelectorHost>(menu: &PopoverState, opts: &EnvOptions, c: PotionColors, cx: &mut Context<V>) -> impl IntoElement {
    let chosen = environment_pref::current();
    let trigger = Button::new("env_selector").ghost().label(choice_label(&chosen, opts)).on_click(cx.listener(|v, ev: &ClickEvent, w, cx| {
        let at = match ev {
            ClickEvent::Mouse(m) => m.down.position,
            _ => ev.position(),
        };
        v.env_menu().toggle_at(at, w, cx);
    }));
    div().relative().child(trigger).when(menu.open, |d| d.child(options_menu(menu, opts, &chosen, c, cx)))
}

fn options_menu<V: EnvSelectorHost>(menu: &PopoverState, opts: &EnvOptions, chosen: &EnvChoice, c: PotionColors, cx: &mut Context<V>) -> impl IntoElement {
    let option = |id: gpui_kit::ElementId, glyph: &'static str, label: String, choice: EnvChoice, cx: &mut Context<V>| {
        menu_option(id, glyph, label, *chosen == choice, c)
            .on_click(cx.listener(move |v, _, _, cx| {
                environment_pref::set(choice.clone());
                v.env_menu().close(cx);
                v.on_environment_chosen(cx);
            }))
            .test_support()
    };
    let mut card = popover_card(&menu.focus, c, |v: &mut V, at, cx| v.env_menu().dismiss(at, cx), cx)
        .id("env_menu")
        .w(px(240.0))
        .child(option("env_option_all".into(), "folder", tr("All environments").into(), EnvChoice::All, cx));
    for (ix, o) in opts.envs.iter().enumerate() {
        card = card.child(option(("env_option", ix).into(), "folder", o.label.clone(), EnvChoice::Env(o.dir.clone()), cx));
    }
    if opts.has_none {
        card = card.child(option("env_option_none".into(), "chat", tr("No environment").into(), EnvChoice::NoEnv, cx));
    }
    // Deferred like the sidebar's «+» menu, so the sidebar and the board header don't clip it.
    div().absolute().top(px(36.0)).left_0().child(deferred(anchored().anchor(Anchor::TopLeft).child(card.test_support())))
}
