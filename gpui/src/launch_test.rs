use crate::launch::{HubEndpoint, discover_local_hub, parse_launch_args, read_hub_port};
use crate::stores::{EndpointStore, FileEndpointStore, FileSeqStore, SeqStore};
use std::path::PathBuf;
use tempfile::tempdir;

#[test]
fn parses_launch_flags_without_touching_default_config() {
    let def = PathBuf::from("/tmp/def-cfg");

    let plain = parse_launch_args(["potion"], def.clone());
    assert_eq!(plain.config_dir, def);
    assert_eq!(plain.explicit, None);
    assert_eq!(plain.discover_home, None);

    let by_home = parse_launch_args(["potion", "--potion-home", "/tmp/demo-hub"], def.clone());
    assert_eq!(
        by_home.config_dir,
        PathBuf::from("/tmp/demo-hub/.desktop-config")
    );
    assert_eq!(by_home.discover_home, Some(PathBuf::from("/tmp/demo-hub")));
    assert_eq!(by_home.explicit, None);

    let by_url = parse_launch_args(
        [
            "potion",
            "--url",
            "ws://127.0.0.1:7399/ws",
            "--token",
            "tok123",
        ],
        def,
    );
    assert_eq!(
        by_url.explicit,
        Some(HubEndpoint {
            url: "ws://127.0.0.1:7399/ws".to_string(),
            token: "tok123".to_string(),
        })
    );
    assert_eq!(by_url.discover_home, None);
}

#[cfg(feature = "control")]
#[test]
fn parses_control_socket_flag() {
    let def = PathBuf::from("/tmp/def-cfg");
    let plain = parse_launch_args(["potion"], def.clone());
    assert_eq!(plain.control_socket, None);

    let with_ctl = parse_launch_args(
        ["potion", "--potion-home", "/tmp/h", "--control", "/tmp/potion.sock"],
        def,
    );
    assert_eq!(with_ctl.discover_home, Some(PathBuf::from("/tmp/h")));
    assert_eq!(with_ctl.control_socket, Some(PathBuf::from("/tmp/potion.sock")));
}

#[test]
fn discovers_local_hub_token_and_port() {
    let dir = tempdir().unwrap();
    assert_eq!(discover_local_hub(Some(dir.path())), None);

    std::fs::write(dir.path().join("token"), "abc123\n").unwrap();
    std::fs::write(
        dir.path().join("config.yaml"),
        "host: 127.0.0.1\nport: 7400 # otro\n",
    )
    .unwrap();

    let ep = discover_local_hub(Some(dir.path())).expect("should discover local hub");
    assert_eq!(ep.url, "ws://127.0.0.1:7400/ws");
    assert_eq!(ep.token, "abc123");
}

#[test]
fn defaults_port_when_config_missing() {
    let dir = tempdir().unwrap();
    assert_eq!(read_hub_port(&dir.path().join("config.yaml")), 7317);
}

#[test]
fn endpoint_store_overwrites_privately_and_seq_store_persists() {
    let dir = tempdir().unwrap();
    let endpoint_path = dir.path().join("endpoint.json");
    let store = FileEndpointStore::new(endpoint_path.clone());

    store
        .save(&HubEndpoint {
            url: "ws://h/ws".to_string(),
            token: "t".to_string(),
        })
        .unwrap();
    assert_eq!(store.load().unwrap().token, "t");

    store
        .save(&HubEndpoint {
            url: "ws://h2/ws".to_string(),
            token: "t2".to_string(),
        })
        .unwrap();
    assert_eq!(store.load().unwrap().token, "t2");

    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let mode = std::fs::metadata(&endpoint_path)
            .unwrap()
            .permissions()
            .mode()
            & 0o777;
        assert_eq!(mode, 0o600);
    }

    let seq_path = dir.path().join("last-seq");
    let seq_store = FileSeqStore::new(seq_path.clone());
    assert_eq!(seq_store.load(), None);
    seq_store.save(42);
    assert_eq!(seq_store.load(), Some(42));
    assert_eq!(FileSeqStore::new(seq_path).load(), Some(42));
}
