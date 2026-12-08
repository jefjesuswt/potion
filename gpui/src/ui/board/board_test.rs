use super::arena::ArenaHost;
use super::detail::CardDetailHost;
use super::inputs::BoardInputs;
use super::tile::CardTileHost;
use super::{render_board_area, should_overlay_detail, BoardHost, MIN_COLUMN_WIDTH};
use crate::client::http::http_base_of;
use crate::protocol::board::{
    Actor, Arena, ArenaAttempt, ArenaStatus, Card, CardStatus, Evidence, EvidenceKind, GateRun,
    GateStage, GateStatus, GateStep, Verdict, VerdictValue,
};
use crate::protocol::models::{PermissionRequest, SessionState, SessionSummary};
use crate::protocol::persona::PersonaSummary;
use crate::protocol::questions::{Question, QuestionSet, QuestionSetStatus, QuestionSource};
use crate::state::board_state::{
    can_direct_done, evidence_view_kind, parse_tsv, reviewers, rule_card_payload, BoardFilter,
    BoardState, EvidencePreview, EvidenceViewKind, MoveRejection,
};
use crate::state::pipeline::{
    card_needs_you, gate_summary, pipeline_steps, retries_count, step_activity, step_tooltip,
    CardNeedsYou, StepActivity, StepState,
};
use crate::state::questions_state::QuestionsState;
use gpui_kit::test::TestWindowExt;
use gpui_kit::{
    point, px, size, AppContext, Bounds, Context, IntoElement, Render, TestAppContext, Window,
    WindowBounds, WindowOptions,
};

fn card(id: &str, status: CardStatus) -> Card {
    Card {
        id: id.into(),
        project_dir: "/repo".into(), environment: None,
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
        archived_at: None,
        created_at: 1,
        updated_at: 2,
    }
}

fn archived_card(id: &str) -> Card {
    Card { status: CardStatus::Done, archived_at: Some(7), ..card(id, CardStatus::Done) }
}

#[test]
fn pipeline_gates_evidence_and_rule_helpers_match_spec() {
    assert_eq!(http_base_of("ws://127.0.0.1:7317/ws"), "http://127.0.0.1:7317");
    assert_eq!(http_base_of("wss://hub.example/ws"), "https://hub.example");

    let backlog = card("c1", CardStatus::Backlog);
    assert!(pipeline_steps(&backlog).is_none());
    // Ready lleva tira, con Build pendiente (la actividad lo marca como «preparado»).
    let ready = card("c1r", CardStatus::Ready);
    let steps = pipeline_steps(&ready).expect("Ready shows the strip");
    assert_eq!(steps[0].0, "Build");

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
        head: None,
        dirty: None,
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

    assert_eq!(evidence_view_kind("shot.PNG"), EvidenceViewKind::Image);
    assert_eq!(evidence_view_kind("gates-passed-123.log"), EvidenceViewKind::Text);
    assert_eq!(evidence_view_kind("gates-failed-456.log"), EvidenceViewKind::Text);
    assert_eq!(evidence_view_kind("decisions.tsv"), EvidenceViewKind::Table);
    assert_eq!(evidence_view_kind("demo.mp4"), EvidenceViewKind::Video);
    assert_eq!(parse_tsv("a\tb\n1\n"), vec![vec!["a", "b"], vec!["1", ""]]);

    let (rtitle, rbody) = rule_card_payload(&backlog, "missing check\nsecond line");
    assert_eq!(rtitle, "Rule: missing check");
    assert!(rbody.contains("> missing check\n> second line"));

    let ps = sample_personas();
    let revs = reviewers(&ps);
    assert_eq!(revs.len(), 1);
    assert_eq!(revs[0].id, "rex");
}

struct BoardHarness {
    board: BoardState,
    personas: Vec<PersonaSummary>,
    sessions: Vec<SessionSummary>,
    permissions: Vec<PermissionRequest>,
    questions: QuestionsState,
    inputs: BoardInputs,
    moved: Vec<(String, CardStatus)>,
    assigned: Vec<(String, String)>,
    reviewed: Vec<(String, String)>,
    verdicts_sent: Vec<(String, VerdictValue, String)>,
    opened_chats: Vec<String>,
}

impl BoardHost for BoardHarness {
    fn on_set_board_filter(&mut self, filter: BoardFilter, cx: &mut Context<Self>) {
        self.board.filter = filter;
        cx.notify();
    }
    fn on_dismiss_move_rejection(&mut self, cx: &mut Context<Self>) {
        self.board.move_rejection = None;
        cx.notify();
    }
    fn on_refresh_board(&mut self, _: &mut Context<Self>) {}
    fn on_toggle_create_card(&mut self, open: bool, cx: &mut Context<Self>) {
        self.board.creating_card = open;
        cx.notify();
    }
    fn on_select_new_card_project(&mut self, dir: String, cx: &mut Context<Self>) {
        self.board.new_card_project = Some(dir);
        cx.notify();
    }
    fn on_create_card(&mut self, _: &mut Window, _: &mut Context<Self>) {}
}

