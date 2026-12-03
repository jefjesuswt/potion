//! ShellView side of agent questions: load them, mark options, send all answers at once.
use crate::protocol::questions::{QuestionSet, QuestionSetStatus, QuestionsAnswerPayload, QuestionsListPayload};
use crate::ui::chat::questions::QuestionsHost;
use crate::ui::shell::ShellView;
use gpui_kit::component::notification::Notification;
use gpui_kit::component::WindowExt;
use gpui_kit::{Context, Window};
use std::sync::Arc;

impl ShellView {
    /// `questions.list`: the pending ones on connect, every set of a session when it opens.
    pub fn load_questions(&self, session_id: Option<String>, status: Option<QuestionSetStatus>, cx: &mut Context<Self>) {
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let payload = QuestionsListPayload { session_id, status };
            if let Ok(list) = client.call::<_, Vec<QuestionSet>>("questions.list", &payload).await {
                let _ = this.update(cx, |v, cx| {
                    std::rc::Rc::make_mut(&mut v.state.questions).merge(list);
                    cx.notify();
                });
            }
        })
        .detach();
    }
}

impl QuestionsHost for ShellView {
    fn on_pick_question_option(&mut self, set_id: String, question_id: String, option_id: String, cx: &mut Context<Self>) {
        let Some(q) = self.state.questions.get(&set_id).and_then(|s| s.questions.iter().find(|q| q.id == question_id)).cloned() else { return };
        std::rc::Rc::make_mut(&mut self.state.questions).toggle(&set_id, &q, &option_id);
        cx.notify();
    }

    fn on_submit_questions(&mut self, set_id: String, _window: &mut Window, cx: &mut Context<Self>) {
        let Some(set) = self.state.questions.get(&set_id) else { return };
        let answers = self.state.questions.answers(set, |qid| self.question_inputs.note_text(&set_id, qid, cx));
        let client = Arc::clone(&self.client);
        cx.spawn_in(_window, async move |this, cx| {
            let result = client.call::<_, QuestionSet>("questions.answer", &QuestionsAnswerPayload { set_id, answers }).await;
            let _ = this.update_in(cx, |v, window, cx| {
                match result {
                    Ok(done) => std::rc::Rc::make_mut(&mut v.state.questions).upsert(done),
                    Err(e) => window.push_notification(Notification::error(e.to_string()), cx),
                }
                cx.notify();
            });
        })
        .detach();
    }

    fn on_open_questions(&mut self, set_id: String, window: &mut Window, cx: &mut Context<Self>) {
        let Some(session_id) = self.state.questions.get(&set_id).map(|s| s.session_id.clone()) else { return };
        self.state.nav.open_session(session_id.clone());
        let _ = window;
        cx.notify();
        self.load_history(session_id, cx);
    }
}
