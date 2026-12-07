//! BoardView as its own entity: loads through `BoardApi`, applies `board.changed`, moves cards and
//! sends what leaves the board as `BoardEvent`.
use super::detail::CardDetailHost;
use super::tile::CardTileHost;
use super::view::{BoardContext, BoardEvent, BoardView};
use crate::client::board_api::{BoardApi, Call};
use crate::client::HubError;
use crate::protocol::board::{Card, CardStatus, EvidenceLink};
use crate::protocol::board_requests::*;
use crate::protocol::models::{SendMode, SessionState, SessionSummary};
use crate::protocol::requests::SessionSendPayload;
use gpui_kit::{AppContext, Entity, TestAppContext, WindowOptions};
use std::cell::RefCell;
use std::rc::Rc;

fn card(id: &str, status: CardStatus) -> Card {
    Card {
        id: id.into(),
        project_dir: "/repo".into(), environment: None,
        title: format!("Card {id}"),
        body: String::new(),
        feature: None,
        status,
        owner_session_id: Some("s1".into()),
        assignees: vec![],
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

/// Answers from memory and records what the board asked for.
#[derive(Default)]
struct FakeBoardApi {
    calls: RefCell<Vec<String>>,
}

fn ready<T: 'static>(value: Result<T, HubError>) -> Call<T> {
    Box::pin(async move { value })
}

fn unused<T: 'static>() -> Call<T> {
    ready(Err(HubError::Unavailable("not in this test".into())))
}

impl BoardApi for FakeBoardApi {
    fn cards(&self) -> Call<Vec<Card>> {
        self.calls.borrow_mut().push("board.get".into());
        ready(Ok(vec![card("a", CardStatus::Ready), card("b", CardStatus::Verified)]))
    }
    fn archived(&self) -> Call<Vec<Card>> {
        self.calls.borrow_mut().push("board.archived".into());
        ready(Ok(vec![]))
    }
    fn create_card(&self, _: CardCreatePayload) -> Call<Card> { unused() }
    fn move_card(&self, p: CardMovePayload) -> Call<Card> {
        self.calls.borrow_mut().push(format!("card.move {} {:?}", p.card_id, p.to));
        ready(Ok(card(&p.card_id, p.to)))
    }
    fn assign(&self, _: CardAssignPayload) -> Call<Card> { unused() }
    fn comment(&self, _: CardCommentPayload) -> Call<Card> { unused() }
    fn review(&self, _: CardReviewPayload) -> Call<SessionSummary> { unused() }
    fn rerun_gate(&self, _: CardRerunGatePayload) -> Call<Card> { unused() }
    fn start_arena(&self, _: CardArenaStartPayload) -> Call<Card> { unused() }
    fn promote_attempt(&self, _: CardArenaPromotePayload) -> Call<Card> { unused() }
    fn discard_arena(&self, _: CardArenaDiscardPayload) -> Call<Card> { unused() }
    fn evidence_link(&self, _: EvidenceLinkPayload) -> Call<EvidenceLink> { unused() }
    fn submit_verdict(&self, _: VerdictSubmitPayload) -> Call<Card> { unused() }
    fn archive_card(&self, p: CardArchivePayload) -> Call<Card> {
        self.calls.borrow_mut().push(format!("card.archive {}", p.card_id));
        let mut c = card(&p.card_id, CardStatus::Done);
        c.archived_at = Some(7);
        ready(Ok(c))
    }
    fn unarchive_card(&self, p: CardArchivePayload) -> Call<Card> {
        self.calls.borrow_mut().push(format!("card.unarchive {}", p.card_id));
        ready(Ok(card(&p.card_id, CardStatus::Done)))
    }
    fn send_to_session(&self, _: SessionSendPayload) -> Call<()> { unused() }
    fn http_base(&self) -> Option<String> { None }
}

fn open(cx: &mut TestAppContext, api: Rc<dyn BoardApi>) -> (gpui_kit::AnyWindowHandle, Entity<BoardView>) {
    cx.update(gpui_kit::init);
    cx.update(|cx| {
        gpui_kit::open_window(WindowOptions::default(), cx, move |window, cx| {
            cx.new(|cx| {
                let mut board = BoardView::new(api, window, cx);
                board.set_context(BoardContext { width: 1200.0, dark: true, ..Default::default() });
                board
            })
        })
        .unwrap()
    })
}