impl crate::ui::env_selector::EnvSelectorHost for BoardHarness {
    fn env_menu(&mut self) -> &mut crate::ui::kit::PopoverState { &mut self.inputs.env_menu }
    fn on_environment_chosen(&mut self, cx: &mut Context<Self>) { cx.notify() }
}

impl CardTileHost for BoardHarness {
    fn on_select_card(&mut self, card_id: String, _: &mut Window, cx: &mut Context<Self>) {
        self.board.select_card(Some(card_id));
        cx.notify();
    }
    fn on_open_owner_chat(&mut self, sid: String, _: &mut Window, _: &mut Context<Self>) {
        self.opened_chats.push(sid);
    }
}

impl CardDetailHost for BoardHarness {
    fn board_inputs(&self) -> &BoardInputs { &self.inputs }
    fn on_close_detail(&mut self, cx: &mut Context<Self>) {
        self.board.select_card(None);
        cx.notify();
    }
    fn on_move_card(&mut self, cid: String, to: CardStatus, cx: &mut Context<Self>) {
        if to == CardStatus::Blocked {
            self.board.blocking_card_id = Some(cid);
        } else {
            self.moved.push((cid, to));
        }
        cx.notify();
    }
    fn on_block_card(&mut self, cid: String, _: &mut Window, cx: &mut Context<Self>) {
        self.board.blocking_card_id = None;
        self.moved.push((cid, CardStatus::Blocked));
        cx.notify();
    }
    fn on_cancel_block(&mut self, cx: &mut Context<Self>) {
        self.board.blocking_card_id = None;
        cx.notify();
    }
    fn on_toggle_assign_picker(&mut self, open: bool, cx: &mut Context<Self>) {
        self.board.assign_picker_open = open;
        cx.notify();
    }
    fn on_toggle_assignee(&mut self, cid: String, pid: String, cx: &mut Context<Self>) {
        self.assigned.push((cid, pid));
        cx.notify();
    }
    fn on_toggle_review_picker(&mut self, open: bool, cx: &mut Context<Self>) {
        self.board.review_picker_open = open;
        cx.notify();
    }
    fn on_request_review(&mut self, cid: String, pid: String, _: String, _: &mut Window, cx: &mut Context<Self>) {
        self.board.review_picker_open = false;
        self.reviewed.push((cid, pid));
        cx.notify();
    }
    fn on_rerun_gate(&mut self, _: String, _: String, _: &mut Context<Self>) {}
    fn on_toggle_gate_output(&mut self, gate: String, cx: &mut Context<Self>) {
        if !self.board.collapsed_gate_outputs.remove(&gate) {
            self.board.collapsed_gate_outputs.insert(gate);
        }
        cx.notify();
    }
    fn on_toggle_gate_history(&mut self, cx: &mut Context<Self>) {
        self.board.expanded_gate_history = !self.board.expanded_gate_history;
        cx.notify();
    }
    fn on_open_evidence(&mut self, _: String, eid: String, name: String, cx: &mut Context<Self>) {
        self.board.open_evidence_id = Some(eid.clone());
        let bytes = if name.ends_with(".log") {
            b"gate unit tests failed\nexit code 1".to_vec()
        } else if name.ends_with(".tsv") {
            b"step\tresult\nlogin\tPASS".to_vec()
        } else {
            // Minimal valid 1x1 PNG
            vec![
                0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D, b'I',
                b'H', b'D', b'R', 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x02,
                0x00, 0x00, 0x00, 0x90, 0x77, 0x53, 0xDE, 0x00, 0x00, 0x00, 0x0C, b'I', b'D',
                b'A', b'T', 0x08, 0xD7, 0x63, 0xF8, 0xCF, 0xC0, 0x00, 0x00, 0x03, 0x01, 0x01,
                0x00, 0x18, 0xDD, 0x8D, 0xB0, 0x00, 0x00, 0x00, 0x00, b'I', b'E', b'N', b'D',
                0xAE, 0x42, 0x60, 0x82,
            ]
        };
        self.board.evidence_loading = false;
        self.board.evidence_preview = Some(EvidencePreview::from_bytes(eid, name, bytes, None));
        cx.notify();
    }
    fn on_close_evidence(&mut self, cx: &mut Context<Self>) {
        self.board.open_evidence_id = None;
        self.board.evidence_preview = None;
        cx.notify();
    }
    fn on_open_evidence_external(&mut self, _: String, _: &mut Context<Self>) {}
    fn on_pick_verdict(&mut self, v: Option<VerdictValue>, cx: &mut Context<Self>) {
        self.board.pending_verdict = v;
        cx.notify();
    }
    fn on_submit_verdict(&mut self, cid: String, v: VerdictValue, eid: String, _: &mut Window, cx: &mut Context<Self>) {
        self.board.pending_verdict = None;
        self.verdicts_sent.push((cid, v, eid));
        cx.notify();
    }
    fn on_reverify_card(&mut self, _: String, _: String, _: String, _: &mut Window, _: &mut Context<Self>) {}
    fn on_steer_worker(&mut self, _: String, _: &mut Window, _: &mut Context<Self>) {}
    fn on_make_rule(&mut self, _: String, _: String, _: &mut Window, _: &mut Context<Self>) {}
    fn on_add_comment(&mut self, _: String, _: &mut Window, _: &mut Context<Self>) {}
    fn on_archive_card(&mut self, cid: String, cx: &mut Context<Self>) {
        self.board.upsert_card(archived_card(&cid));
        cx.notify();
    }
    fn on_unarchive_card(&mut self, cid: String, cx: &mut Context<Self>) {
        if let Some(card) = self.board.archived.iter().find(|c| c.id == cid).cloned() {
            let mut back = card;
            back.archived_at = None;
            back.status = CardStatus::Done;
            self.board.upsert_card(back);
        }
        cx.notify();
    }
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
    fn on_open_arena_session(&mut self, sid: String, _: &mut Window, _: &mut Context<Self>) {
        self.opened_chats.push(sid);
    }
}

