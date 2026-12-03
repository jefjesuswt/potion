//! RoutinesView as its own entity: loads, pauses and deletes through `RoutinesApi` and applies the hub's
//! `routine.changed` / `routine.deleted`.
use super::routines::RoutinesHost;
use super::routines_view::RoutinesView;
use crate::client::routines_api::{Call, RoutinesApi};
use crate::protocol::routine::{Routine, RoutineDraft, RoutineRun};
use gpui_kit::test::TestWindowExt;
use gpui_kit::{AppContext, TestAppContext, WindowOptions};
use std::cell::RefCell;
use std::rc::Rc;

fn routine(id: &str, name: &str) -> Routine {
    serde_json::from_value(serde_json::json!({
        "id": id, "name": name, "personaId": "ada", "prompt": "check",
        "schedule": {"kind": "daily", "hour": 9, "minute": 0}, "enabled": true,
        "access": {"edits": false, "web": false, "commands": []},
        "createdAt": 1, "updatedAt": 1
    }))
    .expect("routine fixture")
}

#[derive(Default)]
struct FakeRoutinesApi {
    calls: RefCell<Vec<String>>,
}

impl RoutinesApi for FakeRoutinesApi {
    fn list(&self) -> Call<Vec<Routine>> {
        self.calls.borrow_mut().push("routines.list".into());
        Box::pin(async { Ok(vec![routine("r2", "Zeta"), routine("r1", "Audit")]) })
    }
    fn save(&self, draft: RoutineDraft) -> Call<Routine> {
        self.calls.borrow_mut().push(format!("routine.save enabled={}", draft.enabled));
        let mut saved = routine(draft.id.as_deref().unwrap_or("new"), &draft.name);
        saved.enabled = draft.enabled;
        Box::pin(async move { Ok(saved) })
    }
    fn delete(&self, routine_id: String) -> Call<()> {
        self.calls.borrow_mut().push(format!("routine.delete {routine_id}"));
        Box::pin(async { Ok(()) })
    }
    fn run(&self, _: String) -> Call<RoutineRun> {
        Box::pin(async { Err(crate::client::HubError::Timeout) })
    }
    fn runs(&self, _: String, _: u32) -> Call<Vec<RoutineRun>> {
        Box::pin(async { Ok(vec![]) })
    }
}

#[gpui_kit::test]
fn routines_view_loads_pauses_deletes_and_follows_the_hub(cx: &mut TestAppContext) {
    let api = Rc::new(FakeRoutinesApi::default());
    let gateway = Rc::clone(&api);
    cx.update(gpui_kit::init);
    let (window, view) = cx.update(|cx| {
        gpui_kit::open_window(WindowOptions::default(), cx, move |window, cx| cx.new(|cx| RoutinesView::new(gateway, window, cx)))
            .unwrap()
    });

    view.update(cx, |v, cx| v.load(cx));
    cx.run_until_parked();
    view.read_with(cx, |v, _| {
        let names: Vec<_> = v.state.list.iter().map(|r| r.name.as_str()).collect();
        assert_eq!(names, ["Audit", "Zeta"], "sorted by name");
    });
    cx.update_window(window, |_, win, cx| {
        win.render_frame(cx);
        assert!(win.try_find("routine_new").is_some());
    })
    .unwrap();

    view.update(cx, |v, cx| v.on_toggle_routine("r1".into(), false, cx));
    cx.run_until_parked();
    view.read_with(cx, |v, _| assert!(!v.state.list.iter().find(|r| r.id == "r1").unwrap().enabled));

    view.update(cx, |v, cx| v.on_delete_routine("r2".into(), cx));
    cx.run_until_parked();
    assert_eq!(*api.calls.borrow(), ["routines.list", "routine.save enabled=false", "routine.delete r2"]);

    // The hub's own events land in the same state.
    view.update(cx, |v, cx| v.apply_changed(routine("r3", "Backup"), cx));
    view.update(cx, |v, cx| v.apply_deleted("r1", cx));
    view.read_with(cx, |v, _| {
        let ids: Vec<_> = v.state.list.iter().map(|r| r.id.as_str()).collect();
        assert_eq!(ids, ["r3"]);
    });
}
