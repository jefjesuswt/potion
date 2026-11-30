use super::hub_binary::{resolve_hub_command, shell_quote, HUB_BINARY};
use std::path::{Path, PathBuf};
use tempfile::tempdir;

fn make_exec(path: &Path) {
    std::fs::write(path, "#!/bin/sh\n").unwrap();
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o755)).unwrap();
    }
}

fn no_path(_: &str) -> Option<PathBuf> {
    None
}

#[test]
fn configured_hub_command_wins() {
    let dir = tempdir().unwrap();
    make_exec(&dir.path().join(HUB_BINARY));
    let exe = dir.path().join("potion-gpui");
    let cmd = resolve_hub_command(Some("bun hub/src/main.ts".into()), Some(&exe), no_path);
    assert_eq!(cmd.as_deref(), Some("bun hub/src/main.ts"));
}

#[test]
fn uses_binary_next_to_the_executable() {
    let dir = tempdir().unwrap();
    make_exec(&dir.path().join(HUB_BINARY));
    let exe = dir.path().join("potion-gpui");
    let expected = shell_quote(&dir.path().join(HUB_BINARY).to_string_lossy());
    assert_eq!(resolve_hub_command(None, Some(&exe), no_path), Some(expected.clone()));
    assert_eq!(resolve_hub_command(Some("  ".into()), Some(&exe), no_path), Some(expected));
}

// Unix only: Windows has no exec bit, so every file counts as executable there.
#[cfg(unix)]
#[test]
fn ignores_non_executable_sibling_and_falls_back_to_path() {
    let dir = tempdir().unwrap();
    std::fs::write(dir.path().join(HUB_BINARY), "not executable").unwrap();
    let exe = dir.path().join("potion-gpui");
    let in_path = |_: &str| Some(PathBuf::from("/usr/bin/potion-hub"));
    assert_eq!(
        resolve_hub_command(None, Some(&exe), in_path).as_deref(),
        Some("'/usr/bin/potion-hub'")
    );
    assert_eq!(resolve_hub_command(None, Some(&exe), no_path), None);
}

#[test]
fn quotes_paths_with_spaces_and_quotes() {
    assert_eq!(shell_quote("/opt/my potion/potion-hub"), "'/opt/my potion/potion-hub'");
    assert_eq!(shell_quote("/a'b"), r"'/a'\''b'");
}