impl Render for BoardHarness {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let board_w = f32::from(window.viewport_size().width);
        render_board_area(
            self,
            &self.board,
            &self.personas,
            &self.sessions,
            &self.permissions,
            &self.questions,
            board_w,
            true,
            cx,
        )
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
        PersonaSummary { id: "rex".into(), name: "Rex".into(), role: "revisor".into(), model: "opus".into(), color: Some("amber".into()), shape: None, effort: None, permission_mode: Default::default(), runtime: "claude".into(), memory_chars: None },
    ]
}

fn open_board(cx: &mut TestAppContext, board: BoardState) -> (gpui_kit::AnyWindowHandle, gpui_kit::Entity<BoardHarness>) {
    open_board_sized(cx, board, 1280.0, 900.0)
}

fn open_board_sized(
    cx: &mut TestAppContext,
    board: BoardState,
    width: f32,
    height: f32,
) -> (gpui_kit::AnyWindowHandle, gpui_kit::Entity<BoardHarness>) {
    cx.update(gpui_kit::init);
    let opts = WindowOptions {
        window_bounds: Some(WindowBounds::Windowed(Bounds::new(
            point(px(0.0), px(0.0)),
            size(px(width), px(height)),
        ))),
        ..Default::default()
    };
    cx.update(|cx| {
        gpui_kit::open_window(opts, cx, |window, cx| {
            cx.new(|cx| BoardHarness {
                board,
                personas: sample_personas(),
                sessions: vec![],
                permissions: vec![],
                questions: QuestionsState::default(),
                inputs: BoardInputs::new(window, cx),
                moved: vec![],
                assigned: vec![],
                reviewed: vec![],
                verdicts_sent: vec![],
                opened_chats: vec![],
            })
        })
        .unwrap()
    })
}

#[gpui_kit::test]
fn board_renders_pipeline_gates_and_arena_states(cx: &mut TestAppContext) {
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
        head: None,
        dirty: None,
        started_at: 1,
        finished_at: Some(2),
    });
    failing.gate_history.push(GateRun {
        status: GateStatus::Passed,
        stage: None,
        only: None,
        steps: vec![GateStep { name: "unit tests".into(), status: GateStatus::Passed, duration_ms: Some(90), output: None }],
        fingerprint: None,
        head: None,
        dirty: None,
        started_at: 0,
        finished_at: Some(1),
    });

    let mut board = BoardState::default();
    board.cards = vec![ready, failing];
    board.selected_card_id = Some("c1".into());
    let (w, view) = open_board(cx, board);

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
    // 0044: a winner without a score won without a judge; no green attempt means nothing was judged.
    view.update(cx, |v, cx| {
        let a = v.board.cards[0].arena.as_mut().unwrap();
        a.attempts.iter_mut().for_each(|x| x.score = None);
        cx.notify();
    });
    assert!(texts(cx, w).iter().any(|t| t == "Arena · only Kai passed the gates"));
    view.update(cx, |v, cx| {
        let a = v.board.cards[0].arena.as_mut().unwrap();
        let red = GateRun { status: GateStatus::Failed, stage: None, only: None, steps: vec![], fingerprint: None, head: None, dirty: None, started_at: 1, finished_at: None };
        a.attempts.iter_mut().for_each(|x| x.gate_run = Some(red.clone()));
        a.winner_id = None;
        cx.notify();
    });
    assert!(texts(cx, w).iter().any(|t| t == "Arena · no attempt passed the gates"));
    view.update(cx, |v, cx| {
        let a = v.board.cards[0].arena.as_mut().unwrap();
        a.attempts.iter_mut().for_each(|x| { x.gate_run = None; x.score = Some(5.0) });
        a.winner_id = Some("a1".into());
        cx.notify();
    });
    cx.update_window(w, |_, win, cx| {
        assert_eq!(win.find("promote_a1").label(), Some("Keep this one"));
        assert_eq!(win.find("arena_discard").label(), Some("Discard all"));
        win.click("arena_chat_a1", cx);
    })
    .unwrap();
    view.read_with(cx, |v, _| assert_eq!(v.opened_chats, vec!["s1"]));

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

