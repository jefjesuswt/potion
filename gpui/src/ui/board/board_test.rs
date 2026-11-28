use super::arena::ArenaHost;
use super::detail::CardDetailHost;
use super::render_board_area;
use super::tile::CardTileHost;
use super::BoardHost;
use crate::client::http::http_base_of;
use crate::protocol::board::{
    Arena, ArenaAttempt, ArenaStatus, Card, CardStatus, GateRun, GateStage, GateStatus, GateStep,
};
use crate::protocol::models::SessionSummary;
use crate::protocol::persona::PersonaSummary;
use crate::state::board_state::BoardState;
use crate::state::pipeline::{gate_summary, pipeline_steps, retries_count, StepState};
use gpui_kit::component::input::InputState;
use gpui_kit::test::TestWindowExt;
use gpui_kit::{
    AppContext, Context, Entity, IntoElement, Render, TestAppContext, Window, WindowOptions,
};

fn card(id: &str, status: CardStatus) -> Card {
    Card {
        id: id.into(),
        project_dir: "/repo".into(),
        title: format!("Card {id}"),
        body: String::new(),
        feature: None,
        status,
        owner_session_id: Some("s1".into()),
        assignees: vec!["kai".into()],
        blocked_reason: None,
        evidence: vec![],
        verdicts: vec![],
        comments: vec![],
        gate_run: None,
        gate_failures: 0,
        gate_history: vec![],
        arena: None,
        created_at: 1,
        updated_at: 2,
    }
}

#[test]
fn pipeline_gates_and_http_base_helpers_match_spec() {
    assert_eq!(http_base_of("ws://127.0.0.1:7317/ws"), "http://127.0.0.1:7317");
    assert_eq!(http_base_of("wss://hub.example/ws"), "https://hub.example");

    let backlog = card("c1", CardStatus::Backlog);
    assert!(pipeline_steps(&backlog).is_none());

    let mut failed_turn = card("c2", CardStatus::InProgress);
    failed_turn.gate_failures = 3;
    failed_turn.gate_run = Some(GateRun {
        status: GateStatus::Failed,
        stage: Some(GateStage::Turn),
        only: None,
        steps: vec![GateStep {
            name: "unit tests".into(),
            status: GateStatus::Failed,
            duration_ms: Some(450),
            output: Some("assert failed".into()),
        }],
        fingerprint: None,
        started_at: 1,
        finished_at: Some(2),
    });
    let steps = pipeline_steps(&failed_turn).unwrap();
    assert_eq!(steps[0], ("Build", StepState::Current));
    assert_eq!(steps[1], ("Gates", StepState::Failed));
    assert_eq!(retries_count(&failed_turn), 3);
    assert_eq!(
        gate_summary(failed_turn.gate_run.as_ref().unwrap(), 3),
        "Turn · ✕ unit tests · 3× in a row"
    );
}

struct BoardHarness {
    board: BoardState,
    personas: Vec<PersonaSummary>,
    sessions: Vec<SessionSummary>,
    title_input: Entity<InputState>,
    comment_input: Entity<InputState>,
}

impl BoardHost for BoardHarness {
    fn on_set_board_filter(&mut self, _: crate::state::board_state::BoardFilter, _: &mut Context<Self>) {}
    fn new_card_title_input(&self) -> &Entity<InputState> { &self.title_input }
    fn on_refresh_board(&mut self, _: &mut Context<Self>) {}
    fn on_toggle_create_card(&mut self, open: bool, cx: &mut Context<Self>) {
        self.board.creating_card = open;
        cx.notify();
    }
    fn on_create_card(&mut self, _: &mut Window, _: &mut Context<Self>) {}
}

impl CardTileHost for BoardHarness {
    fn on_select_card(&mut self, card_id: String, cx: &mut Context<Self>) {
        self.board.select_card(Some(card_id));
        cx.notify();
    }
    fn on_open_owner_chat(&mut self, _: String, _: &mut Window, _: &mut Context<Self>) {}
}

impl CardDetailHost for BoardHarness {
    fn comment_input(&self) -> &Entity<InputState> { &self.comment_input }
    fn on_close_detail(&mut self, cx: &mut Context<Self>) {
        self.board.select_card(None);
        cx.notify();
    }
    fn on_move_card(&mut self, _: String, _: CardStatus, _: &mut Context<Self>) {}
    fn on_rerun_gate(&mut self, _: String, _: String, _: &mut Context<Self>) {}
    fn on_toggle_gate_history(&mut self, cx: &mut Context<Self>) {
        self.board.expanded_gate_history = !self.board.expanded_gate_history;
        cx.notify();
    }
    fn on_open_evidence(&mut self, _: String, _: String, _: String, _: &mut Context<Self>) {}
    fn on_add_comment(&mut self, _: String, _: &mut Window, _: &mut Context<Self>) {}
}

impl ArenaHost for BoardHarness {
    fn on_toggle_arena_picker(&mut self, open: bool, cx: &mut Context<Self>) {
        self.board.arena_picker_open = open;
        cx.notify();
    }
    fn on_toggle_arena_persona(&mut self, pid: String, cx: &mut Context<Self>) {
        if !self.board.arena_selected_personas.remove(&pid) {
            self.board.arena_selected_personas.insert(pid);
        }
        cx.notify();
    }
    fn on_start_arena(&mut self, _: String, _: &mut Context<Self>) {}
    fn on_promote_attempt(&mut self, _: String, _: String, _: &mut Context<Self>) {}
    fn on_discard_arena(&mut self, _: String, _: &mut Context<Self>) {}
}

