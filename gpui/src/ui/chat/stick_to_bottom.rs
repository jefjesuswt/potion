//! Chat auto-scroll parity with Compose `StickToBottom.kt`: sticks to the bottom while the user is
//! at the bottom; once the user scrolls up, leaves the viewport alone and shows "Jump to latest".
use crate::i18n::tr;
use crate::state::transcript::{Transcript, TranscriptItem};
use crate::theme::PotionColors;
use crate::ui::kit::{labeled_icon_button, spinner_ring, text_tooltip, IconFill};
use gpui_kit::base::TestSupportExt;
use gpui_kit::{
    div, px, Context, IntoElement, InteractiveElement, ParentElement, ScrollHandle, SharedString,
    StatefulInteractiveElement, Styled,
};

const BOTTOM_EPSILON: f32 = 8.0;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct FeedContentKey {
    pub items_len: usize,
    pub last_text_len: usize,
    pub last_seq: i64,
    pub perms_len: usize,
    pub questions_len: usize,
}

impl FeedContentKey {
    pub fn from_feed(transcript: Option<&Transcript>, perms_len: usize, questions_len: usize) -> Self {
        let Some(t) = transcript else {
            return Self { perms_len, questions_len, ..Default::default() };
        };
        let last_text_len = t.items.last().map_or(0, item_text_len);
        Self {
            items_len: t.items.len(),
            last_text_len,
            last_seq: t.last_seq,
            perms_len,
            questions_len,
        }
    }
}

fn item_text_len(item: &TranscriptItem) -> usize {
    match item {
        TranscriptItem::User { text, .. } | TranscriptItem::Agent { text, .. } => text.len(),
        TranscriptItem::Tool { summary, result, output, .. } => {
            summary.len() + result.as_ref().map_or(0, String::len) + output.as_ref().map_or(0, String::len)
        }
        TranscriptItem::TurnEnded { .. } => 1,
        TranscriptItem::Failure { message, .. } => message.len(),
    }
}

/// True when `offset_y` (negative as you scroll down) is at or near `-max_offset_y`.
pub fn is_at_bottom(offset_y: f32, max_offset_y: f32) -> bool {
    if max_offset_y <= 0.5 {
        return true;
    }
    max_offset_y + offset_y <= BOTTOM_EPSILON
}

pub struct StickToBottom {
    pub handle: ScrollHandle,
    session_id: Option<String>,
    content_key: FeedContentKey,
    following: bool,
    /// Skips reading the stale pre-jump scroll offset on the frame right after requesting `scroll_to_bottom`.
    pending_jump: bool,
}

impl Default for StickToBottom {
    fn default() -> Self {
        Self {
            handle: ScrollHandle::new(),
            session_id: None,
            content_key: FeedContentKey::default(),
            following: true,
            pending_jump: false,
        }
    }
}

impl StickToBottom {
    pub fn show_jump_button(&self) -> bool {
        !self.following
    }

    /// Call during render before painting the chat feed.
    pub fn sync(&mut self, session_id: Option<&str>, content_key: FeedContentKey) {
        let session_changed = self.session_id.as_deref() != session_id;
        if session_changed {
            self.session_id = session_id.map(str::to_string);
            self.content_key = content_key;
            self.following = true;
            self.pending_jump = true;
            self.handle.scroll_to_bottom();
            return;
        }

        let offset_y = f32::from(self.handle.offset().y);
        let max_y = f32::from(self.handle.max_offset().y);
        if self.pending_jump {
            self.pending_jump = false;
        } else {
            self.following = is_at_bottom(offset_y, max_y);
        }

        if self.following && content_key != self.content_key {
            self.content_key = content_key;
            self.pending_jump = true;
            self.handle.scroll_to_bottom();
        } else {
            self.content_key = content_key;
        }
    }

    /// User scrolled upward via wheel/trackpad: detach immediately even while streaming.
    pub fn on_scroll_up(&mut self) -> bool {
        if !self.following && !self.pending_jump {
            return false;
        }
        self.following = false;
        self.pending_jump = false;
        true
    }

    pub fn jump_to_latest(&mut self) {
        self.following = true;
        self.pending_jump = true;
        self.handle.scroll_to_bottom();
    }
}

/// Accessible text of the round button: its tooltip and the contract in
/// docs/features/chat.md, state 3 (`jump_to_latest` + this text).
pub fn jump_to_latest_label() -> SharedString {
    tr("Jump to latest").into()
}

/// Round "Jump to latest" button anchored bottom-right over the feed (mirrors Compose
/// `JumpToLatest`): a 40 px round icon button with a down chevron, bordered like the Android
/// circle, and a spinner ring on top while the agent is working.
pub fn render_jump_to_latest<V: 'static>(
    is_busy: bool,
    c: PotionColors,
    on_jump: impl Fn(&mut V, &mut Context<V>) + 'static,
    cx: &mut Context<V>,
) -> impl IntoElement {
    div()
        .absolute()
        .bottom(px(12.0))
        .right(px(24.0))
        .child(
            div()
                .relative()
                .size(px(40.0))
                .child(
                    labeled_icon_button("jump_to_latest", "chevron-down", 40.0, IconFill::Surface, jump_to_latest_label(), false, c)
                        .border_1()
                        .border_color(c.border)
                        .tooltip(text_tooltip("jump_to_latest_tip", jump_to_latest_label(), c))
                        .on_click(cx.listener(move |v, _, _, cx| on_jump(v, cx))),
                )
                .children(is_busy.then(|| {
                    div()
                        .id("jump_to_latest_spinner")
                        .absolute()
                        .inset_0()
                        .flex()
                        .items_center()
                        .justify_center()
                        .child(spinner_ring("jump_to_latest_spin", 36.0, c.muted))
                        .test_support()
                })),
        )
}