#[gpui_kit::test]
fn board_view_loads_moves_and_reports_through_its_gateway(cx: &mut TestAppContext) {
    let api = Rc::new(FakeBoardApi::default());
    let dyn_api: Rc<dyn BoardApi> = api.clone();
    let (window, board) = open(cx, dyn_api);
    let events: Rc<RefCell<Vec<String>>> = Rc::default();
    let seen = Rc::clone(&events);
    let _sub = cx.update(|cx| {
        cx.subscribe(&board, move |_, event: &BoardEvent, _| {
            if let BoardEvent::OpenSession(id) = event {
                seen.borrow_mut().push(id.clone());
            }
        })
    });

    board.update(cx, |b, cx| b.load(cx));
    cx.run_until_parked();
    board.read_with(cx, |b, _| {
        assert_eq!(b.state.cards.len(), 2);
        assert_eq!(b.cards_to_confirm(), 1, "one Verified card waits for the user");
    });

    // `board.changed` from the hub replaces the card in place.
    board.update(cx, |b, cx| b.apply_card(card("a", CardStatus::InProgress), cx));
    board.read_with(cx, |b, _| assert_eq!(b.state.cards.iter().find(|c| c.id == "a").unwrap().status, CardStatus::InProgress));

    // Blocked asks for a reason first; any other column goes to the hub.
    cx.update_window(window, |_, _, cx| {
        board.update(cx, |b, cx| b.on_move_card("a".into(), CardStatus::Blocked, cx));
    })
    .unwrap();
    board.read_with(cx, |b, _| assert_eq!(b.state.blocking_card_id.as_deref(), Some("a")));
    board.update(cx, |b, cx| b.on_move_card("b".into(), CardStatus::Done, cx));
    cx.run_until_parked();
    board.read_with(cx, |b, _| assert_eq!(b.state.cards.iter().find(|c| c.id == "b").unwrap().status, CardStatus::Done));
    assert_eq!(*api.calls.borrow(), vec!["board.get".to_string(), "board.archived".to_string(), "card.move b Done".to_string()]);

    // Opening the owner's chat leaves the board: the shell gets an event.
    cx.update_window(window, |_, window, cx| {
        board.update(cx, |b, cx| b.on_open_owner_chat("s1".into(), window, cx));
    })
    .unwrap();
    assert_eq!(*events.borrow(), vec!["s1".to_string()]);
}

fn live_session(id: &str) -> SessionSummary {
    SessionSummary {
        node_id: None,
        id: id.into(),
        persona_id: "kai".into(),
        kind: None,
        runtime: None,
        project_dir: "/repo".into(), environment: None,
        title: "Work".into(),
        state: SessionState::Running,
        parent_session_id: None, started_by: None,
        preview: None,
        model: "sonnet".into(),
        effort: None,
        permission_mode: Default::default(),
        created_at: 1,
        updated_at: 2,
    }
}

/// Responde de memoria y anota cada `session.send` (feature steer-desde-la-tarjeta, estados 5-6).
struct SteerApi {
    sent: RefCell<Vec<SessionSendPayload>>,
    fail: bool,
}

impl BoardApi for SteerApi {
    fn cards(&self) -> Call<Vec<Card>> { unused() }
    fn create_card(&self, _: CardCreatePayload) -> Call<Card> { unused() }
    fn move_card(&self, _: CardMovePayload) -> Call<Card> { unused() }
    fn assign(&self, _: CardAssignPayload) -> Call<Card> { unused() }
    fn comment(&self, _: CardCommentPayload) -> Call<Card> { unused() }
    fn review(&self, _: CardReviewPayload) -> Call<SessionSummary> { unused() }
    fn rerun_gate(&self, _: CardRerunGatePayload) -> Call<Card> { unused() }
    fn start_arena(&self, _: CardArenaStartPayload) -> Call<Card> { unused() }
    fn promote_attempt(&self, _: CardArenaPromotePayload) -> Call<Card> { unused() }
    fn discard_arena(&self, _: CardArenaDiscardPayload) -> Call<Card> { unused() }
    fn evidence_link(&self, _: EvidenceLinkPayload) -> Call<EvidenceLink> { unused() }
    fn submit_verdict(&self, _: VerdictSubmitPayload) -> Call<Card> { unused() }
    fn archived(&self) -> Call<Vec<Card>> { unused() }
    fn archive_card(&self, _: CardArchivePayload) -> Call<Card> { unused() }
    fn unarchive_card(&self, _: CardArchivePayload) -> Call<Card> { unused() }
    fn send_to_session(&self, p: SessionSendPayload) -> Call<()> {
        self.sent.borrow_mut().push(p);
        if self.fail {
            ready(Err(HubError::Unavailable("el hub no responde".into())))
        } else {
            ready(Ok(()))
        }
    }
    fn http_base(&self) -> Option<String> { None }
}

fn open_steer(cx: &mut TestAppContext, api: Rc<SteerApi>) -> (gpui_kit::AnyWindowHandle, Entity<BoardView>) {
    let dyn_api: Rc<dyn BoardApi> = api;
    let (window, board) = open(cx, dyn_api);
    board.update(cx, |b, cx| {
        b.context.sessions = Rc::new(vec![live_session("s1")]);
        b.set_cards(vec![card("a", CardStatus::InProgress)], cx);
    });
    (window, board)
}

fn steer_text(board: &Entity<BoardView>, window: gpui_kit::AnyWindowHandle, text: &str, cx: &mut TestAppContext) {
    cx.update_window(window, |_, window, cx| {
        board.update(cx, |b, cx| {
            b.inputs.steer.update(cx, |s, cx| s.set_value(text, window, cx));
        });
    })
    .unwrap();
    cx.run_until_parked();
}