impl Render for BoardHarness {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        render_board_area(self, &self.board, &self.personas, &self.sessions, true, cx)
    }
}

fn texts(cx: &mut TestAppContext, w: gpui_kit::AnyWindowHandle) -> Vec<String> {
    cx.update_window(w, |_, window, cx| {
        window.render_frame(cx);
        gpui_kit::base::test_support::texts(window)
            .into_iter()
            .filter(|t| t.visible())
            .map(|t| t.text().to_string())
            .collect()
    })
    .unwrap()
}

fn sample_personas() -> Vec<PersonaSummary> {
    vec![
        PersonaSummary { id: "ada".into(), name: "Ada".into(), role: "coordinador".into(), model: "opus".into(), color: None, shape: None, effort: None, permission_mode: Default::default(), runtime: "claude".into(), memory_chars: None },
        PersonaSummary { id: "kai".into(), name: "Kai".into(), role: "worker".into(), model: "sonnet".into(), color: Some("teal".into()), shape: None, effort: None, permission_mode: Default::default(), runtime: "claude".into(), memory_chars: None },
        PersonaSummary { id: "nova".into(), name: "Nova".into(), role: "worker".into(), model: "sonnet".into(), color: Some("azure".into()), shape: None, effort: None, permission_mode: Default::default(), runtime: "claude".into(), memory_chars: None },
    ]
}

#[gpui_kit::test]
fn board_renders_pipeline_gates_and_arena_states(cx: &mut TestAppContext) {
    cx.update(gpui_kit::init);
    let mut ready = card("c1", CardStatus::Ready);
    ready.gate_failures = 0;

    let mut failing = card("c2", CardStatus::InProgress);
    failing.gate_failures = 3;
    failing.gate_run = Some(GateRun {
        status: GateStatus::Failed,
        stage: Some(GateStage::Turn),
        only: None,
        steps: vec![GateStep { name: "unit tests".into(), status: GateStatus::Failed, duration_ms: Some(120), output: Some("boom".into()) }],
        fingerprint: None,
        started_at: 1,
        finished_at: Some(2),
    });
    failing.gate_history.push(GateRun {
        status: GateStatus::Passed,
        stage: None,
        only: None,
        steps: vec![GateStep { name: "unit tests".into(), status: GateStatus::Passed, duration_ms: Some(90), output: None }],
        fingerprint: None,
        started_at: 0,
        finished_at: Some(1),
    });

    let mut board = BoardState::default();
    board.cards = vec![ready, failing];
    board.selected_card_id = Some("c1".into());

    let (w, view) = cx.update(|cx| {
        gpui_kit::open_window(WindowOptions::default(), cx, |window, cx| {
            let title_input = cx.new(|cx| InputState::new(window, cx));
            let comment_input = cx.new(|cx| InputState::new(window, cx));
            cx.new(|_| BoardHarness {
                board,
                personas: sample_personas(),
                sessions: vec![],
                title_input,
                comment_input,
            })
        })
        .unwrap()
    });

    let t1 = texts(cx, w);
    assert!(t1.iter().any(|t| t == "Turn · ✕ unit tests · 3× in a row"));
    assert!(t1.iter().any(|t| t == "↻3"));
    cx.update_window(w, |_, win, cx| {
        assert_eq!(win.find("arena_start").label(), Some("Arena…"));
        win.click("arena_start", cx);
        win.render_frame(cx);
        assert!(win.try_find("arena_go").is_some());
    })
    .unwrap();

    // Update c1 to judging arena and select c2 to verify gates output & history
    view.update(cx, |v, cx| {
        v.board.cards[0].arena = Some(Arena {
            status: ArenaStatus::Decided,
            judge_persona_id: "ada".into(),
            attempts: vec![
                ArenaAttempt { id: "a1".into(), persona_id: "kai".into(), session_id: "s1".into(), dir: "/d1".into(), branch: "potion/a1".into(), status: "done".into(), gate_run: None, added: Some(5), removed: Some(1), score: Some(9.0), reason: Some("clean".into()) },
                ArenaAttempt { id: "a2".into(), persona_id: "nova".into(), session_id: "s2".into(), dir: "/d2".into(), branch: "potion/a2".into(), status: "done".into(), gate_run: None, added: Some(2), removed: Some(0), score: Some(7.0), reason: Some("ok".into()) },
            ],
            winner_id: Some("a1".into()),
            error: None,
            promoted_id: None,
        });
        cx.notify();
    });
    let t2 = texts(cx, w);
    assert!(t2.iter().any(|t| t == "Arena · judge picks Kai"));
    cx.update_window(w, |_, win, _| {
        assert_eq!(win.find("promote_a1").label(), Some("Keep this one"));
        assert_eq!(win.find("arena_discard").label(), Some("Discard all"));
    })
    .unwrap();

    view.update(cx, |v, cx| {
        v.board.select_card(Some("c2".into()));
        cx.notify();
    });
    let t3 = texts(cx, w);
    assert!(t3.iter().any(|t| t == "boom"));
    cx.update_window(w, |_, win, _| {
        assert_eq!(win.find("toggle_gate_history").label(), Some("Previous runs (1)"));
    })
    .unwrap();
}
