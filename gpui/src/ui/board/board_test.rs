use super::arena::ArenaHost;
use super::detail::CardDetailHost;
use super::inputs::BoardInputs;
use super::render_board_area;
use super::tile::CardTileHost;
use super::BoardHost;
use crate::client::http::http_base_of;
use crate::protocol::board::{
    Actor, Arena, ArenaAttempt, ArenaStatus, Card, CardStatus, Evidence, EvidenceKind, GateRun,
    GateStage, GateStatus, GateStep, Verdict, VerdictValue,
};
use crate::protocol::models::SessionSummary;
use crate::protocol::persona::PersonaSummary;
use crate::state::board_state::{
    evidence_view_kind, parse_tsv, reviewers, rule_card_payload, BoardFilter, BoardState,
    EvidencePreview, EvidenceViewKind, MoveRejection,
};
use crate::state::pipeline::{gate_summary, pipeline_steps, retries_count, StepState};
use gpui_kit::test::TestWindowExt;
use gpui_kit::{
    point, px, size, AppContext, Bounds, Context, IntoElement, Render, TestAppContext, Window,
    WindowBounds, WindowOptions,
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
fn pipeline_gates_evidence_and_rule_helpers_match_spec() {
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
    fn on_set_project_filter(&mut self, project: Option<String>, cx: &mut Context<Self>) {
        self.board.project_filter = project;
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

impl CardTileHost for BoardHarness {
    fn on_select_card(&mut self, card_id: String, cx: &mut Context<Self>) {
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
    fn on_make_rule(&mut self, _: String, _: String, _: &mut Window, _: &mut Context<Self>) {}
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
    fn on_open_arena_session(&mut self, sid: String, _: &mut Window, _: &mut Context<Self>) {
        self.opened_chats.push(sid);
    }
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
        PersonaSummary { id: "rex".into(), name: "Rex".into(), role: "revisor".into(), model: "opus".into(), color: Some("amber".into()), shape: None, effort: None, permission_mode: Default::default(), runtime: "claude".into(), memory_chars: None },
    ]
}

fn open_board(cx: &mut TestAppContext, board: BoardState) -> (gpui_kit::AnyWindowHandle, gpui_kit::Entity<BoardHarness>) {
    cx.update(gpui_kit::init);
    let opts = WindowOptions {
        window_bounds: Some(WindowBounds::Windowed(Bounds::new(
            point(px(0.0), px(0.0)),
            size(px(1280.0), px(900.0)),
        ))),
        ..Default::default()
    };
    cx.update(|cx| {
        gpui_kit::open_window(opts, cx, |window, cx| {
            cx.new(|cx| BoardHarness {
                board,
                personas: sample_personas(),
                sessions: vec![],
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