#[gpui_kit::test]
fn board_actions_cover_review_assign_block_rejection_and_mark_done(cx: &mut TestAppContext) {
    let review_card = card("r1", CardStatus::Review);
    let verified_card = card("v1", CardStatus::Verified);
    let mut board = BoardState::default();
    board.cards = vec![review_card, verified_card];
    board.selected_card_id = Some("r1".into());
    board.move_rejection = Some(MoveRejection {
        card_title: "Card r1".into(),
        to: CardStatus::Verified,
        message: "Needs a PASS".into(),
    });
    let (w, view) = open_board(cx, board);

    // Rejection banner dismiss + Assign picker + Ask for review picker
    cx.update_window(w, |_, win, cx| {
        win.render_frame(cx);
        assert!(win.try_find("dismiss_move_rejection").is_some());
        win.click("dismiss_move_rejection", cx);
        win.render_frame(cx);
        assert!(win.try_find("dismiss_move_rejection").is_none());

        win.click("assign_btn", cx);
        win.render_frame(cx);
        assert!(win.try_find(("assign_opt", 0usize)).is_some());
        win.click(("assign_opt", 0usize), cx);

        win.click("ask_review_btn", cx);
        win.render_frame(cx);
        assert!(win.try_find(("review_opt", 0usize)).is_some());
        win.click(("review_opt", 0usize), cx);

        // Clicking Blocked (index 6) opens the block reason box.
        win.click(("move_col", 6usize), cx);
        win.render_frame(cx);
        assert!(win.try_find("block_confirm_btn").is_some());
        win.click("block_confirm_btn", cx);
    })
    .unwrap();

    view.read_with(cx, |v, _| {
        assert_eq!(v.assigned, vec![("r1".into(), "kai".into())]);
        assert_eq!(v.reviewed, vec![("r1".into(), "rex".into())]);
        assert_eq!(v.moved, vec![("r1".into(), CardStatus::Blocked)]);
    });

    // Verified card shows prominent Mark done action.
    view.update(cx, |v, cx| {
        v.board.select_card(Some("v1".into()));
        cx.notify();
    });
    cx.update_window(w, |_, win, cx| {
        win.render_frame(cx);
        assert!(win.try_find("mark_done_btn").is_some());
        win.click("mark_done_btn", cx);
    })
    .unwrap();
    view.read_with(cx, |v, _| {
        assert!(v.moved.contains(&("v1".into(), CardStatus::Done)));
    });
}

