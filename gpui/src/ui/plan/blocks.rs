//! Splits a plan's markdown into top-level blocks: the unit you comment on and the hub quotes.
//! A block is a run of non-blank lines; fenced code stays whole, every heading is its own block and
//! every top-level list item (with its indented lines) is its own block, so each step can be discussed.

pub fn split_blocks(markdown: &str) -> Vec<String> {
    let mut blocks = Vec::new();
    let mut current: Vec<&str> = Vec::new();
    let mut fence: Option<&str> = None;
    let flush = |current: &mut Vec<&str>, blocks: &mut Vec<String>| {
        if !current.is_empty() {
            blocks.push(current.join("\n"));
            current.clear();
        }
    };
    for line in markdown.lines() {
        let trimmed = line.trim_start();
        if let Some(marker) = fence {
            current.push(line);
            if trimmed.starts_with(marker) {
                fence = None;
                flush(&mut current, &mut blocks);
            }
            continue;
        }
        if let Some(marker) = ["```", "~~~"].into_iter().find(|m| trimmed.starts_with(m)) {
            flush(&mut current, &mut blocks);
            fence = Some(marker);
            current.push(line);
        } else if line.trim().is_empty() {
            flush(&mut current, &mut blocks);
        } else if trimmed.starts_with('#') {
            flush(&mut current, &mut blocks);
            blocks.push(line.to_string());
        } else if is_top_level_item(line) {
            flush(&mut current, &mut blocks);
            current.push(line);
        } else {
            current.push(line);
        }
    }
    flush(&mut current, &mut blocks);
    blocks
}

/// `- x`, `* x`, `+ x`, `1. x` or `1) x` with no indentation.
fn is_top_level_item(line: &str) -> bool {
    if line.starts_with(['-', '*', '+']) {
        return line.get(1..2) == Some(" ");
    }
    let digits = line.chars().take_while(char::is_ascii_digit).count();
    digits > 0 && matches!(line.get(digits..digits + 2), Some(". ") | Some(") "))
}

#[cfg(test)]
mod tests {
    use super::split_blocks;

    #[test]
    fn headings_paragraphs_lists_and_code_are_separate_blocks() {
        let md = "# Title\nIntro line one\nline two\n\n- a\n- b\n\n```rust\nfn main() {\n\n}\n```\n## Next\n\n\nEnd";
        assert_eq!(
            split_blocks(md),
            vec!["# Title", "Intro line one\nline two", "- a", "- b", "```rust\nfn main() {\n\n}\n```", "## Next", "End"]
        );
        assert!(split_blocks("  \n\n").is_empty());
    }

    #[test]
    fn each_top_level_step_keeps_its_nested_lines() {
        let md = "1. Add subtract\n2. Create README:\n   - Purpose\n   - Usage\n3) Verify\n**bold** is not a list";
        assert_eq!(split_blocks(md), vec!["1. Add subtract", "2. Create README:\n   - Purpose\n   - Usage", "3) Verify\n**bold** is not a list"]);
    }

    #[test]
    fn an_unclosed_fence_keeps_the_rest_together() {
        assert_eq!(split_blocks("a\n\n~~~\nx\n\ny"), vec!["a", "~~~\nx\n\ny"]);
    }
}
