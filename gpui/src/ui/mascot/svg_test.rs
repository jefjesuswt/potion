use super::look::{mascot_state, MascotLook};
use super::outfit::{Hat, Outfit};
use super::spec::{color, palette, shape, shapes, MascotState};
use super::svg::{body_fill, build_svg, lerp_rgb, MascotSpec};
use super::anchors::hat_anchor;
use crate::protocol::models::SessionState;
use crate::protocol::persona::PersonaSummary;
use resvg::{tiny_skia, usvg};

const SIZES: [f32; 4] = [18.0, 24.0, 36.0, 96.0];

fn spec<'a>(shape_id: &str, color_id: &str, state: MascotState, size_px: f32, dark: bool, hat: Hat) -> MascotSpec<'a> {
    MascotSpec {
        shape: shape(shape_id),
        color: color(color_id),
        state,
        size_px,
        dark,
        primary: true,
        outfit: Outfit { hat, ..Outfit::default() },
    }
}

fn persona(role: &str, color: Option<&str>, shape: Option<&str>) -> PersonaSummary {
    serde_json::from_value(serde_json::json!({
        "id": "p1", "name": "P", "role": role, "model": "m", "color": color, "shape": shape,
    }))
    .unwrap()
}

#[test]
fn every_shape_state_size_and_theme_builds_valid_svg_with_the_body_fill() {
    let hats = [Hat::None, Hat::HardHat, Hat::Captain, Hat::Detective, Hat::GradCap];
    for (i, sh) in shapes().iter().enumerate() {
        for state in MascotState::ALL {
            for size in SIZES {
                for dark in [false, true] {
                    let s = spec(sh.id, palette()[i % palette().len()].id, state, size, dark, hats[i % hats.len()]);
                    let svg = build_svg(&s);
                    usvg::Tree::from_str(&svg, &usvg::Options::default())
                        .unwrap_or_else(|e| panic!("{} {state:?} {size} dark={dark}: {e}\n{svg}", sh.id));
                    let body = format!(r##"<path d="{}" fill="#{:06X}"/>"##, sh.body, body_fill(&s));
                    assert!(svg.contains(&body), "{} {state:?}: body fill missing", sh.id);
                }
            }
        }
    }
}

#[test]
fn stopped_drains_the_body_and_ink_inverts_in_dark() {
    let idle = spec("flask", "teal", MascotState::Idle, 36.0, false, Hat::None);
    let stopped = spec("flask", "teal", MascotState::Stopped, 36.0, false, Hat::None);
    assert_eq!(body_fill(&idle), 0x11968A);
    assert_eq!(body_fill(&stopped), lerp_rgb(0x11968A, 0xA4A8AF, 0.8));
    assert_eq!(color("ink").fill(true), 0xE9E6DF);
    assert_eq!(color("ink").eye(true), 0x23262B);
    assert_eq!(color("purple").id, "violet");
    assert_eq!(color("nope").id, "ink");
    assert_eq!(shape("nope").id, "flask");
}

#[test]
fn state_overlays_and_small_tier_follow_the_spec() {
    let at = |state, size| build_svg(&spec("circle", "azure", state, size, false, Hat::None));
    assert!(at(MascotState::WaitingPermission, 36.0).contains("#FFC21A"), "alert badge");
    assert!(at(MascotState::WaitingPermission, 18.0).contains(r#"stroke-width="5" opacity="0.35""#), "thick halo when small");
    assert!(at(MascotState::Error, 36.0).contains("M-3.5 -4.5L3 0L-3.5 4.5"), "error eyes");
    assert!(at(MascotState::Stopped, 36.0).contains("M-5 0.5Q0 3.5 5 0.5"), "closed eyes");
    assert!(at(MascotState::Starting, 36.0).contains("scale(1 0.42)"), "sleepy pose");
    // Shine is hidden at ≤ 28 px.
    assert!(!at(MascotState::Idle, 24.0).contains(r#"opacity="0.3""#));
    assert!(at(MascotState::Idle, 36.0).contains(r#"opacity="0.3""#));
}

#[test]
fn hats_sit_on_top_of_the_head_above_the_eyes() {
    for sh in shapes() {
        let a = hat_anchor(sh);
        assert!(a.y < sh.eyes.y - 10.0, "{}: hat at {} too close to eyes at {}", sh.id, a.y, sh.eyes.y);
        assert!((8.0..60.0).contains(&a.y), "{}: hat y {}", sh.id, a.y);
        assert!((0.8..=1.4).contains(&a.scale), "{}: hat scale {}", sh.id, a.scale);
    }
}

#[test]
fn persona_look_matches_compose() {
    let coord = MascotLook::of(Some(&persona("coordinador", Some("purple"), None)));
    assert_eq!((coord.shape.as_str(), coord.color.as_str(), coord.primary, coord.outfit.hat), ("flask", "violet", true, Hat::Captain));
    let worker = MascotLook::of(Some(&persona("worker", Some("teal"), Some("gem"))));
    assert_eq!((worker.shape.as_str(), worker.primary, worker.outfit.hat), ("gem", false, Hat::HardHat));
    assert_eq!(MascotLook::of(Some(&persona("verificador", None, None))).shape, "triangle");
    assert_eq!(MascotLook::of(Some(&persona("revisor", None, None))).outfit.hat, Hat::GradCap);
    assert_eq!(MascotLook::of(Some(&persona("custom", None, None))).outfit.hat, Hat::None);
    // Without a colour, the fallback comes from the id hash (Kotlin `String.hashCode`), so it is stable.
    // "p1".hashCode() = 112 * 31 + 49 = 3521; 3521 % 8 = 1 → "azure".
    assert_eq!(MascotLook::of(Some(&persona("worker", None, None))).color, "azure");
    assert_eq!(mascot_state(Some(SessionState::Queued)), MascotState::Idle);
    assert_eq!(mascot_state(Some(SessionState::Starting)), MascotState::Starting);
    assert_eq!(mascot_state(None), MascotState::Idle);
}

/// Writes a PNG contact sheet (rows: states × theme, columns: shapes; sizes 18/24/36/96) when
/// `MASCOT_SHEET` names an output path. Evidence for visual review; a no-op otherwise.
#[test]
fn mascot_contact_sheet() {
    let Ok(out) = std::env::var("MASCOT_SHEET") else { return };
    let hats = [Hat::Captain, Hat::HardHat, Hat::Detective, Hat::GradCap, Hat::None];
    let cell = 150u32;
    let rows = MascotState::ALL.len() as u32 * 2;
    let mut sheet = tiny_skia::Pixmap::new(cell * shapes().len() as u32, cell * rows).unwrap();
    let mut blit = |svg: &str, x: u32, y: u32, bg: tiny_skia::Color| {
        let tree = usvg::Tree::from_str(svg, &usvg::Options::default()).unwrap();
        let sz = tree.size().to_int_size();
        let mut p = tiny_skia::Pixmap::new(sz.width(), sz.height()).unwrap();
        resvg::render(&tree, Default::default(), &mut p.as_mut());
        let rect = tiny_skia::Rect::from_xywh(x as f32, y as f32, cell as f32, cell as f32).unwrap();
        let mut paint = tiny_skia::Paint::default();
        paint.set_color(bg);
        sheet.fill_rect(rect, &paint, Default::default(), None);
        sheet.draw_pixmap(x as i32 + 10, y as i32 + 6, p.as_ref(), &Default::default(), Default::default(), None);
    };
    let light = tiny_skia::Color::from_rgba8(255, 255, 255, 255);
    let dark_bg = tiny_skia::Color::from_rgba8(0x1A, 0x1B, 0x1E, 255);
    for (col, sh) in shapes().iter().enumerate() {
        let c = palette()[(col + 1) % palette().len()].id;
        for (r, state) in MascotState::ALL.iter().enumerate() {
            for (k, dark) in [false, true].into_iter().enumerate() {
                let mut s = spec(sh.id, c, *state, 48.0, dark, hats[col % hats.len()]);
                s.primary = col == 0;
                blit(&build_svg(&s), col as u32 * cell, (r as u32 * 2 + k as u32) * cell, if dark { dark_bg } else { light });
            }
        }
    }
    sheet.save_png(&out).unwrap();
    sizes_sheet(&out.replace(".png", "-sizes.png"));
}

/// Role personas at 18/24/36/96 px (idle and needs-permission), light and dark, at 2× like the app renders them.
fn sizes_sheet(out: &str) {
    let roles = ["coordinador", "worker", "verificador", "revisor"];
    let colors = ["violet", "teal", "honey", "azure"];
    let (col_w, row_h) = ([60u32, 80, 110, 260], 300u32);
    let width: u32 = col_w.iter().sum::<u32>() * 2 * 2;
    let mut sheet = tiny_skia::Pixmap::new(width, row_h * roles.len() as u32 * 2).unwrap();
    for (r, role) in roles.iter().enumerate() {
        let look = MascotLook::of(Some(&persona(role, Some(colors[r]), None)));
        for (k, dark) in [false, true].into_iter().enumerate() {
            let y = (r as u32 * 2 + k as u32) * row_h;
            let bg = if dark { tiny_skia::Color::from_rgba8(0x1A, 0x1B, 0x1E, 255) } else { tiny_skia::Color::WHITE };
            let mut paint = tiny_skia::Paint::default();
            paint.set_color(bg);
            let rect = tiny_skia::Rect::from_xywh(0.0, y as f32, width as f32, row_h as f32).unwrap();
            sheet.fill_rect(rect, &paint, Default::default(), None);
            let mut x = 0u32;
            for state in [MascotState::Idle, MascotState::WaitingPermission] {
                for (i, size) in SIZES.into_iter().enumerate() {
                    let s = MascotSpec {
                        shape: shape(&look.shape),
                        color: color(&look.color),
                        state,
                        size_px: size,
                        dark,
                        primary: look.primary,
                        outfit: look.outfit,
                    };
                    let tree = usvg::Tree::from_str(&build_svg(&s), &usvg::Options::default()).unwrap();
                    let sz = tree.size().to_int_size();
                    let mut p = tiny_skia::Pixmap::new(sz.width(), sz.height()).unwrap();
                    resvg::render(&tree, Default::default(), &mut p.as_mut());
                    sheet.draw_pixmap(x as i32 + 8, (y + 12) as i32, p.as_ref(), &Default::default(), Default::default(), None);
                    x += col_w[i] * 2;
                }
            }
        }
    }
    sheet.save_png(out).unwrap();
}
