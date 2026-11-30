---
name: verify-potion-desktop
description: Drive the Potion desktop app (GPUI) like a user through its control port — launch it on a hidden screen against an isolated hub, click and type by test tag, read the UI tree, and capture screenshots as evidence for a card. No system cursor, keyboard or focus is touched. Use to verify any desktop change against its docs/features/<feature>.md, or to reproduce a desktop bug. Linux + Hyprland.
---

# verify-potion-desktop

Generated with `skills/pstack/skills/create-verification-skill` (docs/decisions/0045). You drive the real app, the way a user does, and prove behavior with evidence. Everything goes through one helper:

```bash
D=skills/verify-potion-desktop/scripts/potion-desktop   # run from the repo root
$D help
```

**Why it's safe for the user.**
- The app opens on a hidden screen (`POTIONSHOT`), not on the user's.
- Every click, keystroke and scroll goes into the window through its control port (`potion-ctl`, the `control` feature). The system cursor never moves and the focus isn't stolen.
- If the window ever opens on another screen, `launch` closes it and stops.
- **Never use `ydotool`, `wtype` or similar tools to drive Potion.**

## Launch

```bash
$D launch            # cargo build --features control, isolated hub, app on the hidden screen
$D launch --no-build # same, reusing the build
```

- **Build.** It builds `potion-gpui` and `potion-ctl` with the `control` feature, in `gpui/target` or `$CARGO_TARGET_DIR`. The release build doesn't include it.
- **Isolated hub.** It starts a hub from this checkout's source with an empty `POTION_HOME` in `.potion/verify/desktop/home`, seeded with `personas.example` (Kai and Rex) on port 7419 (`POTION_VERIFY_PORT` changes it). It doesn't touch `~/.potion`.
- **Hidden screen.** It creates `POTIONSHOT` if it doesn't exist and opens the app there. The placement rule goes in the launch itself (by process), not by window title.
- **Ready** means the control port answers and the side menu (`nav_menu_row`) shows up. With a debug build under load, that can take up to a minute.

## Doctor

```bash
$D doctor    # exit 0 = worth driving
```

Read-only. It checks:
- the run's hub;
- the app is running **on the hidden screen**;
- the control port answers;
- the link to the hub;
- the host load.

With HIGH load, timings don't count as evidence. Run it before the first action and again after anything surprising.

## Drive

```bash
$D ctl tree --visible                  # what's on screen: id (test tag), role, label, value, bounds, state
$D ctl click nav_menu_row              # by id (test tag): preferred
$D ctl click "=Search"                 # by exact label (inputs have generated ids, so use their label)
$D ctl click "~Know"                   # by partial text
$D ctl click assign_opt-0 --index 1    # several matches: choose one
$D ctl type "hola"                     # into the field with focus (click it first)
$D ctl key escape                      # escape, enter, ctrl-a, backspace…
$D ctl hover pipeline_step_build       # tooltips
$D ctl scroll chat_feed -240
$D ctl wait settings_nav_Knowledge --state visible --timeout 8000
$D ctl text connection_status          # label and value of an element
$D hub personas.list                   # one request to the run's hub, to seed or read state
$D hub card.create '{"projectDir":"/tmp/p","title":"X"}'
```

- **What `tree` sees.** Only the elements marked with `test_support()` in the code, with their id. If you need one that doesn't show up, it's missing the mark in the code: add it and mention it in the PR. Don't click by coordinates.
- **Errors say what to do:** element not found (with the closest ids), ambiguous (pass `--index`), disabled, or no socket.

## Evidence

```bash
$D shot knowledge-after   # PNG of the hidden screen (the app fills it); prints the path
```

- **Where it goes:** `$EVIDENCE_DIR`. For a card, `EVIDENCE_DIR=.potion/runs/<card-id>`. By default it's `.potion/verify/desktop/evidence`.
- **Attach it** to the card with `evidence_attach`.
- **Proof rules (pstack):**
  - Walk the user's real path.
  - Capture the action and the state it leaves.
  - Check side effects with `$D hub …` or by reading `POTION_HOME`: the file the hub wrote, the moved card, the saved memory.
- **Log each decision** in `.potion/runs/<card-id>/decisions.tsv` with `skills/pstack/skills/show-me-your-work/scripts/log.sh`.

## Cleanup

```bash
$D cleanup
```

- It stops the app and the hub of this run (by PID, and anything a failed `launch` left behind, matched by the run's own path).
- It removes the socket, and also the hidden screen if it created it.
- **The evidence stays.** Always run it, after a failed attempt too.

## The feature map

The recipes are the «Estados esperados» tables in `docs/features/<feature>.md`.
- Drive every state, not just the easiest one.
- If the seed data doesn't let you reach one, it's a FAIL or BLOCKED with the reason. Never weaken the recipe.
- If the map is wrong about the app, it's drift: `skills/pstack/skills/maintain-verification-skill` fixes it.

## Example (proven on 2026-11-29): Settings → Knowledge (`docs/features/conocimiento.md`, state 1)

```bash
$D launch && $D doctor
$D ctl click nav_menu_row; $D ctl click nav_settings
$D ctl wait settings_nav_Knowledge --timeout 8000; $D ctl click settings_nav_Knowledge
$D shot knowledge
$D cleanup
```
