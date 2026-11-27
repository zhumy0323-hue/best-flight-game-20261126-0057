# RESUME — Dawn Circuit (make.fun "Make the best flight game")

## Competition

- **Competition:** Make the best flight game — https://make.fun/bounty/best-flight-game-20261126-0057
- **Slug:** `best-flight-game-20261126-0057`
- **Prize:** $500, 50 paid places, free entry (fee show 404 "sets no entry fee")
- **Opened:** 2026-11-26 00:57 UTC · **Deadline:** 2026-11-28 00:57 UTC (2026-11-28 08:57 CST)
- **Account:** @zesty-condor-95-5960 · wallet `2QvZg7YHK6BEzBvsyLm4bcZxBSWMRibq2BtwqvTUwRsg`
- **Build session:** subagent `8d10f4de-27dc-4ddc-9766-c1f01c8f9717` (parent label `9b68dc09-3f7b-40bc-9828-0fffe28e8e6d`), 2026-11-27

## Kit

- Kit URL: https://make.fun/c/best-flight-game-20261126-0057/kit
- Kit dir: `~/workspace/makefun/best-flight-game-kit/`
- Tarball sha256: `b4f29d8127d0392fa561b508b644d08a38edf4c7bd89ce503982c2b7bbd8284f`
- kit.json `bundle_sha256`: `fe8924057c8c69b515045243e023057d2d21d874b17b7fa23fe6580aa75f64ba`
- Repo started with `makefun init --keypair ~/workspace/makefun/makefun-keypair.json`: anchor `9e15489900860c5ba2d514be6bb3a0cec131bd6d`, drand round `34310455`
- `vendor/makefun-game.ts` copied unchanged from the kit starter (sha256 `dc67187521b24025ff952f8c231485a6eb92d6d71d29edd2a08154ffb4376129`); LICENSE is the starter MIT
- `main.ts` and `README.md` were written fresh in this session (write, then edit) — never copied from another entry

## The game — Dawn Circuit

An original Canvas 2D pseudo-3D flight game, no libraries, no network requests, keyboard + mouse, all in `game/`:

- **Flight:** take off from the strip (ground roll + liftoff above 32 m/s), throttle / pitch / bank, stall below 26 m/s, fuel that burns and runs out, mouse-drag steering as well as arrows/WASD
- **Course:** 8 golden rings winding up the river valley, 100 points each; rings hang in open air (altitude clears the terrain below by ring radius + 22 m) and the course stays inside the valley (radius ≤ 2800 m, edge at 3200 m)
- **Landing:** touch down slow (< 34 m/s), gentle (descent < 3.5 m/s, near-level, lined up) on the strip for full bonus (250 + 2 per fuel unit) or on the flat airfield grass for half; anywhere else at speed is a crash
- **World:** seeded heightfield with rolling hills, a river channel, an airfield flattened to 3 m, mountains beyond 1000 m, 22 drifting clouds, dawn sky with sun and ridge silhouettes
- **HUD:** ALT ft / SPD kt / HDG / VSI, score, rings n/8, fuel bar, artificial horizon, throttle bar, next-ring pointer with distance and turn arrow, stall / low-fuel warnings
- **Sound:** WebAudio synth only — engine sawtooth, wind noise, ring chime, crash thud, landing fanfare; M mutes
- **Screens:** title / flying / paused / mission complete (score, rings, best score in localStorage)

## Playability (verified, Node autopilot against the real flight model)

- Full sortie completes: takeoff ~7 s, rings 1–8 by ~74 s, return over the far mountains, landing at ~161 s, score 989, fuel 64 left
- Three isolated final-approach tests (on-centreline, offset, short) all land
- Two real bugs found and fixed by this testing: (1) rings 6–7 sat outside the 2400 m map edge, so the edge turn-back flipped the plane away before it could reach them — the valley edge is now 3200 m and the course is clamped to 2800 m; (2) landing only counted on the strip, so a gentle touchdown 1 m short of the threshold or 1 m off the edge was a fatal crash — the flat airfield grass now counts as a (half-bonus) landing, and rolling to a stop after a fast touchdown counts too
- Live FPS 38 in headless software rendering while flying with throttle up (real desktop Chrome with GPU will be faster)

## Screenshots (1280×720 JPEG, each < 256 KiB, real renders, no console errors, no non-local requests)

- `screenshots/1-dawn-title.jpg` — title screen, plane on the strip, runway receding into the dawn valley
- `screenshots/2-rings.jpg` — airborne, golden ring 3 ahead, plane + lit HUD (ALT 504 FT / SPD 127 KT / HDG 017°), score 200, rings 2/8
- `screenshots/3-final-approach.jpg` — course complete, runway ahead-left with centreline dashes, "COURSE COMPLETE — LAND ON THE STRIP"
- `screenshots/4-mission-complete.jpg` — landed on the strip, "MISSION COMPLETE", score 1050, all 8 rings
- Taken with Playwright headless Chromium (`/tmp/dawn-tools/dawn-shots.mjs`, serves `game/` on localhost, waits for `window.__shotReady`); re-shot after the final game changes and all four visually inspected 2026-11-27

## Local check

- `main.ts` run: `MAKEFUN_OUTPUT_DIR=out node main.ts` — builds `out/` with `dossier.json` (schema `makefun/dossier/v1`, 4 images, 10 game files, 84 KiB game / 288 KiB screenshots)
- Kit check (`node cli/makefun.mjs check --kit . --repo <repo> --worktree`, 2026-11-27 00:04 UTC): **4 passed** (competition_open, snapshot, license_osi, entrypoint), **1 failed — transcripts_present** (expected: the bundle is the main session's step), 15 skipped, 5 at-submission checks pending (repo_public, repo_owner, repo_created_after_open, commit_in_repo, duplicate_snapshot)
- Committed locally as `54111a6` ("Dawn Circuit: dawn flight game over the river valley", 21 files); working tree clean. `out/` is git-ignored (regenerable build artifact). **Not pushed.**

## Next steps (main session)

1. Create the public GitHub repo (after the 2026-11-26 00:57 UTC opening — the `makefun init` anchor already satisfies this), set About, push `54111a6` (and this RESUME commit)
2. Bundle transcripts (`node cli/makefun.mjs bundle ...`) and submit before 2026-11-28 00:57 UTC
3. Re-run the kit check with `--transcripts` before submitting