#[gpui_kit::test]
fn review_with_agent_pass_shows_direct_mark_done_and_needs_you(cx: &mut TestAppContext) {
    // Estado 8: «Mark done» también en Review con PASS de agente distinto del owner.
    // Estado 13: la tarjeta te necesita con «Confirm it's done».
    // Estado 15: sin PASS el hub rechaza review → done y la tarjeta se queda en Review.
    let pass_by_other = Verdict {
        id: "v-pass".into(),
        verdict: VerdictValue::PASS,
        reason: "looks good".into(),
        evidence_ids: vec!["ev-1".into()],
        by: Actor::Session { session_id: "s-rev".into(), persona_id: "rex".into() },
        created_at: 3,
    };
    let mut ok = card("ok", CardStatus::Review);
    ok.evidence = vec![Evidence {
        id: "ev-1".into(),
        path: "/repo/shot.png".into(),
        kind: EvidenceKind::Screenshot,
        added_by: Actor::Session { session_id: "s-rev".into(), persona_id: "rex".into() },
        added_at: 2,
    }];
    ok.verdicts = vec![pass_by_other.clone()];
    assert!(can_direct_done(&ok));

    // Sin PASS / FAIL / PASS del owner / PASS sin evidencia → no hay done directo.
    let mut no_verdict = card("no", CardStatus::Review);
    assert!(!can_direct_done(&no_verdict));
    no_verdict.verdicts = vec![Verdict { verdict: VerdictValue::FAIL, ..pass_by_other.clone() }];
    assert!(!can_direct_done(&no_verdict));
    let mut owner_pass = card("own", CardStatus::Review);
    owner_pass.evidence = ok.evidence.clone();
    owner_pass.verdicts = vec![Verdict {
        by: Actor::Session { session_id: "s1".into(), persona_id: "kai".into() },
        ..pass_by_other.clone()
    }];
    assert!(!can_direct_done(&owner_pass));
    let mut no_evidence = card("noe", CardStatus::Review);
    no_evidence.verdicts = vec![Verdict { evidence_ids: vec![], ..pass_by_other.clone() }];
    assert!(!can_direct_done(&no_evidence));

    let empty_q = QuestionsState::default();
    assert_eq!(card_needs_you(&ok, &[], &[], &empty_q), Some(CardNeedsYou::ConfirmDone));
    assert_eq!(card_needs_you(&no_verdict, &[], &[], &empty_q), None);

    let mut board = BoardState::default();
    board.cards = vec![ok, no_verdict];
    board.selected_card_id = Some("ok".into());
    let (w, view) = open_board(cx, board);

    cx.update_window(w, |_, win, cx| {
        win.render_frame(cx);
        // Estado 8 + 13 en la tarjeta con PASS: botón y pastilla visibles.
        assert!(win.try_find("mark_done_btn").is_some());
        assert!(win.try_find("card_needs_you").is_some());
        win.click("mark_done_btn", cx);
    })
    .unwrap();
    view.read_with(cx, |v, _| {
        assert!(v.moved.contains(&("ok".into(), CardStatus::Done)));
    });

    // Sin PASS no hay botón (estado 15: el hub lo rechazaría).
    // La pastilla de la otra tarjeta sigue en su tile: aquí solo importa el detalle.
    view.update(cx, |v, cx| {
        v.board.select_card(Some("no".into()));
        cx.notify();
    });
    cx.update_window(w, |_, win, cx| {
        win.render_frame(cx);
        assert!(win.try_find("mark_done_btn").is_none());
    })
    .unwrap();
}

#[gpui_kit::test]
fn evidence_viewer_displays_images_scrollable_logs_tsv_and_verdict_controls(cx: &mut TestAppContext) {
    let mut c = card("e1", CardStatus::Review);
    c.evidence = vec![
        Evidence { id: "ev-img".into(), path: "/repo/shot.png".into(), kind: EvidenceKind::Screenshot, added_by: Actor::Human, added_at: 1 },
        Evidence { id: "ev-log".into(), path: "/repo/gates-failed-100.log".into(), kind: EvidenceKind::Log, added_by: Actor::Human, added_at: 2 },
        Evidence { id: "ev-tsv".into(), path: "/repo/decisions.tsv".into(), kind: EvidenceKind::Other, added_by: Actor::Human, added_at: 3 },
    ];
    c.verdicts = vec![Verdict {
        id: "vd-1".into(),
        verdict: VerdictValue::FAIL,
        reason: "Unit test broke".into(),
        evidence_ids: vec!["ev-log".into()],
        by: Actor::Session { session_id: "s-rev".into(), persona_id: "rex".into() },
        created_at: 4,
    }];
    let mut board = BoardState::default();
    board.cards = vec![c];
    board.selected_card_id = Some("e1".into());
    let (w, view) = open_board(cx, board);

    // Open image evidence from detail grid -> full viewer with image.
    cx.update_window(w, |_, win, cx| {
        win.render_frame(cx);
        win.click(("ev_item", 0usize), cx);
        win.render_frame(cx);
        assert!(win.try_find("evidence_viewer").is_some());
        assert!(win.try_find("evidence_image").is_some());
        assert!(win.try_find("evidence_reverify").is_some());

        // Switch to gate log in side panel -> scrollable monospace text.
        win.click(("ev_file_row", 1usize), cx);
        win.render_frame(cx);
        assert!(win.try_find("evidence_text_scroll").is_some());
    })
    .unwrap();
    let log_texts = texts(cx, w);
    assert!(log_texts.iter().any(|t| t.contains("gate unit tests failed")));

    // Switch to TSV + submit PASS verdict + return to board.
    cx.update_window(w, |_, win, cx| {
        win.click(("ev_file_row", 2usize), cx);
        win.render_frame(cx);
        assert!(win.try_find("evidence_table_scroll").is_some());

        win.click(("verdict_pick", 0usize), cx);
        win.render_frame(cx);
        assert!(win.try_find("verdict_submit_btn").is_some());
        win.click("verdict_submit_btn", cx);

        win.click("evidence_back", cx);
        win.render_frame(cx);
        assert!(win.try_find("evidence_viewer").is_none());
    })
    .unwrap();

    view.read_with(cx, |v, _| {
        assert_eq!(v.verdicts_sent, vec![("e1".into(), VerdictValue::PASS, "ev-tsv".into())]);
    });
}