fn steer_value(board: &Entity<BoardView>, cx: &mut TestAppContext) -> String {
    board.read_with(cx, |b, cx| b.inputs.steer.read(cx).value().to_string())
}

/// Estado 5: el payload lleva owner + texto en modo steer y el campo se vacía con el ack.
#[gpui_kit::test]
fn steer_sends_steer_mode_and_clears_on_ack(cx: &mut TestAppContext) {
    let api = Rc::new(SteerApi { sent: RefCell::new(vec![]), fail: false });
    let (window, board) = open_steer(cx, api.clone());
    board.update(cx, |b, cx| {
        b.state.select_card(Some("a".into()));
        cx.notify();
    });
    steer_text(&board, window, "hola", cx);
    cx.update_window(window, |_, window, cx| {
        board.update(cx, |b, cx| b.on_steer_worker("a".into(), window, cx));
    })
    .unwrap();
    cx.run_until_parked();
    assert_eq!(api.sent.borrow().len(), 1, "un solo session.send");
    let p = &api.sent.borrow()[0];
    assert_eq!(p.session_id, "s1");
    assert_eq!(p.text, "hola");
    assert_eq!(p.mode, SendMode::Steer);
    assert!(steer_value(&board, cx).is_empty(), "el campo se vacía con el ack");
}

/// Estado 6: si el hub rechaza, el texto se queda para reintentarlo.
#[gpui_kit::test]
fn steer_keeps_text_when_hub_rejects(cx: &mut TestAppContext) {
    let api = Rc::new(SteerApi { sent: RefCell::new(vec![]), fail: true });
    let (window, board) = open_steer(cx, api.clone());
    steer_text(&board, window, "hola", cx);
    cx.update_window(window, |_, window, cx| {
        board.update(cx, |b, cx| b.on_steer_worker("a".into(), window, cx));
    })
    .unwrap();
    cx.run_until_parked();
    assert_eq!(api.sent.borrow().len(), 1);
    assert_eq!(steer_value(&board, cx), "hola", "el texto se queda al fallar");
}

/// Sin texto no sale nada al hub.
#[gpui_kit::test]
fn steer_sends_nothing_when_empty(cx: &mut TestAppContext) {
    let api = Rc::new(SteerApi { sent: RefCell::new(vec![]), fail: false });
    let (window, board) = open_steer(cx, api.clone());
    steer_text(&board, window, "   ", cx);
    cx.update_window(window, |_, window, cx| {
        board.update(cx, |b, cx| b.on_steer_worker("a".into(), window, cx));
    })
    .unwrap();
    cx.run_until_parked();
    assert!(api.sent.borrow().is_empty(), "vacío no envía");
}

/// El borrador es de la tarjeta: al abrir otra, el campo amanece vacío.
#[gpui_kit::test]
fn selecting_another_card_clears_steer_draft(cx: &mut TestAppContext) {
    let api = Rc::new(SteerApi { sent: RefCell::new(vec![]), fail: false });
    let (window, board) = open_steer(cx, api);
    steer_text(&board, window, "para Kai: no toques el hub", cx);
    cx.update_window(window, |_, window, cx| {
        board.update(cx, |b, cx| b.on_select_card("b".into(), window, cx));
    })
    .unwrap();
    cx.run_until_parked();
    assert!(steer_value(&board, cx).is_empty(), "cambiar de tarjeta vacía el borrador");
}

/// Reabrir la tarjeta que ya está abierta no borra lo escrito.
#[gpui_kit::test]
fn selecting_open_card_keeps_steer_draft(cx: &mut TestAppContext) {
    let api = Rc::new(SteerApi { sent: RefCell::new(vec![]), fail: false });
    let (window, board) = open_steer(cx, api);
    board.update(cx, |b, cx| {
        b.state.select_card(Some("a".into()));
        cx.notify();
    });
    steer_text(&board, window, "sigo aquí", cx);
    cx.update_window(window, |_, window, cx| {
        board.update(cx, |b, cx| b.on_select_card("a".into(), window, cx));
    })
    .unwrap();
    cx.run_until_parked();
    assert_eq!(steer_value(&board, cx), "sigo aquí", "la misma tarjeta no vacía");
}

/// Un doble clic manda un solo steer: el segundo se ignora mientras el primero vuela.
#[gpui_kit::test]
fn double_steer_sends_once(cx: &mut TestAppContext) {
    let api = Rc::new(SteerApi { sent: RefCell::new(vec![]), fail: false });
    let (window, board) = open_steer(cx, api.clone());
    steer_text(&board, window, "hola", cx);
    cx.update_window(window, |_, window, cx| {
        board.update(cx, |b, cx| b.on_steer_worker("a".into(), window, cx));
        board.update(cx, |b, cx| b.on_steer_worker("a".into(), window, cx));
    })
    .unwrap();
    cx.run_until_parked();
    assert_eq!(api.sent.borrow().len(), 1, "un doble clic = un session.send");
}
