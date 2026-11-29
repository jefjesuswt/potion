use super::hub_launcher::{
    build_hub_command, build_hub_launch_spec, hub_port_from_url, is_hub_up, is_local_hub_url,
    parse_hub_command, read_hub_command, should_launch_hub, wait_port_free,
};
use std::ffi::OsStr;
use std::net::TcpListener;
use std::path::Path;
use std::time::Duration;
use tempfile::tempdir;

#[test]
fn parses_hub_command_present_quoted_missing_and_commented() {
    assert_eq!(
        parse_hub_command("port: 7317\nhubCommand: bun /opt/potion/hub/src/main.ts\n"),
        Some("bun /opt/potion/hub/src/main.ts".to_string())
    );
    assert_eq!(
        parse_hub_command("hubCommand: \"bun /opt/potion/hub/src/main.ts\" # dev\n"),
        Some("bun /opt/potion/hub/src/main.ts".to_string())
    );
    assert_eq!(
        parse_hub_command("hubCommand: 'bun /opt/potion/hub/src/main.ts'\n"),
        Some("bun /opt/potion/hub/src/main.ts".to_string())
    );
    assert_eq!(
        parse_hub_command("hubCommand: bun /opt/potion/hub/src/main.ts # inline comment\n"),
        Some("bun /opt/potion/hub/src/main.ts".to_string())
    );
    assert_eq!(parse_hub_command("port: 7317\n"), None);
    assert_eq!(
        parse_hub_command("# hubCommand: bun /opt/potion/hub/src/main.ts\nport: 7317\n"),
        None
    );
    assert_eq!(parse_hub_command("hubCommand: # commented out\n"), None);
    assert_eq!(parse_hub_command("hubCommand: \"\"\n"), None);

    let dir = tempdir().unwrap();
    assert_eq!(read_hub_command(&dir.path().join("config.yaml")), None);
    std::fs::write(
        dir.path().join("config.yaml"),
        "hubCommand: \"bun /srv/hub/main.ts\"\n",
    )
    .unwrap();
    assert_eq!(
        read_hub_command(&dir.path().join("config.yaml")),
        Some("bun /srv/hub/main.ts".to_string())
    );
}

#[test]
fn is_hub_up_and_wait_port_free_reflect_real_tcp_listener() {
    let listener = TcpListener::bind(("127.0.0.1", 0)).unwrap();
    let port = listener.local_addr().unwrap().port();
    assert!(is_hub_up(port));
    assert!(!wait_port_free(port, Duration::from_millis(80)));

    drop(listener);
    assert!(!is_hub_up(port));
    assert!(wait_port_free(port, Duration::from_millis(200)));
}

#[test]
fn builds_expected_shell_command_and_environment() {
    let home = Path::new("/tmp/potion-test-home");
    let spec = build_hub_launch_spec("bun /path/to/main.ts", home, None);
    assert_eq!(spec.program, "sh");
    assert_eq!(spec.args, vec!["-c", "bun /path/to/main.ts"]);
    assert_eq!(spec.potion_home, home);
    assert_eq!(spec.log_path, home.join("logs").join("hub.log"));

    let cmd = build_hub_command(&spec);
    assert_eq!(cmd.get_program(), OsStr::new("sh"));
    let args: Vec<&OsStr> = cmd.get_args().collect();
    assert_eq!(args, vec![OsStr::new("-c"), OsStr::new("bun /path/to/main.ts")]);
    let envs: Vec<(&OsStr, Option<&OsStr>)> = cmd.get_envs().collect();
    assert!(envs
        .iter()
        .any(|(k, v)| *k == OsStr::new("POTION_HOME") && *v == Some(home.as_os_str())));
}

#[test]
fn with_a_user_shell_it_runs_a_login_interactive_shell_to_get_the_users_path() {
    let home = Path::new("/tmp/potion-test-home");
    let spec = build_hub_launch_spec("bun main.ts", home, Some("/usr/bin/zsh"));
    assert_eq!(spec.program, "/usr/bin/zsh");
    assert_eq!(spec.args, vec!["-l", "-i", "-c", "bun main.ts"]);
    assert_eq!(build_hub_launch_spec("bun main.ts", home, Some("  ")).program, "sh");
}

#[test]
fn startup_launch_decision_covers_all_cases() {
    let local = Some("ws://127.0.0.1:7317/ws");
    let localhost = Some("ws://localhost:7317/ws");
    let remote = Some("ws://100.64.0.5:7317/ws");
    let cmd = Some("bun /path/to/hub/src/main.ts");

    assert!(is_local_hub_url("ws://127.0.0.1:7317/ws"));
    assert!(is_local_hub_url("ws://localhost:7317/ws"));
    assert!(!is_local_hub_url("ws://100.64.0.5:7317/ws"));
    assert_eq!(hub_port_from_url("ws://127.0.0.1:7317/ws"), Some(7317));

    // Local hub down + command -> launch.
    assert!(should_launch_hub(false, local, false, cmd));
    assert!(should_launch_hub(false, localhost, false, cmd));

    // Explicit --url/--token -> do not launch.
    assert!(!should_launch_hub(true, local, false, cmd));

    // No hubCommand -> do not launch.
    assert!(!should_launch_hub(false, local, false, None));
    assert!(!should_launch_hub(false, local, false, Some("   ")));

    // Hub already up -> do not launch.
    assert!(!should_launch_hub(false, local, true, cmd));

    // Remote hub -> do not launch.
    assert!(!should_launch_hub(false, remote, false, cmd));

    // No endpoint yet (first run of the package) -> launch the local hub.
    assert!(should_launch_hub(false, None, false, cmd));
    assert!(!should_launch_hub(false, None, false, None));
}