fn session(id: &str, persona_id: &str, state: SessionState) -> SessionSummary {
    SessionSummary {
        node_id: None,
        id: id.into(),
        persona_id: persona_id.into(),
        kind: None,
        runtime: None,
        project_dir: "/repo".into(), environment: None,
        title: "Work".into(),
        state,
        parent_session_id: None, started_by: None,
        preview: None,
        model: "sonnet".into(),
        effort: None,
        permission_mode: Default::default(),
        created_at: 1,
        updated_at: 2,
    }
}

#[test]
fn step_activity_tooltips_and_card_needs_you_cover_all_contract_states() {
    let ps = sample_personas();
    let mut c = card("c1", CardStatus::InProgress);

    // Build Running when owner session is Running; Waiting when Queued.
    let running_owner = vec![session("s1", "kai", SessionState::Running)];
    assert_eq!(
        step_activity(&c, 0, StepState::Current, None, &running_owner, &ps),
        StepActivity::Running
    );
    assert_eq!(
        step_tooltip(0, &c, StepState::Current, StepActivity::Running),
        "Build · in progress"
    );

    let queued_owner = vec![session("s1", "kai", SessionState::Queued)];
    assert_eq!(
        step_activity(&c, 0, StepState::Current, None, &queued_owner, &ps),
        StepActivity::Waiting
    );

    // Gates Running vs Pending vs Failed (3 failed).
    c.gate_run = Some(GateRun {
        status: GateStatus::Running,
        stage: Some(GateStage::Turn),
        only: None,
        steps: vec![],
        fingerprint: None,
        head: None,
        dirty: None,
        started_at: 1,
        finished_at: None,
    });
    assert_eq!(
        step_activity(&c, 1, StepState::Current, None, &running_owner, &ps),
        StepActivity::Running
    );
    c.gate_failures = 3;
    c.gate_run.as_mut().unwrap().status = GateStatus::Failed;
    // On initial load (prev_state = None), Failed does NOT trigger one-shot shake.
    assert_eq!(
        step_activity(&c, 1, StepState::Failed, None, &running_owner, &ps),
        StepActivity::Idle
    );
    // On observed transition Current -> Failed, triggers one-shot Failed shake.
    assert_eq!(
        step_activity(&c, 1, StepState::Failed, Some(StepState::Current), &running_owner, &ps),
        StepActivity::Failed
    );
    assert_eq!(
        step_tooltip(1, &c, StepState::Failed, StepActivity::Idle),
        "Gates · 3 failed"
    );

    // Observed transition Current -> Done triggers one-shot Passed pop; None stays Idle.
    assert_eq!(
        step_activity(&c, 1, StepState::Done, Some(StepState::Current), &running_owner, &ps),
        StepActivity::Passed
    );
    assert_eq!(
        step_activity(&c, 1, StepState::Done, None, &running_owner, &ps),
        StepActivity::Idle
    );

    // Review: Waiting when no reviewer running, Running when reviewer is Running.
    let review = card("c2", CardStatus::Review);
    assert_eq!(
        step_activity(&review, 2, StepState::Current, None, &[], &ps),
        StepActivity::Waiting
    );
    assert_eq!(
        step_tooltip(2, &review, StepState::Current, StepActivity::Waiting),
        "Review · waiting for a reviewer"
    );
    assert_eq!(
        step_tooltip(3, &review, StepState::Todo, StepActivity::Idle),
        "Done · pending"
    );
    let rev_running = vec![session("s-rev", "rex", SessionState::Running)];
    assert_eq!(
        step_activity(&review, 2, StepState::Current, None, &rev_running, &ps),
        StepActivity::Running
    );

    // Ready -> Ready pulse on Build; Blocked -> Waiting on Build.
    let ready = card("c3", CardStatus::Ready);
    assert_eq!(
        step_activity(&ready, 0, StepState::Todo, None, &[], &ps),
        StepActivity::Ready
    );
    let blocked = card("c4", CardStatus::Blocked);
    assert_eq!(
        step_activity(&blocked, 0, StepState::Failed, None, &[], &ps),
        StepActivity::Waiting
    );

    // card_needs_you: Verified, Permission, Question, and None when resolved.
    let empty_q = QuestionsState::default();
    let verified = card("v1", CardStatus::Verified);
    assert_eq!(card_needs_you(&verified, &[], &[], &empty_q), Some(CardNeedsYou::ConfirmDone));
    assert_eq!(CardNeedsYou::ConfirmDone.label(), "Confirm it's done");

    let done = card("v1", CardStatus::Done);
    assert_eq!(card_needs_you(&done, &[], &[], &empty_q), None);

    let in_prog = card("p1", CardStatus::InProgress);
    let perm = vec![PermissionRequest {
        request_id: "r1".into(),
        session_id: "s1".into(),
        persona_id: "kai".into(),
        tool_name: "Bash".into(),
        display_name: None,
        description: None,
        input_summary: "ls".into(),
        blocked_path: None,
        decision_reason: None,
        default_to_no: false,
        can_remember: true,
        impact: None,
        created_at: 1,
    }];
    assert_eq!(card_needs_you(&in_prog, &[], &perm, &empty_q), Some(CardNeedsYou::Permission));
    assert_eq!(CardNeedsYou::Permission.label(), "Permission pending");

    let mut qs = QuestionsState::default();
    qs.upsert(QuestionSet {
        id: "qs1".into(),
        session_id: "s1".into(),
        persona_id: "kai".into(),
        source: QuestionSource::Ask,
        tool_use_id: None,
        title: None,
        subtitle: None,
        status: QuestionSetStatus::Pending,
        questions: vec![Question {
            id: "q1".into(),
            title: "Which?".into(),
            group: None,
            header: None,
            context: None,
            key: None,
            multiple: None,
            options: vec![],
            decided: None,
        }],
        answers: None,
        created_at: 1,
        resolved_at: None,
    });
    assert_eq!(card_needs_you(&in_prog, &[], &[], &qs), Some(CardNeedsYou::Question));
    assert_eq!(CardNeedsYou::Question.label(), "Question for you");

    assert!(should_overlay_detail(600.0));
    assert!(should_overlay_detail(800.0));
    assert!(!should_overlay_detail(980.0));
}

