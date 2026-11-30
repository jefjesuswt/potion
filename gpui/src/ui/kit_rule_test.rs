//! Screens build their rows, pills, buttons and bubbles with `ui::kit` (docs/features/componentes.md).
//! Each hand-made copy drifted from the others (five pill paddings, three icon-button sizes, four
//! "segment" looks), so this test reads the sources outside `kit/` and fails when one comes back.
//! Test files are skipped: they may quote the patterns.
use std::path::{Path, PathBuf};

/// (pattern, what to use instead). Each one is precise enough to have no false positives today.
const RULES: &[(&str, &str)] = &[
    // A fully rounded shape is a pill: kit::pill_button, kit::segment or kit::pill.
    ("rounded(px(999.0))", "kit::pill_button / kit::segment / kit::pill"),
    // Local copies of the kit's components under their usual names.
    ("fn pill(", "kit::pill"),
    ("fn chip(", "kit::pill or kit::segment"),
    ("fn pill_button(", "kit::pill_button"),
    ("fn icon_button(", "kit::icon_button"),
    ("fn round_icon_button(", "kit::icon_button with IconFill::Primary"),
    ("fn section_label(", "kit::section_label"),
    ("fn empty_state(", "kit::empty_state"),
    ("fn row_base(", "kit::list_row"),
    // The reading column has one width.
    ("max_w(px(860.0))", "kit::READING_WIDTH"),
    // Your message bubble.
    ("bg(c.bubble_me)", "kit::user_bubble"),
    // A text cross as a button: use the close icon.
    (".label(\"✕\")", "kit::icon_button(.., \"close\", ..)"),
    // Reusable animations live in ui/kit/anim.rs so screens don't hand-roll animation loops.
    (".with_animation(", "kit::spinner_ring / kit::pulse_ring / kit::waiting_dots / kit::pop_dot / kit::shake_box / kit::breathing_glow"),
];

fn rust_files(dir: &Path, out: &mut Vec<PathBuf>) {
    for entry in std::fs::read_dir(dir).unwrap().flatten() {
        let path = entry.path();
        if path.is_dir() {
            if path.file_name().is_some_and(|n| n != "kit") {
                rust_files(&path, out);
            }
        } else if path.extension().is_some_and(|e| e == "rs") && !path.to_string_lossy().ends_with("_test.rs") {
            out.push(path);
        }
    }
}

#[test]
fn screens_use_the_kit_instead_of_hand_made_components() {
    let mut files = Vec::new();
    rust_files(&Path::new(env!("CARGO_MANIFEST_DIR")).join("src/ui"), &mut files);
    assert!(files.len() > 20, "the scan found the ui sources");
    let mut bad = Vec::new();
    for file in files {
        let src = std::fs::read_to_string(&file).unwrap();
        for (pattern, instead) in RULES {
            for (at, _) in src.match_indices(pattern) {
                bad.push(format!("{}:{} `{pattern}` → {instead}", file.display(), src[..at].lines().count()));
            }
        }
    }
    assert!(bad.is_empty(), "hand-made component outside ui/kit:\n{}", bad.join("\n"));
}

/// One text size and two weights for the whole app (the user asked for it on 2026-11-29: big titles and bold
/// looked bad). The size is `theme::TEXT_SIZE`, set once on the root; hierarchy is color and `FontWeight::MEDIUM`.
/// The terminal keeps ANSI bold: there it is the program's output, not our typography.
const TYPE_RULES: &[&str] = &[
    ".text_xs()", ".text_sm()", ".text_base()", ".text_lg()", ".text_xl()", ".text_2xl()", ".text_3xl()",
    ".text_size(", "FontWeight::BOLD", "FontWeight::SEMIBOLD", "FontWeight::EXTRA_BOLD", "FontWeight::BLACK",
];

#[test]
fn one_text_size_and_no_bold_outside_the_terminal() {
    fn all_rs(dir: &Path, out: &mut Vec<PathBuf>) {
        for entry in std::fs::read_dir(dir).unwrap().flatten() {
            let p = entry.path();
            if p.is_dir() {
                all_rs(&p, out);
            } else if p.extension().is_some_and(|e| e == "rs") && !p.to_string_lossy().ends_with("_test.rs") {
                out.push(p);
            }
        }
    }
    let mut files = Vec::new();
    all_rs(&Path::new(env!("CARGO_MANIFEST_DIR")).join("src"), &mut files);
    let mut bad = Vec::new();
    for file in files {
        // Path::ends_with compares components, so it works with `\` on Windows too.
        if file.ends_with("panel/terminal.rs") || file.ends_with("ui/shell_render.rs") {
            continue;
        }
        let src = std::fs::read_to_string(&file).unwrap();
        for pattern in TYPE_RULES {
            for (at, _) in src.match_indices(pattern) {
                bad.push(format!("{}:{} `{pattern}`", file.display(), src[..at].lines().count()));
            }
        }
    }
    assert!(bad.is_empty(), "one size (theme::TEXT_SIZE on the root) and Regular/Medium only:\n{}", bad.join("\n"));
}
