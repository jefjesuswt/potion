//! Dev packaging: one `.desktop` entry pointing at the built binary (docs/web-migration.md §1.6).
//! `tauri/scripts/install-desktop.sh` builds and then calls `potion-tauri --install-desktop`.
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

pub const ICON_NAME: &str = "potion-tauri";

fn data_home() -> PathBuf {
    std::env::var_os("XDG_DATA_HOME")
        .map(PathBuf::from)
        .or_else(|| dirs::home_dir().map(|h| h.join(".local").join("share")))
        .unwrap_or_else(|| PathBuf::from(".").join(".local").join("share"))
}

pub fn desktop_path() -> PathBuf {
    data_home().join("applications").join(format!("{ICON_NAME}.desktop"))
}

pub fn icon_path() -> PathBuf {
    data_home()
        .join("icons")
        .join("hicolor")
        .join("512x512")
        .join("apps")
        .join(format!("{ICON_NAME}.png"))
}

/// Absolute `Exec` so it works when launched from the menu (no shell/PATH).
pub fn desktop_entry(exec: &Path) -> String {
    format!(
        "[Desktop Entry]\n\
         Type=Application\n\
         Name=Potion\n\
         Comment=Potion desktop shell (web UI served by the local hub)\n\
         Exec=\"{}\"\n\
         Icon={ICON_NAME}\n\
         Terminal=false\n\
         Categories=Development;\n\
         StartupNotify=true\n\
         StartupWMClass=Potion\n",
        exec.display()
    )
}

/// Writes the icon and the entry; returns the entry path.
pub fn install(exec: &Path, icon: &[u8]) -> io::Result<PathBuf> {
    let icon_path = icon_path();
    if let Some(parent) = icon_path.parent() {
        fs::create_dir_all(parent)?;
    }
    fs::write(&icon_path, icon)?;
    let entry = desktop_path();
    if let Some(parent) = entry.parent() {
        fs::create_dir_all(parent)?;
    }
    fs::write(&entry, desktop_entry(exec))?;
    Ok(entry)
}

pub fn uninstall() -> io::Result<()> {
    for path in [desktop_path(), icon_path()] {
        match fs::remove_file(path) {
            Ok(()) => {}
            Err(e) if e.kind() == io::ErrorKind::NotFound => {}
            Err(e) => return Err(e),
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn entry_has_absolute_exec_and_icon() {
        let entry = desktop_entry(Path::new("/home/me/.local/bin/potion-tauri"));
        assert!(entry.starts_with("[Desktop Entry]\n"));
        assert!(entry.contains("Exec=\"/home/me/.local/bin/potion-tauri\""));
        assert!(entry.contains(&format!("Icon={ICON_NAME}")));
        assert!(entry.contains("Terminal=false"));
    }

    #[test]
    fn paths_live_under_xdg_data_home() {
        // Only checks shape: the live env may or may not define XDG_DATA_HOME.
        assert!(desktop_path().ends_with("applications/potion-tauri.desktop"));
        assert!(icon_path().ends_with("hicolor/512x512/apps/potion-tauri.png"));
    }
}