#[gpui_kit::test]
fn pipeline_strip_spans_full_width_and_card_needs_you_updates_live(cx: &mut TestAppContext) {
    let mut board = BoardState::default();
    board.cards = vec![card("v1", CardStatus::Verified)];
    let (w, view) = open_board(cx, board);

    let t = texts(cx, w);
    assert!(t.iter().any(|s| s == "Confirm it's done"), "texts: {t:?}");
    cx.update_window(w, |_, win, cx| {
        win.render_frame(cx);
        assert!(win.try_find("card_needs_you").is_some());

        let strip_b = win.find("pipeline_v1").bounds();
        let first_b = win.find("pipeline_step_build").bounds();
        let last_b = win.find("pipeline_step_done").bounds();
        assert!(
            (first_b.left() - strip_b.left()).abs() <= px(2.0),
            "first step should touch left edge: strip={strip_b:?}, first={first_b:?}"
        );
        assert!(
            (last_b.right() - strip_b.right()).abs() <= px(2.0),
            "last step should touch right edge (no empty gap on right): strip={strip_b:?}, last={last_b:?}"
        );
    })
    .unwrap();

    // Moving card to Done clears card_needs_you.
    view.update(cx, |v, cx| {
        v.board.upsert_card(card("v1", CardStatus::Done));
        cx.notify();
    });
    cx.update_window(w, |_, win, cx| {
        win.render_frame(cx);
        assert!(win.try_find("card_needs_you").is_none());
    })
    .unwrap();
}

#[gpui_kit::test]
fn board_in_small_windows_keeps_column_min_width_and_overlays_detail(cx: &mut TestAppContext) {
    for (w_px, h_px) in [(900.0_f32, 700.0_f32), (1100.0_f32, 800.0_f32)] {
        let mut board = BoardState::default();
        board.cards = vec![card("c1", CardStatus::InProgress), card("c2", CardStatus::Verified)];
        // Simulate real shell board width (window minus 300px sidebar).
        let board_w = w_px - 300.0;
        let (w, view) = open_board_sized(cx, board, board_w, h_px);

        // Without detail open: columns keep >= 260px width.
        cx.update_window(w, |_, win, cx| {
            win.render_frame(cx);
            let col0 = win.find(("board_col", 0usize)).bounds();
            assert!(
                col0.size.width >= px(MIN_COLUMN_WIDTH),
                "column squashed at {w_px}x{h_px} without detail: {col0:?}"
            );
            assert!(win.try_find("card_detail_overlay").is_none());
        })
        .unwrap();

        // With detail open at small width: detail overlays and columns STILL keep >= 260px!
        view.update(cx, |v, cx| {
            v.board.select_card(Some("c1".into()));
            cx.notify();
        });
        cx.update_window(w, |_, win, cx| {
            win.render_frame(cx);
            assert!(
                win.try_find("card_detail_overlay").is_some(),
                "detail should overlay at {w_px}x{h_px} (board_w={board_w})"
            );
            let col0 = win.find(("board_col", 0usize)).bounds();
            assert!(
                col0.size.width >= px(MIN_COLUMN_WIDTH),
                "column compressed when detail opened at {w_px}x{h_px}: {col0:?}"
            );
        })
        .unwrap();
    }
}

