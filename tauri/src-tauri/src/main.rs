// Linux desktop shell for the Potion web UI (docs/web-migration.md §1.6).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    potion_tauri::run();
}
