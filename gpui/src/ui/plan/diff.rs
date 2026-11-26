//! Line diff between two plan versions (longest common subsequence), for "what changed".

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DiffKind {
    Same,
    Added,
    Removed,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DiffLine {
    pub kind: DiffKind,
    pub text: String,
}

pub fn diff_lines(old: &str, new: &str) -> Vec<DiffLine> {
    let a: Vec<&str> = old.lines().collect();
    let b: Vec<&str> = new.lines().collect();
    // lcs[i][j] = length of the LCS of a[i..] and b[j..].
    let mut lcs = vec![vec![0u32; b.len() + 1]; a.len() + 1];
    for i in (0..a.len()).rev() {
        for j in (0..b.len()).rev() {
            lcs[i][j] = if a[i] == b[j] { lcs[i + 1][j + 1] + 1 } else { lcs[i + 1][j].max(lcs[i][j + 1]) };
        }
    }
    let line = |kind, text: &str| DiffLine { kind, text: text.to_string() };
    let (mut i, mut j, mut out) = (0, 0, Vec::with_capacity(a.len().max(b.len())));
    while i < a.len() && j < b.len() {
        if a[i] == b[j] {
            out.push(line(DiffKind::Same, a[i]));
            i += 1;
            j += 1;
        } else if lcs[i + 1][j] >= lcs[i][j + 1] {
            out.push(line(DiffKind::Removed, a[i]));
            i += 1;
        } else {
            out.push(line(DiffKind::Added, b[j]));
            j += 1;
        }
    }
    out.extend(a[i..].iter().map(|t| line(DiffKind::Removed, t)));
    out.extend(b[j..].iter().map(|t| line(DiffKind::Added, t)));
    out
}

/// (added, removed) line counts.
pub fn diff_stats(lines: &[DiffLine]) -> (usize, usize) {
    let count = |k| lines.iter().filter(|l| l.kind == k).count();
    (count(DiffKind::Added), count(DiffKind::Removed))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn marks_added_removed_and_kept_lines_in_order() {
        let d = diff_lines("# Plan\n1. intro\n2. commands", "# Plan\n1. intro with purpose\n2. commands\n3. license");
        let kinds: Vec<_> = d.iter().map(|l| (l.kind, l.text.as_str())).collect();
        assert_eq!(
            kinds,
            vec![
                (DiffKind::Same, "# Plan"),
                (DiffKind::Removed, "1. intro"),
                (DiffKind::Added, "1. intro with purpose"),
                (DiffKind::Same, "2. commands"),
                (DiffKind::Added, "3. license"),
            ]
        );
        assert_eq!(diff_stats(&d), (2, 1));
        assert!(diff_lines("same", "same").iter().all(|l| l.kind == DiffKind::Same));
    }
}
