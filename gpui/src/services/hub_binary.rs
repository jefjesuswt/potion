//! Which command starts the local hub. In order: `hubCommand` from `config.yaml` (development: point it at the
//! source), the `potion-hub` binary shipped next to this executable (the release package), or `potion-hub` in PATH.

use std::path::{Path, PathBuf};

pub const HUB_BINARY: &str = "potion-hub";

/// Pure decision, with the executable's path and the PATH lookup injected for tests.
pub fn resolve_hub_command(
    configured: Option<String>,
    current_exe: Option<&Path>,
    find_in_path: impl Fn(&str) -> Option<PathBuf>,
) -> Option<String> {
    if let Some(cmd) = configured.filter(|c| !c.trim().is_empty()) {
        return Some(cmd);
    }
    let sibling = current_exe
        .and_then(Path::parent)
        .map(|dir| dir.join(HUB_BINARY))
        .filter(|p| is_executable(p));
    sibling
        .or_else(|| find_in_path(HUB_BINARY))
        .map(|p| shell_quote(&p.to_string_lossy()))
}

/// The real lookup: `hubCommand`, then next to `std::env::current_exe()`, then `$PATH`.
pub fn hub_command(configured: Option<String>) -> Option<String> {
    let exe = std::env::current_exe().ok();
    resolve_hub_command(configured, exe.as_deref(), find_in_path)
}

/// First executable `name` in `$PATH`.
pub fn find_in_path(name: &str) -> Option<PathBuf> {
    let path = std::env::var_os("PATH")?;
    std::env::split_paths(&path)
        .map(|dir| dir.join(name))
        .find(|p| is_executable(p))
}

#[cfg(unix)]
fn is_executable(path: &Path) -> bool {
    use std::os::unix::fs::PermissionsExt;
    std::fs::metadata(path).is_ok_and(|m| m.is_file() && m.permissions().mode() & 0o111 != 0)
}

// Windows has no exec bit: any file counts. Without this the crate didn't compile on Windows.
#[cfg(not(unix))]
fn is_executable(path: &Path) -> bool {
    path.is_file()
}

/// Single-quotes a path for `sh -c` (the launcher runs the command through a shell).
pub fn shell_quote(s: &str) -> String {
    format!("'{}'", s.replace('\'', r"'\''"))
}
