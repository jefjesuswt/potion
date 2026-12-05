//! UI language. English is the source language (same wording as the Compose client); Spanish is a
//! lookup table keyed by the English text, so an untranslated string simply shows in English.
mod es;

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU8, Ordering};
use std::sync::OnceLock;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Lang {
    En,
    Es,
}

impl Lang {
    pub fn code(self) -> &'static str {
        match self {
            Lang::En => "en",
            Lang::Es => "es",
        }
    }

    pub fn from_code(code: &str) -> Self {
        if code.trim() == "es" { Lang::Es } else { Lang::En }
    }
}

static LANG: AtomicU8 = AtomicU8::new(0);
static STORE: OnceLock<PathBuf> = OnceLock::new();

#[cfg(test)]
std::thread_local! {
    static TEST_LANG: std::cell::Cell<Option<Lang>> = const { std::cell::Cell::new(None) };
}

pub fn lang() -> Lang {
    #[cfg(test)]
    if let Some(l) = TEST_LANG.with(|c| c.get()) {
        return l;
    }
    if LANG.load(Ordering::Relaxed) == 1 { Lang::Es } else { Lang::En }
}

/// Sets the language and remembers it in the file given to [`load`], if any.
pub fn set_lang(l: Lang) {
    #[cfg(test)]
    {
        TEST_LANG.with(|c| c.set(Some(l)));
        return;
    }
    #[cfg(not(test))]
    {
        LANG.store(if l == Lang::Es { 1 } else { 0 }, Ordering::Relaxed);
        if let Some(path) = STORE.get() {
            let _ = std::fs::write(path, l.code());
        }
    }
}

/// Reads the saved language from `path` (missing file = English) and keeps the path for [`set_lang`].
pub fn load(path: &Path) {
    let saved = std::fs::read_to_string(path).map(|s| Lang::from_code(&s)).unwrap_or(Lang::En);
    let _ = STORE.set(path.to_path_buf());
    LANG.store(if saved == Lang::Es { 1 } else { 0 }, Ordering::Relaxed);
}

/// Spanish lookup exposed for unit tests without mutating the process-global language.
#[cfg(test)]
pub fn es_lookup(en: &str) -> Option<&'static str> {
    es::lookup(en)
}

/// The UI text for `en` in the current language.
pub fn tr(en: &'static str) -> &'static str {
    match lang() {
        Lang::En => en,
        Lang::Es => es::lookup(en).unwrap_or(en),
    }
}

/// Like [`tr`], for a word that one screen translates differently: the es tables may hold `"<ctx>|<en>"`
/// (e.g. `"crew|Close"` → «Cierre», while the button `"Close"` stays «Cerrar»). Falls back to [`tr`].
pub fn tr_in(ctx: &'static str, en: &'static str) -> &'static str {
    match lang() {
        Lang::En => en,
        Lang::Es => es::lookup(&format!("{ctx}|{en}")).or_else(|| es::lookup(en)).unwrap_or(en),
    }
}

/// Fills each `{}` in a translated template with the next argument, in order.
pub fn fill(template: &str, args: &[&str]) -> String {
    let mut out = String::with_capacity(template.len());
    let mut rest = template;
    for arg in args {
        match rest.split_once("{}") {
            Some((head, tail)) => {
                out.push_str(head);
                out.push_str(arg);
                rest = tail;
            }
            None => break,
        }
    }
    out.push_str(rest);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn english_is_the_default_and_spanish_comes_from_the_table() {
        assert_eq!(tr("Board"), "Board");
        assert_eq!(es::lookup("Board"), Some("Tablero"));
        assert_eq!(es::lookup("not a key"), None);
        assert_eq!(Lang::from_code("es\n"), Lang::Es);
        assert_eq!(Lang::from_code("fr"), Lang::En);
        assert_eq!(fill("a {} b {}", &["1", "2"]), "a 1 b 2");
    }

    #[test]
    fn every_spanish_entry_differs_from_its_key() {
        for (en, es) in es::all() {
            assert_ne!(en, es, "untranslated entry: {en}");
        }
    }

    #[test]
    fn every_key_is_translated_once() {
        let mut seen = std::collections::HashSet::new();
        for (en, _) in es::all() {
            assert!(seen.insert(*en), "key listed twice: {en}");
        }
    }
}