#[test]
fn steer_target_only_in_progress_with_live_owner() {
    use crate::state::board_state::steer_target;
    let live = vec![session("s1", "kai", SessionState::Running)];
    let c = card("c1", CardStatus::InProgress);
    assert_eq!(steer_target(&c, &live).map(|s| s.id.as_str()), Some("s1"));
    let stopped = vec![session("s1", "kai", SessionState::Stopped)];
    assert!(steer_target(&c, &stopped).is_none());
    let errored = vec![session("s1", "kai", SessionState::Error)];
    assert!(steer_target(&c, &errored).is_none());
    let mut no_owner = card("c2", CardStatus::InProgress);
    no_owner.owner_session_id = None;
    assert!(steer_target(&no_owner, &live).is_none());
    let mut done = card("c3", CardStatus::Done);
    done.owner_session_id = Some("s1".into());
    assert!(steer_target(&done, &live).is_none());
    let mut review = card("c4", CardStatus::Review);
    review.owner_session_id = Some("s1".into());
    assert!(steer_target(&review, &live).is_none());
}

#[test]
fn steer_ack_clears_only_its_own_untouched_card() {
    use crate::state::board_state::should_clear_steer;
    assert!(should_clear_steer(Some("a"), "a", "hola", "hola"));
    assert!(should_clear_steer(Some("a"), "a", "hola ", "hola"), "un espacio al final no es escribir mas");
    assert!(!should_clear_steer(Some("b"), "a", "hola", "hola"), "el ack de A no toca B");
    assert!(!should_clear_steer(None, "a", "hola", "hola"));
    assert!(!should_clear_steer(Some("a"), "a", "hola y más", "hola"), "lo nuevo no se pierde");
}

#[gpui_kit::test]
fn archived_cards_leave_columns_and_return_to_done(cx: &mut TestAppContext) {
    // Estados 2, 6 y 7: «Archive» en done, «Unarchive» en la archivada, y vuelve a done.
    // Estados 4-5: el filtro «Archived» lista archivadas y no columnas.
    let mut board = BoardState::default();
    board.set_cards(vec![card("d1", CardStatus::Done), card("r1", CardStatus::Review)]);
    board.upsert_card(archived_card("a1"));
    assert!(board.cards.iter().all(|c| c.archived_at.is_none()));
    assert_eq!(board.archived.iter().map(|c| c.id.as_str()).collect::<Vec<_>>(), vec!["a1"]);

    let (w, view) = open_board(cx, board);
    // done ofrece Archive; review no.
    view.update(cx, |v, cx| {
        v.board.select_card(Some("d1".into()));
        cx.notify();
    });
    cx.update_window(w, |_, win, cx| {
        win.render_frame(cx);
        assert!(win.try_find("archive_btn").is_some());
        assert!(win.try_find("unarchive_btn").is_none());
        win.click("archive_btn", cx);
    })
    .unwrap();
    view.read_with(cx, |v, _| {
        assert!(v.board.cards.iter().all(|c| c.id != "d1"));
        assert!(v.board.archived.iter().any(|c| c.id == "d1"));
    });

    // La archivada ofrece Unarchive y no Archive; al pulsar vuelve a done.
    cx.update_window(w, |_, win, cx| {
        win.render_frame(cx);
        assert!(win.try_find("unarchive_btn").is_some());
        assert!(win.try_find("archive_btn").is_none());
        assert!(win.try_find("mark_done_btn").is_none());
        win.click("unarchive_btn", cx);
    })
    .unwrap();
    view.read_with(cx, |v, _| {
        let back = v.board.cards.iter().find(|c| c.id == "d1").expect("vuelve al tablero");
        assert_eq!(back.status, CardStatus::Done);
        assert_eq!(back.archived_at, None);
    });

    // Filtro Archived: lista la archivada, sin columnas.
    view.update(cx, |v, cx| {
        v.board.filter = BoardFilter::Archived;
        v.board.select_card(None);
        cx.notify();
    });
    cx.update_window(w, |_, win, cx| {
        win.render_frame(cx);
        assert!(win.try_find("board_filter_archived").is_some());
        assert!(win.try_find("archived_list").is_some());
        assert!(win.try_find(("board_col", 0usize)).is_none());
        assert!(win.try_find("archived_card_a1".to_string()).is_some());
        assert!(win.try_find("archived_empty").is_none());
    })
    .unwrap();

    // Sin archivadas: estado vacío.
    view.update(cx, |v, cx| {
        v.board.archived.clear();
        cx.notify();
    });
    cx.update_window(w, |_, win, cx| {
        win.render_frame(cx);
        assert!(win.try_find("archived_empty").is_some());
        assert!(win.try_find("archived_card_a1".to_string()).is_none());
    })
    .unwrap();
}
