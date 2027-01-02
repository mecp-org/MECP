# Changelog

All notable changes to MECP will be documented in this file.

## [Unreleased]

### Protocol
- **Meaning change:** after a claimed app designator, duration patterns 1–4 start after that token, so canonical forms such as `MECP/2/R03 U04 eta 45min` decode as designator `eta` and 45 minutes. `MECP/2/U04 R03 eta 45` still has no duration, because a bare number must be the first freetext token. `tests.json` adds those `eta` duration forms, the leftover-unit cases `eta 45min 2h` and `eta 1h 30min`, a `rem 45min` control, and `MECP/2/R03 4,1.5,2.5` with no duration ([#133](https://github.com/mecp-org/MECP/issues/133))
- **Meaning change:** §6.1 rule 10: person count and duration are capped at 2147483647, a duration after conversion to minutes. A larger value still matches, claims its token and decodes as the cap; an encoder MUST NOT emit one. `tests.json` adds an oversized count before `4pax`, an oversized count before a spaced `pax` under `R03`, a day count above the cap only in minutes, a count and a duration too long for a 64-bit integer, and a day count whose minutes overflow one. `patterns.json` carries the cap as `pax.limits.cap` and `duration.limits.capMinutes`
- §6.1 rules 2, 5 and 7: a decoder MAY expose or render only some conventions, but MUST still apply every convention before the last one it decodes, in rule 5 order, claiming each successful match. `tests.json` adds a person count and a duration after a claimed app designator, language hint and reference, and a colon clock after a claimed app designator and reference
- §6.1 Codes rule 6: an encoder MUST NOT emit a message whose first token after the codes is a code. Decode stays greedy, so `MECP/0/T01 I75 blocked` is still codes `T01` and `I75`. `tests.json` pins that collision and the legal forms `I-75`, `blocked I75`, `I75blocked` and `2pax I75 blocked`. `@mecp/mecp` `encode()` refuses the colliding structured freetext ([#137](https://github.com/mecp-org/MECP/issues/137), [ADR 0009](docs/adr/0009-encoder-freetext-code-boundary.md))

### Infrastructure
- Cut release publishes `@mecp/mecp` as `latest` and reasserts that tag after npm's publish-time scan
- `@mecp/mecp` exports `canonicalDuration(minutes)`, the §6.6 duration form, so clients can show a decoded duration without their own copy. It returns `null` unless `minutes` is a whole number from 1 to 2147483647
- Add `tests.json` vectors for canonical durations `1h`, `1h1min`, and `1d`
- `@mecp/mecp` exports a `default` condition, so CommonJS consumers such as Playwright and Jest can `require` it
- `@mecp/mecp` `encode()` refuses an app designator without a `U` code, which it emitted as freetext: `appDesignator: 'a'` with `A00` gave `MECP/0/A00 a`
- `@mecp/mecp` `encode()` removes §6.6 whitespace from both ends of the freetext instead of refusing a leading or trailing space: `freetext: 'help '` with `A00` gives `MECP/0/A00 help`
- Add a `tests.json` vector for characters above U+FFFF before a claimed timestamp
- Replace the 800-code oversize `tests.json` vector with a 16-code envelope case. The suite no longer requires a decoder to retain every code of an oversize many-codes input; §6.1 still says an oversize decode SHOULD parse ([#128](https://github.com/mecp-org/MECP/issues/128))

### Docs
- Refresh living docs for the v1.6.1 release: freetext pin and schemaVersion 3, citation and bug-report examples, and an unreleased Status banner on `main` so floating SPEC is not read as the tagged wire format ([#141](https://github.com/mecp-org/MECP/issues/141), [#142](https://github.com/mecp-org/MECP/issues/142), [#143](https://github.com/mecp-org/MECP/issues/143))

---

## [1.6.1] - 2026-12-28

### Infrastructure
- Add a non-normative JavaScript reference decoder and encoder in [`packages/mecp`](packages/mecp) (`@mecp/mecp`). `check-freetext` imports that module and fails if its frozen patterns or boundary class drift from `SPEC.md` or `freetext/patterns.json`. The spec remains authoritative; clients MAY depend on the package at the matching protocol version
- Add `tests.json` vectors for a long oversize decode (many codes, and freetext over 200 bytes) that must parse without throwing
- Add `tests.json` vectors for decoder preprocessing order (the line ending is removed before trailing whitespace), a trailing U+3000, and GPS claimed before the timestamp (`MECP/0/P05 @6:30.5,8.5` has no timestamp)

---

## [1.6.0] - 2026-12-26

### Protocol
- **Meaning change:** decoders accept a run of §6.6 whitespace as one separator between codes and before the freetext, and trim trailing §6.6 whitespace. Encoders still emit single ASCII spaces and no trailing whitespace. A message may become valid or gain codes, so `MECP/0/B01  help` is a beacon MAYDAY ([#111](https://github.com/mecp-org/MECP/issues/111), [ADR 0008](docs/adr/0008-decoder-whitespace-leniency.md))
- **6 new codes** (120 → **126**): `C09` Send police, `C10` Send firefighters, `C11` Send ambulance, `R08` Police coming, `R09` Firefighters coming, `R10` Ambulance coming ([#98](https://github.com/mecp-org/MECP/issues/98), [ADR 0007](docs/adr/0007-capability-request-and-reply.md)). Capability triad with matching replies; agency / jurisdiction names, BLS vs ALS, a separate SAR code, mental-health / social services, and typed presence rejected. `C10` / `R09` mean fire suppression of any kind; translators use the local usual word for the fire service
- **Meaning change:** §6.6 no longer collapses U+FEFF to a space in the remaining freetext (it is not a rule 4 boundary). Re-encoding MUST NOT invent person count, GPS, callsign, or reference from an embedded BOM ([#95](https://github.com/mecp-org/MECP/issues/95))
- **Meaning change:** the decimal and colon-clock checks on person count and duration ignore characters claimed by an earlier convention, so `@1430,4pax` is 4 people at 14:30. A message can gain a person count or duration but never loses one; if it has two, it can decode to the other one (`@1430,4pax 5pax` is now 4 people, not 5) ([#102](https://github.com/mecp-org/MECP/pull/102))

### Languages
- C09–C11 and R08–R10 added in all 21 packs and the template ([#98](https://github.com/mecp-org/MECP/issues/98)). **These translations need native-speaker review.**
- D04/X02/B01/B02/B03 glosses now use commas instead of em dashes in all 21 packs and the template ([#109](https://github.com/mecp-org/MECP/issues/109)). **These translations need native-speaker review.**

### Docs
- Refresh living docs for currency: CODEOWNERS (`@rinchen`), citation examples at v1.5.0, freetext pin vs schemaVersion 3 on `main`, validate inventory, new-code template off assigned `M17`
- De-emphasize unmaintained mecp-app in README (and matching CONTRIBUTING / brief pointers); lead Known implementations with maintained clients
- Add non-normative [client UX guidelines](docs/CLIENT_UX.md) for composing and displaying MECP, linked from README Known implementations
- README Known implementations: add [SV8TTL LoRa Dash](https://github.com/Antonis512/SV8TTL-LoRa-Dash) ([discussion #105](https://github.com/mecp-org/MECP/discussions/105))
- README Known implementations: MeshCore Companion now cites the v1.5.0 decode and canonical vectors ([#93](https://github.com/mecp-org/MECP/pull/93))

### Infrastructure
- **`schemaVersion` 3:** `freetext/canonical.json` is merged into `freetext/tests.json`; each case now has `title`, `input`, `expect`, `message` and `canonical` ([#74](https://github.com/mecp-org/MECP/issues/74))
- `manifest.json` on `main` now says `schemaVersion` 3; `check-freetext` fails when it disagrees with `schema.json` ([#96](https://github.com/mecp-org/MECP/pull/96))
- `message` holds each case's severity, codes and §6.6 remaining freetext, and `message` + `expect` encodes to `canonical` ([#57](https://github.com/mecp-org/MECP/issues/57))
- **Breaking for existing conformance runners:** `canonical.json` is no longer published, in the repo, the conformance zip or `manifest.json`. Read `canonical` from each `tests.json` case instead of fetching `canonical.json`, and refuse `schemaVersion` 3 until your runner handles it; a runner validating against the `schemaVersion` 2 schema rejects the new field. `schema.json` drops `$defs/canonicalFile` and its `$id` (it pointed at `main`, and nothing resolved it); the root schema validates the whole case
- `cut-release` pushes `release/vX.Y.Z`, runs `validate`, reports a `validate` commit status (workflow_dispatch checks do not satisfy the ruleset), then fast-forwards `main`, tags, and publishes the GitHub Release ([#116](https://github.com/mecp-org/MECP/pull/116), [#118](https://github.com/mecp-org/MECP/pull/118))
- Add a `tests.json` vector for `95.0,20.0,8.5`: a decoder must not read `20.0,8.5` from inside a rejected position (§6.1 rule 6)
- Add `tests.json` vectors for `@zh_Hant-TW` and `@sr-Latn-RS`: a decoder must read every language subtag, not only the first, and accept `_` and `-` in one tag
- Add `tests.json` vectors for `@zh-TW`, `@es-419` (numeric region subtag) and `@yue` (three-letter primary subtag)
- `cut-release` deletes then recreates the conformance zip (no stale members on re-run); resume keeps `generatedAt` and rebuilds the zip from the tag with `--zip-only` ([#95](https://github.com/mecp-org/MECP/issues/95))
- `cut-release` meaning-change detection only matches list bullets `- **Meaning change:**` / `- **Meaning change to a field already in use:**` (mid-line mentions do not count) ([#95](https://github.com/mecp-org/MECP/issues/95))
- `check-freetext` allows lawful §6.6 GPS rounding on round-trip; adds >6-digit / tie / sign-drop vectors; asserts `decodeOrder` against §6.1 rule 5 ([#95](https://github.com/mecp-org/MECP/issues/95))
- Add `tests.json` vectors for `@2400`, `@1260`, text before `MECP/`, position with person count, and trailing zeros in a position
- Validators fail closed: missing released language packs, missing `manifest.languagePacks`, web-ui↔languages stem drift, SPEC §6.6 presence ([#95](https://github.com/mecp-org/MECP/issues/95))
- `validate-languages` requires printable ASCII in `en.json` display strings; `check-code-meanings` allows this one-time English punctuation rewrite ([#109](https://github.com/mecp-org/MECP/issues/109))

---

## [1.5.0] - 2026-12-05

### Protocol
- **11 new codes** (109 → **120**): `M17` Heat stroke, `M18` Stroke, `M19` Head trauma, `M20` Medical evacuation needed, `S07` Need shelter / space for [N]pax, `D05` End of test, `T18` Railroad track damage / derailment, `T19` Dam damaged / collapsed, `T20` Power line / tower down, `W07` Tornado, `W08` Tropical cyclone / hurricane — suggested by [@rneese1969](https://github.com/rneese1969) (Rich, N4CNR) via [#7](https://github.com/mecp-org/MECP/issues/7); EmComm remaps / jurisdiction-specific codes rejected (append-only, worldwide)
- Clarify §8: `isDrill` is set only by `D01`/`D02`; `D03`/`D05` end markers and `D04` do not; drill range is D01–D05 ([#54](https://github.com/mecp-org/MECP/pull/54))
- Letter **U** is Private Use (`U01`–`U99`): no shared MECP meanings, not in language packs ([#50](https://github.com/mecp-org/MECP/issues/50))
- Scoped **app designator** convention: when any `U` code is present, the first freetext token (`[a-z][a-z0-9-]{0,31}`) names the app so clients MAY dispatch ([#50](https://github.com/mecp-org/MECP/issues/50))
- **Meaning change:** freetext conventions decode in a fixed order and claim their tokens; a later match that overlaps claimed characters fails (rule 6). GPS/timestamp before person count, and person count before duration, so coordinates and `@H:MM` are not re-read as headcounts or ETAs ([#52](https://github.com/mecp-org/MECP/issues/52), subsumes the digit-overlap intent of [#48](https://github.com/mecp-org/MECP/issues/48))
- **Meaning change:** person count must not read a decimal fraction (`1.5 pax` is not 5 people) or glued `@H:MM` minutes (`@6:30pax`); unit-bearing duration must not read those same colon minutes (`@6:30h`, `@14:30min`)
- **Meaning change:** an R03 bare number must not be the hour of a colon clock (`R03 14:30` / `ETA 14:30` are not 14-minute ETAs; use `@1430` for time); the next two characters after `:` are what count (`R03 14:300` also fails)
- **Meaning change:** person count and unit-bearing duration must not read colon-clock minutes even without `@` (`14:30 pax`, `14:30h`)
- **Meaning change:** person-count validation applies to the whole number including leading zeros, so `1.05pax` and `14:05 pax` are not person counts ([#69](https://github.com/mecp-org/MECP/issues/69))
- Canonical form (§6.6): one encoded string per decoded message — codes in ASCII order, conventions in decode order, then the remaining freetext; [`freetext/canonical.json`](freetext/canonical.json) gives the canonical string for every `tests.json` input ([#57](https://github.com/mecp-org/MECP/issues/57))
- **Meaning change:** a run of `_` and `-` in a reference is one `-`, so `#day--2` is `#day-2` and its canonical form matches the encode pattern ([#68](https://github.com/mecp-org/MECP/issues/68))
- **Meaning change:** callsign decode matches the encode segment shape, so empty `/` segments (`~/OK1ABC`, `~OK1ABC/`, `~A//B`) are not callsigns; a reference whose Identity form has a leading or trailing `-` (`#_hut`, `#hut_`) is not a reference ([#76](https://github.com/mecp-org/MECP/issues/76), [#68](https://github.com/mecp-org/MECP/issues/68))

### Docs
- Documentation structure for three audiences ([#55](https://github.com/mecp-org/MECP/issues/55), [#56](https://github.com/mecp-org/MECP/pull/56)): normative wire format in [`SPEC.md`](SPEC.md) with stable §6 numbering; brief §6/§7 stubs; README reordered (Protocol version after Known implementations); demote mecp-app from “reference implementation”; citation form `MECP v{semver} §{section}`; [`docs/EXTENDING.md`](docs/EXTENDING.md) and [`docs/adr/README.md`](docs/adr/README.md)
- [ADR 0006](docs/adr/0006-private-use-and-b04.md): reject adopting FreeTAKTeam REM’s `B04` / `REMCS1:` into MECP; do not one-off-reserve `B04`; establish Private Use `U` + app designator ([#50](https://github.com/mecp-org/MECP/issues/50))
- [`freetext/README.md`](freetext/README.md) lists the shape and normalisation of each decoded value
- README: MeshCore Companion implements MECP v1.4.1 and passes the current decode and canonical vectors (`canonical.json` is post-v1.4.1) ([#71](https://github.com/mecp-org/MECP/issues/71))

### Infrastructure
- `validate-spec` / `check-freetext` / `cut-release` read and bump [`SPEC.md`](SPEC.md) as the normative home (patterns and §6.1 rule 4 boundary text)
- `check-freetext --decode` runs the reference decoder on messages piped to stdin (one per line) and prints one JSON line each, so implementers can probe cases without copying the harness ([#57](https://github.com/mecp-org/MECP/issues/57))
- `check-freetext` checks every `canonical.json` row with a reference §6.6 encoder: the input encodes to `canonical`, which decodes to the same values and re-encodes to itself
- `cut-release` ships `canonical.json` in the conformance zip and lists it in `manifest.json`
- `check-freetext` fails on a `tests.json` or `canonical.json` case with fields other than the schemaVersion 2 set, or an `expect` key that names no convention, so a misspelt key cannot pass as "not decoded"
- `check-code-meanings` (in `npm run validate`) fails if a language pack drops a code released in the latest `v*` tag, or if a released code's `en.json` text changes
- `check-freetext` decodes a reference lowercase with each run of `_`/`-` as one `-` (§6.1 identity); pinned by `#Base_Camp` and `#day--2`
- `cut-release` is retryable after a partial failure: existing tag without a GitHub Release resumes; `foldChangelog` rebuilds notes from an already-folded version ([#70](https://github.com/mecp-org/MECP/issues/70))
- [`freetext/schema.json`](freetext/schema.json) publishes the schemaVersion 2 JSON Schema for `tests.json` / `expect` (and `$defs/canonicalFile` for `canonical.json`); `check-freetext` validates both files against it; the conformance zip and manifest list `schema.json` ([#79](https://github.com/mecp-org/MECP/issues/79))
- [`freetext/patterns.json`](freetext/patterns.json) carries `decodeOrder` and per-convention `limits` (GPS/callsign bounds, pax/duration decimal and colon-clock guards, reference encode-alphabet check); `check-freetext` loads them instead of hard-coding ([#80](https://github.com/mecp-org/MECP/issues/80))
- `cut-release` stamps `manifest.meaningChanges` from `**Meaning change:**` changelog lines and refuses patch-only bumps when any are present; CONTRIBUTING / freetext README document the sync stop signal ([#81](https://github.com/mecp-org/MECP/issues/81))
- Conformance zip includes `languages/*.json`; `manifest.languagePacks` holds SHA-256 digests of each pack; `validate-languages` fails if those digests are stale ([#82](https://github.com/mecp-org/MECP/issues/82))
- Site and web-tool UI strings moved from `languages/*.json` into [`web-ui/`](web-ui/); packs keep only `ui.unknown_code` with the codebook ([#83](https://github.com/mecp-org/MECP/issues/83))

---

## [1.4.1] - 2026-11-20

### Protocol
- **Meaning change:** unit-bearing R03 durations must not be read from the digits after a decimal mark (`R03 1.5h` is not 5 h) ([#46](https://github.com/mecp-org/MECP/issues/46))
- **Meaning change:** the R03 bare number yields to person count when those digits start a pax match (`R03 4 pax` is 4 people, not 4 minutes) ([#48](https://github.com/mecp-org/MECP/issues/48))

### Docs
- Beacon §B is semantic-only: B01/B02/B03 mean automated distress active, acknowledged, and cancelled — not a mandated client state machine ([#42](https://github.com/mecp-org/MECP/issues/42))
- [ADR 0005](docs/adr/0005-beacon-semantics-vs-client.md): non-normative guidance for retransmit/ACK/drill behaviour, B02/B03 binding and authenticity, and MeshCore airtime
- Document freetext suite pinning for implementer CI ([`freetext/README.md`](freetext/README.md)); cut-release runbook in CONTRIBUTING

### Infrastructure
- Weekly scheduled `validate` workflow (MECP-only)
- `Cut release` workflow + `scripts/cut-release.mjs`: bump versions, stamp `freetext/manifest.json`, publish `freetext-conformance-vX.Y.Z.zip` on the GitHub Release

---

## [1.4.0] - 2026-11-17

### Protocol
- Clarify §6.1 top-level message requirements ([#35](https://github.com/mecp-org/MECP/issues/35)): wire limits, decoder trailing CR/LF strip, encoder refuse-or-truncate-to-fit, decoder size leniency; forbid `\f` alongside other line breaks; message pattern excludes U+0085/U+2028/U+2029
- Callsign: an AX.25/APRS SSID is outside the alphabet, so `~W1AW-9` stays freetext and is not read as `~W1AW` ([#36](https://github.com/mecp-org/MECP/issues/36)). Patterns are unchanged; two conformance cases pin the behaviour.
- §6.1 rule 4: restore the explicit ASCII boundary list (whitespace plus `, . ; : ! ? ' " ( ) [ ] { }`) and limit the MAY clause to non-ASCII space/punctuation ([#38](https://github.com/mecp-org/MECP/issues/38)). Matches the harness; no decode behaviour change.
- **Meaning change:** rule 2: decoders MUST accept every encoded (canonical) form and SHOULD accept anything matching the decoding pattern. Appendix A and ADRs 0002/0004 agree.
- **Meaning change to a field already in use:** `@HHMM` timestamps are in the sender's local time. The language packs previously labelled them UTC, and mecp-app currently sends UTC. The message carries no zone, so a receiver cannot convert the time and displays it as sent.
- **Meaning change:** R03 drops `s` (seconds) as a unit; `30s` is not a duration. R03's value is a duration in `min`, `h` or `d`, and must be greater than zero.
- **Meaning change:** the R03 bare number must not be followed by a decimal part, so `R03 47.3769,12.1048` does not read the latitude as 47 minutes. A match that fails Additional Validation counts as no match.
- **Meaning change:** with several R03 durations, the first by position wins; pattern order only breaks ties at the same position, and a bare number is used only when no unit-bearing value matches (`R03 2d 45min` is 2 days).
- **Meaning change:** Appendix A and ADR 0002 drop the unused distance, weight and volume units; only the time units `min`, `h`, `d` remain.
- **Meaning change:** R03 code text is `ETA [time]` (was `ETA [minutes]`) in every language pack, since hours and days are valid too. The bare-number pattern drops its redundant `(?:B|$)` suffix (rule 4 already implies it).
- §6.2 no longer lists severity words (the wire carries digits 0–3); `+` is listed as a non-boundary character, not a sigil; `ETA` is described as a prefix on an R03 duration

### Languages
- R03 `ETA [time]` and the timestamp UI strings (`attach_timestamp`, `site_what_example_time`) say local time instead of UTC in all 21 packs and the template. **These translations need native-speaker review.**
- `el.json` reformatted (LF line endings, no blank lines), content unchanged

### Docs
- Example glosses use the `en.json` code texts; README examples put `P05` before the person count so it is decoded as a code; one payload figure (Meshtastic's 233 bytes, §3.1); fixed the §5.1 byte count
- Removed restated rules and counts from the brief (§6.1 GPS and Duration validation, §9.1 UI string count, §9.3 list); ADR 0004 names the MAY exceptions
- README notes that mecp-app was built against pre-release spec items and is not yet compliant

### Infrastructure
- `check-freetext` strips one trailing `\n` / `\r` / `\r\n` before matching; envelope tests cover trailing CR/LF, interior/forbidden breaks, and oversize decode
- `check-freetext` reads the boundary set from §6.1 rule 4 instead of a hard-coded copy; new cases pin first-by-position, the bare-number fallback, the latitude case, `30s`, and one code point per non-ASCII group in rule 4
- `validate-spec` checks inline and README examples, flags a code that lands in freetext, and checks the brief version and the §7 code/category counts
- `validate-languages` takes category icons from `en.json`

---

## [1.3.0] - 2026-11-15

### Protocol
- R03 duration encoding is strict: no space between number and unit (`45min`, `2h`, `1h30min`). Decoders still accept spaced forms (`45 min`, `1h 30min`). Brief §6.1, Appendix A and ADRs 0002/0004 now agree.

### Docs
- README implementation snapshot refreshed for mesh-client MECP 1.2.1 adherence ([Colorado-Mesh/mesh-client#1472](https://github.com/Colorado-Mesh/mesh-client/pull/1472))
- Brief §7 lists codes only; `languages/en.json` is the single source of truth for code text
- Removed content duplicated across README, the brief and CONTRIBUTING; fixed stale file layout and roadmap

### Infrastructure
- `validate-spec` checks every code in brief examples against `en.json`, uses the §6.1 message pattern, and checks §7 lists exactly the `en.json` codes
- `validate-languages` rejects `TODO:` placeholders in any string field, not only codes and UI strings

---

## [1.2.1] - 2026-11-15

### Protocol
- R03 duration no longer caps at 1440 minutes ([#28](https://github.com/mecp-org/MECP/issues/28)): any positive total is valid in any SI time unit (`2d`, `48h`, `2880min`).

---

## [1.2.0] - 2026-11-15

### Added
- **M16** Medical supply drop needed (Medical category) — requested by mesh-client user [@rneese1969](https://github.com/rneese1969) via [Colorado-Mesh/mesh-client#1073](https://github.com/Colorado-Mesh/mesh-client/issues/1073); proposal [xiang-dev-1/MECP#4](https://github.com/xiang-dev-1/MECP/issues/4)

### Protocol
- Code table now: **12 categories, 109 codes** (was 108 codes)
- Freetext conventions are now specified by regular expression with separate encoding and decoding patterns ([#18](https://github.com/mecp-org/MECP/pull/18)). Decoding rules are normative: Additional Validation failures are ignored, never fatal, and freetext is preserved verbatim. Input is a single UTF-8 line with a 200-byte limit.
- **Breaking for existing implementations:** mecp-app's `#tag` truncation, Wadamesh's missing timestamp range check, and REM's unbounded callsigns are now non-conformant.
- Duration after `R03` is now a scoped freetext convention ([#21](https://github.com/mecp-org/MECP/issues/21), closes [#17](https://github.com/mecp-org/MECP/issues/17)): encode `R03 45min` (SI symbols required); decode also accepts `ETA` aliases and a bare first-token number; without `R03`, `45min` is ordinary freetext.

### Infrastructure
- This repository is now **protocol + language packs only**; engine, web tool, examples, and mobile app live in [mecp-org/mecp-app](https://github.com/mecp-org/mecp-app)
- Canonical protocol version **1.2.0** (`package.json` version, brief header, git tag `v1.2.0`, GitHub Release) for client adherence claims
- Default branch renamed from `master` to `main`
- Unified validation: `npm run validate` (languages, spec, freetext, markdownlint) on git pre-commit and in CI
- Language validation is a standalone script: `scripts/validate-languages.mjs` (`npm run validate-languages`)
- Spec validation: `scripts/validate-spec.mjs` (`npm run validate-spec`)
- Freetext conformance harness: `freetext/patterns.json` + `freetext/tests.json` + `scripts/check-freetext.mjs` (`npm run test-freetext`) — asserts patterns appear verbatim in the brief and runs decode cases
- Markdown lint: `markdownlint-cli2` (`npm run lint:md`)

---

## [1.1.0] - 2026-02-27

### Added
- **B (Beacon) category** with 3 new codes: B01 (Automated distress beacon active), B02 (Beacon acknowledged), B03 (Cancel beacon — I am OK)
- Engine helpers: `isBeacon()`, `isBeaconAck()`, `isBeaconCancel()`
- Beacon system in mobile app: background GPS transmission with rate decay (5min → 15min → 30min), ACK loop, beacon status screen, received beacon cards in inbox
- Beacon service using expo-location foreground service for reliable background transmission
- Drill beacon support: D01+B01 auto-stops after 3 transmissions
- 14 new UI translation keys for beacon functionality across all 20 languages
- Beacon detection in Python, Arduino, and Shell reference implementations

### Protocol
- Code table now: **12 categories, 108 codes** (was 11 categories, 105 codes)
- New category B (Beacon) joins existing categories
- B01 messages carry GPS coordinates and timestamp, retransmitted at decaying intervals
- B02 acknowledges a beacon and reduces sender's transmission rate
- B03 cancels an active beacon

---

## [1.0.0] - 2026-02-25

### Added
- MECP protocol specification v1.0
- Complete code table: 11 categories, 105 codes
- MECP engine (TypeScript) with encoder, decoder, and full test suite
- Web encoder/decoder (PWA-enhanced single HTML file)
- Language files: 20 languages
- Language file template for contributors
- GitHub issue templates for code proposals and translation reviews
- Example implementations: Python, Arduino/ESP32, Shell
- Printable reference card support

### Protocol
- Categories: M (Medical), T (Terrain), W (Weather), S (Supplies), P (Position), C (Coordination), R (Response), D (Drill), L (Life/Leisure), X (Threat/Security), H (Have/Offer Resources)
- Severity levels: 0 (MAYDAY), 1 (URGENT), 2 (SAFETY), 3 (ROUTINE)
- Freetext conventions: GPS coordinates, person count (Npax), ETA, incident tags (#), language hints (@xx), timestamps (@HHMM), callsigns (~)
- Maximum message size: 200 bytes UTF-8
