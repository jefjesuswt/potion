//! A scroll box laid out as a row (`.flex()` without `flex_col` or `items_start`) stretches its child to
//! its own height, so nothing overflows and the wheel does nothing. It shipped four times (persona
//! editor, debate, permissions, pending questions), so this test reads the sources and fails on it.
use std::path::Path;

fn rust_files(dir: &Path, out: &mut Vec<std::path::PathBuf>) {
    for entry in std::fs::read_dir(dir).unwrap().flatten() {
        let path = entry.path();
        if path.is_dir() {
            rust_files(&path, out);
        } else if path.extension().is_some_and(|e| e == "rs") {
            out.push(path);
        }
    }
}

/// The builder calls chained after `.overflow_y_scroll()` up to the first `.child`/`.children`.
fn chain_after(src: &str, at: usize) -> String {
    let rest = &src[at..];
    let end = [".child(", ".children("].iter().filter_map(|m| rest.find(m)).min().unwrap_or(rest.len());
    rest[..end].split_whitespace().collect()
}

#[test]
fn scroll_boxes_are_columns_or_do_not_stretch() {
    let mut files = Vec::new();
    rust_files(&Path::new(env!("CARGO_MANIFEST_DIR")).join("src"), &mut files);
    let mut bad = Vec::new();
    for file in files {
        let src = std::fs::read_to_string(&file).unwrap();
        for (at, _) in src.match_indices(".overflow_y_scroll()") {
            let chain = chain_after(&src, at);
            let row = chain.contains(".flex()") && !chain.contains("flex_col") && !chain.contains("items_start");
            if row {
                bad.push(format!("{}:{}", file.display(), src[..at].lines().count()));
            }
        }
    }
    assert!(bad.is_empty(), "scroll box laid out as a stretching row (use .flex_col().items_center()): {bad:?}");
}
