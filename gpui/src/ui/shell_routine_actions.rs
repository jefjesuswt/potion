use crate::protocol::board_requests::{RoutineIdPayload, RoutineSavePayload};
use crate::protocol::routine::{Routine, RoutineRun, RoutineSchedule};
use crate::ui::inputs::{read_input, write_input};
use crate::ui::routine_draft::{apply_routine_inputs, draft_from_routine, fill_routine_inputs, new_routine_draft, schedule_of_kind};
use crate::ui::routines::{AccessFlag, RoutineDraftEdit, RoutinesHost};
use crate::ui::shell::ShellView;
use gpui_kit::component::notification::Notification;
use gpui_kit::component::WindowExt;
use gpui_kit::{Context, Window};
use std::sync::Arc;

impl RoutinesHost for ShellView {
    fn routine_inputs(&self) -> &crate::ui::inputs::RoutineInputs {
        &self.routine_inputs
    }

    fn on_new_routine(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let persona_id = self
            .state
            .personas
            .first()
            .map(|p| p.id.clone())
            .unwrap_or_default();
        let draft = new_routine_draft(persona_id);
        fill_routine_inputs(&self.routine_inputs, &draft, window, cx);
        self.state.routines.editing = Some(draft);
        self.state.routines.error = None;
        cx.notify();
    }

    fn on_edit_routine(&mut self, routine_id: String, window: &mut Window, cx: &mut Context<Self>) {
        let Some(routine) = self
            .state
            .routines
            .list
            .iter()
            .find(|r| r.id == routine_id)
            .cloned()
        else {
            return;
        };
        let draft = draft_from_routine(&routine);
        fill_routine_inputs(&self.routine_inputs, &draft, window, cx);
        self.state.routines.editing = Some(draft);
        cx.notify();
    }

