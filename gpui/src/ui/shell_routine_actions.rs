use crate::protocol::board_requests::{RoutineIdPayload, RoutineSavePayload};
use crate::protocol::routine::{Routine, RoutineMissedRuns, RoutineNotify, RoutineRun, RoutineSchedule};
use crate::ui::phase4_inputs::{read_input, write_input};
use crate::ui::routine_draft::{apply_routine_inputs, draft_from_routine, fill_routine_inputs, new_routine_draft, schedule_of_kind};
use crate::ui::routines::{AccessFlag, RoutinesHost};
use crate::ui::routines_editor::ScheduleKind;
use crate::ui::shell::ShellView;
use gpui_kit::component::notification::Notification;
use gpui_kit::component::WindowExt;
use gpui_kit::{Context, Window};
use std::sync::Arc;

impl RoutinesHost for ShellView {
    fn routine_inputs(&self) -> &crate::ui::phase4_inputs::Phase4Inputs {
        &self.phase4_inputs
    }

    fn on_new_routine(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let persona_id = self
            .state
            .personas
            .first()
            .map(|p| p.id.clone())
            .unwrap_or_default();
        let draft = new_routine_draft(persona_id);
        fill_routine_inputs(&self.phase4_inputs, &draft, window, cx);
        self.state.phase4.editing_routine = Some(draft);
        self.state.phase4.routines_error = None;
        cx.notify();
    }

    fn on_edit_routine(&mut self, routine_id: String, window: &mut Window, cx: &mut Context<Self>) {
        let Some(routine) = self
            .state
            .phase4
            .routines
            .iter()
            .find(|r| r.id == routine_id)
            .cloned()
        else {
            return;
        };
        let draft = draft_from_routine(&routine);
        fill_routine_inputs(&self.phase4_inputs, &draft, window, cx);
        self.state.phase4.editing_routine = Some(draft);
        cx.notify();
    }

    fn on_toggle_routine(&mut self, routine_id: String, enabled: bool, cx: &mut Context<Self>) {
        let Some(routine) = self
            .state
            .phase4
            .routines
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
                    Ok(routine) => view.state.phase4.upsert_routine(routine),
                    Err(error) => {
                        view.state.phase4.routines_error = Some(error.to_string());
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
                    Ok(run) => view.state.phase4.upsert_routine_run(run),
                    Err(error) => {
                        view.state.phase4.routines_error = Some(error.to_string());
                    }
                }
                cx.notify();
            });
        })
        .detach();
    }

    fn on_toggle_routine_runs(&mut self, routine_id: String, cx: &mut Context<Self>) {
        if self.state.phase4.selected_routine_runs.as_deref() == Some(routine_id.as_str()) {
            self.state.phase4.selected_routine_runs = None;
            cx.notify();
            return;
        }
        self.state.phase4.selected_routine_runs = Some(routine_id.clone());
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
                    Ok(runs) => view.state.phase4.set_routine_runs(routine_id, runs),
                    Err(error) => {
                        view.state.phase4.routines_error = Some(error.to_string());
                    }
                }
                cx.notify();
            });
        })
        .detach();
    }

    fn on_save_routine(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let Some(mut draft) = self.state.phase4.editing_routine.clone() else {
            return;
        };
        if let Err(error) = apply_routine_inputs(&mut draft, &self.phase4_inputs, cx) {
            self.state.phase4.routines_error = Some(error);
            cx.notify();
            return;
        }
        self.state.phase4.routines_error = None;
        let client = Arc::clone(&self.client);
        cx.spawn_in(window, async move |this, cx| {
            let result = client
                .call::<_, Routine>("routine.save", &RoutineSavePayload { routine: draft })
                .await;
            let _ = this.update_in(cx, |view, window, cx| {
                match result {
                    Ok(routine) => {
                        view.state.phase4.upsert_routine(routine);
                        view.state.phase4.editing_routine = None;
                    }
                    Err(error) => {
                        view.state.phase4.routines_error = Some(error.to_string());
                        window.push_notification(Notification::error(error.to_string()), cx);
                    }
                }
                cx.notify();
            });
        })
        .detach();
    }

    fn on_close_routine_editor(&mut self, cx: &mut Context<Self>) {
        self.state.phase4.editing_routine = None;
        cx.notify();
    }

    fn on_delete_routine(&mut self, routine_id: String, cx: &mut Context<Self>) {
        self.state.phase4.remove_routine(&routine_id);
        cx.notify();
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let result = client
                .call::<_, serde_json::Value>("routine.delete", &RoutineIdPayload { routine_id })
                .await;
            if let Err(error) = result {
                let _ = this.update(cx, |view, cx| {
                    view.state.phase4.routines_error = Some(error.to_string());
                    cx.notify();
                });
            }
        })
        .detach();
    }

    fn on_schedule_kind(&mut self, kind: ScheduleKind, _window: &mut Window, cx: &mut Context<Self>) {
        let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_millis() as i64);
        let schedule = schedule_of_kind(kind, &self.phase4_inputs, now, cx);
        if let Some(draft) = self.state.phase4.editing_routine.as_mut() {
            draft.schedule = schedule;
        }
        cx.notify();
    }

    fn on_set_routine_weekday(&mut self, day: u8, cx: &mut Context<Self>) {
        if let Some(RoutineSchedule::Weekly { day_of_week, .. }) = self.state.phase4.editing_routine.as_mut().map(|d| &mut d.schedule) {
            *day_of_week = day;
        }
        cx.notify();
    }

    fn on_set_routine_persona(&mut self, persona_id: String, cx: &mut Context<Self>) {
        if let Some(draft) = self.state.phase4.editing_routine.as_mut() {
            draft.persona_id = persona_id;
        }
        cx.notify();
    }

    fn on_toggle_routine_access(&mut self, flag: AccessFlag, on: bool, cx: &mut Context<Self>) {
        if let Some(draft) = self.state.phase4.editing_routine.as_mut() {
            match flag {
                AccessFlag::Edits => draft.access.edits = on,
                AccessFlag::Web => draft.access.web = on,
            }
        }
        cx.notify();
    }

    fn on_add_routine_command(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let cmd = read_input(&self.phase4_inputs.routine_command, cx).trim().to_string();
        if cmd.is_empty() {
            return;
        }
        if let Some(draft) = self.state.phase4.editing_routine.as_mut() {
            if !draft.access.commands.contains(&cmd) {
                draft.access.commands.push(cmd);
            }
        }
        write_input(&self.phase4_inputs.routine_command, String::new(), window, cx);
        cx.notify();
    }

    fn on_remove_routine_command(&mut self, index: usize, cx: &mut Context<Self>) {
        if let Some(draft) = self.state.phase4.editing_routine.as_mut() {
            if index < draft.access.commands.len() {
                draft.access.commands.remove(index);
            }
        }
        cx.notify();
    }

    fn on_set_routine_missed(&mut self, missed: RoutineMissedRuns, cx: &mut Context<Self>) {
        if let Some(draft) = self.state.phase4.editing_routine.as_mut() {
            draft.missed_runs = missed;
        }
        cx.notify();
    }

    fn on_set_routine_notify(&mut self, notify: RoutineNotify, cx: &mut Context<Self>) {
        if let Some(draft) = self.state.phase4.editing_routine.as_mut() {
            draft.notify = notify;
        }
        cx.notify();
    }

    fn on_toggle_routine_editor_enabled(&mut self, checked: bool, cx: &mut Context<Self>) {
        if let Some(draft) = self.state.phase4.editing_routine.as_mut() {
            draft.enabled = checked;
        }
        cx.notify();
    }
}
