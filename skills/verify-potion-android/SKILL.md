---
name: verify-potion-android
description: Drive the Potion Android app on the shared emulator (emulator-5556) like a user — launch it against an isolated hub, tap by test tag, read the screen, and capture screenshots, video and logs as evidence for a card. Use to verify any Android change against its docs/features/<feature>.md, or to reproduce an Android bug.
---

# verify-potion-android

Generated with `skills/pstack/skills/create-verification-skill` (docs/decisions/0045). You drive the real app, the way a user does, and prove behavior with evidence. Everything goes through one helper:

```bash
A=skills/verify-potion-android/scripts/potion-android   # run from the repo root
$A help
```

## Launch

```bash
$A launch            # builds + installs the debug APK, starts an isolated hub, pairs the app
$A launch --no-build # same, reusing the APK already built
```

- **Run lock.** It takes the emulator for this run. If another run holds it, `launch` stops and says so: wait, don't force it.
- **Build.** It builds `:androidApp:assembleDebug` with the SDK from `app/local.properties`, or `~/Android/Sdk` if there's none, and installs the APK.
- **Isolated hub.** It starts a hub from this checkout's source with an empty `POTION_HOME` in `.potion/verify/android/home`, seeded with `personas.example` (Kai and Rex) on port 7418 (`POTION_VERIFY_PORT` changes it), plus `adb reverse`.
- **Fresh app.** It runs `pm clear dev.potion` and pairs the app with the PIN the hub prints. The emulator is for testing only: clearing the app's data is expected.
- **Ready** means the home shows «Settings». `launch` waits for it and fails with a message if it doesn't arrive.
- **The emulator must be running.** `emulator-5556` is shared. If it's off, ask the user to start it; never start another AVD (`~/.claude/rules/ram.md`).

## Doctor

```bash
$A doctor    # exit 0 = worth driving
```

Read-only. It checks:
- the run's hub is alive;
- `adb reverse` is set;
- the app is running and paired (not on the pairing screen);
- the host load.

With **HIGH** load (more than one process per core), timings, `gfxinfo` and «Skipped N frames» don't count as evidence: say so in the verdict.

Run it before the first action and again after anything surprising.

## Drive

```bash
$A tree                       # what's on screen: test tag (resource-id), text, description, bounds
$A tap settings_nav_Knowledge # by test tag (preferred)
$A tap "=Settings"            # by exact text or description
$A tap "~Knowledge"           # by partial text
$A type pairing_url "ws://…"  # clears the field, then types
$A key BACK                   # BACK, ENTER, ESCAPE, …
$A longpress env_branch       # tooltips and long-press menus
$A scroll down                # or up
$A wait card_needs_you 15     # wait until it shows up (seconds)
$A hub personas.list          # one request to the run's hub, to seed or read state
$A hub card.create '{"projectDir":"/tmp/p","title":"X"}'
```

- **Test tags** (`Modifier.testTag`) reach uiautomator as `resource-id`, because `MainActivity` turns on `testTagsAsResourceId`. Prefer them over text: the feature maps give them.
- **WebView UI (0054):** the pairing screen is still Compose (`pairing_url`, `pairing_secret`), but after pairing the home is the web inside the WebView: its CSS test ids do **not** reach uiautomator as `resource-id`. Drive it by visible text/description (e.g. `=Open board`) and screenshots. The first start may show Android's local-network «Allow» dialog.
- **Don't tap by coordinates.** If a tag is missing, it's missing from the code: add it and mention it in the PR.
- **Don't type long strings** with `type`: `adb input text` drops characters (that's why pairing uses the PIN). For long data use `hub`.
- If a system **«isn't responding»** dialog shows up (systemui under host load), the helper taps «Wait» on its own.
- **`key ESCAPE` and `key BACK` mean «go back»** when there's no keyboard to close: they leave the screen. To type and save, tap the save button directly, with the keyboard still open.
- **The bottom strip of the screen is the system gesture bar:** a tap there is «back» or «home». `tap` scrolls the target into view first if it sits in that strip.
- On mobile, Settings is a single page without section headings: navigate by tag (`knowledge_persona_kai`), not by heading text.

## Evidence

```bash
$A shot knowledge-after          # PNG in the evidence folder; prints the path
$A record start; …; $A record stop knowledge-flow   # MP4 (max 180 s)
$A logcat; $A gfx                # app log and frame stats
```

- **Where it goes:** `$EVIDENCE_DIR`. For a card, `EVIDENCE_DIR=.potion/runs/<card-id>`. By default it's `.potion/verify/android/evidence`.
- **Attach it** to the card with `evidence_attach`, passing the path `shot` prints.
- **Proof rules (pstack):**
  - Walk the user's real path, not internal setters.
  - Capture the action and the state it leaves, not just the final screen.
  - Check side effects too: the file the hub wrote, the moved card, with `$A hub …` or by reading `POTION_HOME`.
- **Log each decision** in `.potion/runs/<card-id>/decisions.tsv` with `skills/pstack/skills/show-me-your-work/scripts/log.sh`.

## Cleanup

```bash
$A cleanup
```

It stops only the hub this run started (by PID), removes the `adb reverse` and releases the emulator. **The evidence stays.** Always run it, after a failed attempt too. Never kill processes by name.

## The feature map

The recipes are the «Estados esperados» tables in `docs/features/<feature>.md`: how to reach each state, and which tag and text prove it.
- Drive every state the map lists, not just the easiest one.
- If a state can't be reached with the seed data, it's a FAIL or BLOCKED with the reason. Never weaken the recipe to make it pass.
- If the map is wrong about the app, say so: it's drift, and `skills/pstack/skills/maintain-verification-skill` fixes it.

## Example (proven on 2026-11-29): edit and save a persona's memory (`docs/features/conocimiento.md`, state 3)

```bash
$A launch --no-build && $A doctor
$A tap "=Settings"; $A wait knowledge_persona_kai 40
$A tap knowledge_persona_kai; $A wait knowledge_memory_input_kai 20
$A tap knowledge_memory_input_kai
adb -s emulator-5556 shell input keyevent KEYCODE_MOVE_END
adb -s emulator-5556 shell input text "%sverificado"   # %s = space; short text only
$A tap knowledge_save_kai
$A shot knowledge-kai-guardada
cat .potion/verify/android/home/personas/kai/memory/MEMORY.md   # side effect: the file changed
$A cleanup
```