    fn on_toggle_routine(&mut self, routine_id: String, enabled: bool, cx: &mut Context<Self>) {
        let Some(routine) = self
            .state
            .routines
            .list
            .iter_mut()
            .find(|r| r.id == routine_id)
        else {
            return;
        };
        routine.enabled = enabled;
        if !enabled {
            routine.next_run_at = None;
        }
        let mut draft = draft_from_routine(routine);
        draft.enabled = enabled;
        cx.notify();
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let result = client
                .call::<_, Routine>("routine.save", &RoutineSavePayload { routine: draft })
                .await;
            let _ = this.update(cx, |view, cx| {
                match result {
                    Ok(routine) => view.state.routines.upsert(routine),
                    Err(error) => {
                        view.state.routines.error = Some(error.to_string());
                    }
                }
                cx.notify();
            });
        })
        .detach();
    }

    fn on_run_routine(&mut self, routine_id: String, cx: &mut Context<Self>) {
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let result = client
                .call::<_, RoutineRun>("routine.run", &RoutineIdPayload { routine_id })
                .await;
            let _ = this.update(cx, |view, cx| {
                match result {
                    Ok(run) => view.state.routines.upsert_run(run),
                    Err(error) => {
                        view.state.routines.error = Some(error.to_string());
                    }
                }
                cx.notify();
            });
        })
        .detach();
    }

    fn on_toggle_routine_runs(&mut self, routine_id: String, cx: &mut Context<Self>) {
        if self.state.routines.selected_runs.as_deref() == Some(routine_id.as_str()) {
            self.state.routines.selected_runs = None;
            cx.notify();
            return;
        }
        self.state.routines.selected_runs = Some(routine_id.clone());
        cx.notify();
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let payload = crate::protocol::board_requests::RoutineRunsPayload {
                routine_id: routine_id.clone(),
                limit: 20,
            };
            let result = client
                .call::<_, Vec<RoutineRun>>("routine.runs", &payload)
                .await;
            let _ = this.update(cx, |view, cx| {
                match result {
                    Ok(runs) => view.state.routines.set_runs(routine_id, runs),
                    Err(error) => {
                        view.state.routines.error = Some(error.to_string());
                    }
                }
                cx.notify();
            });
        })
        .detach();
    }

    fn on_save_routine(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let Some(mut draft) = self.state.routines.editing.clone() else {
            return;
        };
        if let Err(error) = apply_routine_inputs(&mut draft, &self.routine_inputs, cx) {
            self.state.routines.error = Some(error);
            cx.notify();
            return;
        }
        self.state.routines.error = None;
        let client = Arc::clone(&self.client);
        cx.spawn_in(window, async move |this, cx| {
            let result = client
                .call::<_, Routine>("routine.save", &RoutineSavePayload { routine: draft })
                .await;
            let _ = this.update_in(cx, |view, window, cx| {
                match result {
                    Ok(routine) => {
                        view.state.routines.upsert(routine);
                        view.state.routines.editing = None;
                    }
                    Err(error) => {
                        view.state.routines.error = Some(error.to_string());
                        window.push_notification(Notification::error(error.to_string()), cx);
                    }
                }
                cx.notify();
            });
        })
        .detach();
    }

    fn on_close_routine_editor(&mut self, cx: &mut Context<Self>) {
        self.state.routines.editing = None;
        cx.notify();
    }

    fn on_delete_routine(&mut self, routine_id: String, cx: &mut Context<Self>) {
        self.state.routines.remove(&routine_id);
        cx.notify();
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let result = client
                .call::<_, serde_json::Value>("routine.delete", &RoutineIdPayload { routine_id })
                .await;
            if let Err(error) = result {
                let _ = this.update(cx, |view, cx| {
                    view.state.routines.error = Some(error.to_string());
                    cx.notify();
                });
            }
        })
        .detach();
    }

    fn on_edit_routine_draft(&mut self, edit: RoutineDraftEdit, window: &mut Window, cx: &mut Context<Self>) {
        if let RoutineDraftEdit::AddCommand = edit {
            let cmd = read_input(&self.routine_inputs.routine_command, cx).trim().to_string();
            if cmd.is_empty() {
                return;
            }
            if let Some(draft) = self.state.routines.editing.as_mut() {
                if !draft.access.commands.contains(&cmd) {
                    draft.access.commands.push(cmd);
                }
            }
            write_input(&self.routine_inputs.routine_command, String::new(), window, cx);
            cx.notify();
            return;
        }
        let schedule = match edit {
            RoutineDraftEdit::ScheduleKind(kind) => {
                let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_millis() as i64);
                Some(schedule_of_kind(kind, &self.routine_inputs, now, cx))
            }
            _ => None,
        };
        if let Some(draft) = self.state.routines.editing.as_mut() {
            match edit {
                RoutineDraftEdit::ScheduleKind(_) => {
                    if let Some(schedule) = schedule {
                        draft.schedule = schedule;
                    }
                }
                RoutineDraftEdit::Weekday(day) => {
                    if let RoutineSchedule::Weekly { day_of_week, .. } = &mut draft.schedule {
                        *day_of_week = day;
                    }
                }
                RoutineDraftEdit::Persona(persona_id) => draft.persona_id = persona_id,
                RoutineDraftEdit::Access(AccessFlag::Edits, on) => draft.access.edits = on,
                RoutineDraftEdit::Access(AccessFlag::Web, on) => draft.access.web = on,
                RoutineDraftEdit::RemoveCommand(index) => {
                    if index < draft.access.commands.len() {
                        draft.access.commands.remove(index);
                    }
                }
                RoutineDraftEdit::Missed(missed) => draft.missed_runs = missed,
                RoutineDraftEdit::Notify(notify) => draft.notify = notify,
                RoutineDraftEdit::AddCommand => {}
            }
        }
        cx.notify();
    }
}

impl ShellView {
    pub fn load_routines(&mut self, cx: &mut Context<Self>) {
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let payload = crate::protocol::board_requests::RoutinesListPayload::default();
            let result = client
                .call::<_, Vec<Routine>>("routines.list", &payload)
                .await;
            let _ = this.update(cx, |view, cx| {
                match result {
                    Ok(list) => {
                        view.state.routines.list = list;
                        view.state.routines.list.sort_by(|a, b| a.name.cmp(&b.name));
                        view.state.routines.error = None;
                    }
                    Err(error) => {
                        view.state.routines.error = Some(error.to_string());
                    }
                }
                cx.notify();
            });
        })
        .detach();
    }
}
