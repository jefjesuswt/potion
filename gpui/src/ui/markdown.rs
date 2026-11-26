//! Markdown for agent text (chat and debates): gpui-component's TextView plus a copy button on
//! every fenced code block, like Compose `CodeBlockView`.
use crate::i18n::tr;
use gpui_kit::component::clipboard::Clipboard;
use gpui_kit::component::text::TextView;
use gpui_kit::{div, px, ParentElement, SharedString, Styled};
use std::hash::{Hash, Hasher};

pub fn markdown(id: impl Into<SharedString>, text: impl Into<SharedString>) -> TextView {
    TextView::markdown(id.into(), text.into()).code_block_actions(|block, _, _| {
        let code = block.code();
        let mut h = std::collections::hash_map::DefaultHasher::new();
        code.hash(&mut h);
        div()
            .flex()
            .items_center()
            .gap(px(6.0))
            .text_xs()
            .children(block.lang())
            .child(Clipboard::new(SharedString::from(format!("copy_code_{:x}", h.finish()))).tooltip(tr("Copy")).value(code))
    })
}
