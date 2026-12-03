//! RoutinesView handlers: the cards (pause, run, history, delete) and the editor's draft.
use crate::protocol::routine::RoutineSchedule;
use crate::ui::inputs::{read_input, write_input};
use crate::ui::routine_draft::{apply_routine_inputs, draft_from_routine, fill_routine_inputs, new_routine_draft, schedule_of_kind};
use crate::ui::routines::{AccessFlag, RoutineDraftEdit, RoutinesHost};
use crate::ui::routines_view::RoutinesView;
use gpui_kit::component::notification::Notification;
use gpui_kit::component::WindowExt;
use gpui_kit::{Context, Window};

impl RoutinesHost for RoutinesView {
    fn routine_inputs(&self) -> &crate::ui::inputs::RoutineInputs {
        &self.inputs
    }

    fn on_new_routine(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let persona_id = self.personas.first().map(|p| p.id.clone()).unwrap_or_default();
        let draft = new_routine_draft(persona_id);
        fill_routine_inputs(&self.inputs, &draft, window, cx);
        self.state.editing = Some(draft);
        self.state.error = None;
        cx.notify();
    }

    fn on_edit_routine(&mut self, routine_id: String, window: &mut Window, cx: &mut Context<Self>) {
        let Some(routine) = self
            .state
            .list
            .iter()
            .find(|r| r.id == routine_id)
            .cloned()
        else {
            return;
        };
        let draft = draft_from_routine(&routine);
        fill_routine_inputs(&self.inputs, &draft, window, cx);
        self.state.editing = Some(draft);
        cx.notify();
    }

    fn on_toggle_routine(&mut self, routine_id: String, enabled: bool, cx: &mut Context<Self>) {
        let Some(routine) = self
            .state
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
        let call = self.api.save(draft);
        cx.spawn(async move |this, cx| {
            let result = call.await;
            let _ = this.update(cx, |view, cx| {
                match result {
                    Ok(routine) => view.state.upsert(routine),
                    Err(error) => {
                        view.state.error = Some(error.to_string());
                    }
                }
                cx.notify();
            });
        })
        .detach();
    }

    fn on_run_routine(&mut self, routine_id: String, cx: &mut Context<Self>) {
        let call = self.api.run(routine_id);
        cx.spawn(async move |this, cx| {
            let result = call.await;
            let _ = this.update(cx, |view, cx| {
                match result {
                    Ok(run) => view.state.upsert_run(run),
                    Err(error) => {
                        view.state.error = Some(error.to_string());
                    }
                }
                cx.notify();
            });
        })
        .detach();
    }

    fn on_toggle_routine_runs(&mut self, routine_id: String, cx: &mut Context<Self>) {
        if self.state.selected_runs.as_deref() == Some(routine_id.as_str()) {
            self.state.selected_runs = None;
            cx.notify();
            return;
        }
        self.state.selected_runs = Some(routine_id.clone());
        cx.notify();
        let call = self.api.runs(routine_id.clone(), 20);
        cx.spawn(async move |this, cx| {
            let result = call.await;
            let _ = this.update(cx, |view, cx| {
                match result {
                    Ok(runs) => view.state.set_runs(routine_id, runs),
                    Err(error) => {
                        view.state.error = Some(error.to_string());
                    }
                }
                cx.notify();
            });
        })
        .detach();
    }

    fn on_save_routine(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let Some(mut draft) = self.state.editing.clone() else {
            return;
        };
        if let Err(error) = apply_routine_inputs(&mut draft, &self.inputs, cx) {
            self.state.error = Some(error);
            cx.notify();
            return;
        }
        self.state.error = None;
        let call = self.api.save(draft);
        cx.spawn_in(window, async move |this, cx| {
            let result = call.await;
            let _ = this.update_in(cx, |view, window, cx| {
                match result {
                    Ok(routine) => {
                        view.state.upsert(routine);
                        view.state.editing = None;
                    }
                    Err(error) => {
                        view.state.error = Some(error.to_string());
                        window.push_notification(Notification::error(error.to_string()), cx);
                    }
                }
                cx.notify();
            });
        })
        .detach();
    }

    fn on_close_routine_editor(&mut self, cx: &mut Context<Self>) {
        self.state.editing = None;
        cx.notify();
    }

    fn on_delete_routine(&mut self, routine_id: String, cx: &mut Context<Self>) {
        self.state.remove(&routine_id);
        cx.notify();
        let call = self.api.delete(routine_id);
        cx.spawn(async move |this, cx| {
            let result = call.await;
            if let Err(error) = result {
                let _ = this.update(cx, |view, cx| {
                    view.state.error = Some(error.to_string());
                    cx.notify();
                });
            }
        })
        .detach();
    }

    fn on_edit_routine_draft(&mut self, edit: RoutineDraftEdit, window: &mut Window, cx: &mut Context<Self>) {
        if let RoutineDraftEdit::AddCommand = edit {
            let cmd = read_input(&self.inputs.routine_command, cx).trim().to_string();
            if cmd.is_empty() {
                return;
            }
            if let Some(draft) = self.state.editing.as_mut() {
                if !draft.access.commands.contains(&cmd) {
                    draft.access.commands.push(cmd);
                }
            }
            write_input(&self.inputs.routine_command, String::new(), window, cx);
            cx.notify();
            return;
        }
        let schedule = match edit {
            RoutineDraftEdit::ScheduleKind(kind) => {
                let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_millis() as i64);
                Some(schedule_of_kind(kind, &self.inputs, now, cx))
            }
            _ => None,
        };
        if let Some(draft) = self.state.editing.as_mut() {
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

