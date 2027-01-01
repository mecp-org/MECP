# Freetext conformance suite

Shared §6.1 decode vectors for MECP implementers. The normative wire rules live in [`SPEC.md`](../SPEC.md). Pin a **release tag** (or the release zip), run every case against your decoder in CI, and bump the pin when you want new discrepancy cases. The JavaScript module in [`packages/mecp`](../packages/mecp) (`@mecp/mecp`) is a non-normative reference decoder; clients MAY depend on it at the matching protocol version.

## Files

| File | Role |
|------|------|
| `tests.json` | Decode and canonical-form cases |
| `schema.json` | JSON Schema (draft 2020-12) for `schemaVersion` 3: validates `tests.json` |
| `patterns.json` | Reference encode/decode patterns plus `decodeOrder` and per-convention `limits` (GPS bounds, callsign maxLength, pax/duration guards, …). Optional if you only need vectors |
| `manifest.json` | `protocolVersion`, `schemaVersion`, `meaningChanges`, `languagePacks` (SHA-256 of each `languages/*.json` except `_template.json`), file pointers (`schema` → `schema.json`, `languages` → `languages/`) |

## Pin a version

Replace `vX.Y.Z` with the protocol version you claim (same as the git tag / GitHub Release):

```text
https://raw.githubusercontent.com/mecp-org/MECP/vX.Y.Z/freetext/tests.json
https://raw.githubusercontent.com/mecp-org/MECP/vX.Y.Z/freetext/schema.json
https://raw.githubusercontent.com/mecp-org/MECP/vX.Y.Z/freetext/patterns.json
https://raw.githubusercontent.com/mecp-org/MECP/vX.Y.Z/freetext/manifest.json
```

Or download the release asset `freetext-conformance-vX.Y.Z.zip` from
[Releases](https://github.com/mecp-org/MECP/releases). The zip includes the suite files above plus a `languages/` directory of every shipped language pack. `manifest.languagePacks` lists the SHA-256 of each pack so sync scripts can detect drift without diffing JSON.

Do **not** pin floating `main` — new cases land there continuously and would break clients without a deliberate upgrade. `main` may also contain extra unreleased cases beyond the tagged suite.

The latest released tag is **v1.6.1**. That release ships **schemaVersion 3**, with `canonical` on each `tests.json` case and no separate `canonical.json`. Pin `v1.6.1` or `freetext-conformance-v1.6.1.zip`, and pin a release tag whose `manifest.schemaVersion` your runner supports. Tags before **v1.6.0** shipped schemaVersion 2 with a separate `canonical.json`.

## Case shape (`schemaVersion` 3)

Each element of `tests.json` is:

```json
{
  "title": "Timestamp: out-of-range values are skipped and the first valid one is used",
  "input": "MECP/3/L06 @2460 @1400 @1530",
  "expect": { "timestamp": "14:00" },
  "message": { "severity": 3, "codes": ["L06"], "freetext": "@2460 @1530" },
  "canonical": "MECP/3/L06 @1400 @2460 @1530"
}
```

- `title` — what the case checks.
- `input` — full MECP wire string.
- `expect` — the whole decode of `input`, keyed by convention (`appDesignator`, `gps`, `timestamp`, `language`, `callsign`, `reference`, `pax`, `duration`). An absent key or a `null` value means that convention does not decode, so compare every convention, not only the keys listed. A decoder that exposes only some conventions ([§6.1 rule 5](../SPEC.md#61-message-format)) compares only those. `expect: null` means `input` is not an MECP message.
- `message` — the rest of the decode of `input`: `severity` (integer), `codes` in message order, and `freetext`, the remaining freetext of [§6.6](../SPEC.md#66-canonical-form) rule 3 (`""` if none). `null` if `input` is not an MECP message. `message.codes` is the full decode of that case. An oversize parse does not by itself require unbounded storage ([§6.1](../SPEC.md#61-message-format)).
- `canonical` — the [§6.6](../SPEC.md#66-canonical-form) canonical form of `input`, or `null` if it is not an MECP message. An encoder given `message` and `expect` emits `canonical`. For GPS, that path formats `expect.gps` numbers per §6.6 (6 fractional digits, half away from zero); canonicalizing an `input` string still rounds the coordinates as written on the wire.

Decoded values:

| Convention | Value | Input → value |
|------------|-------|---------------|
| `appDesignator` | string, as written | `rem` → `rem` |
| `gps` | `{ "lat", "lon" }` numbers | `+48.8566, 2.3522` → `{ "lat": 48.8566, "lon": 2.3522 }` |
| `timestamp` | `HH:MM` | `@6:30` → `06:30` |
| `language` | string, lowercase, `_` → `-` | `@DE_at` → `de-at` |
| `callsign` | string, uppercase; empty `/` segments not decoded | `~ok1abc` → `OK1ABC`; `~/OK1ABC` → not decoded |
| `reference` | string, lowercase, each run of `_`/`-` → one `-`; leading/trailing `-` not decoded | `#Base_Camp` → `base-camp`, `#day--2` → `day-2`; `#_hut` → not decoded |
| `pax` | integer, capped at 2147483647 | `04pax` → `4` |
| `duration` | integer minutes, capped at 2147483647 | `2h` → `120` |

`patterns.json` gives that cap as `pax.limits.cap` and `duration.limits.capMinutes`. Unlike limits such as the GPS bounds or `minMinutes`, a cap does not make a match fail on decode: a larger value still matches and decodes as the cap ([§6.1 rule 10](../SPEC.md#61-message-format)). An encoder MUST NOT emit a value above the cap.

This tree on `main` documents an unreleased pax/duration cap of 2147483647. Those cap notes and cases ship in the next cut. A **v1.6.1** pin does not include them.

Assert `manifest.schemaVersion` is a version your runner understands before looping cases. When the case shape changes, MECP bumps `schemaVersion` in the next cut-release. Validate `tests.json` against [`schema.json`](schema.json) so absent-key / `null` / value-shape rules are machine-checkable rather than harness comments only.

When syncing a new pin, read `manifest.meaningChanges`. If it is `true`, stop and review — decode behaviour changed in that `protocolVersion` (MECP does not ship meaning changes in patch-only cuts).

## Integrate in CI (sketch)

```bash
VER=v1.6.1   # bump when you want new pins (v1.4.1 is the first tag with manifest.json)
BASE=https://raw.githubusercontent.com/mecp-org/MECP/${VER}/freetext
curl -fsSL "$BASE/manifest.json" -o manifest.json
curl -fsSL "$BASE/tests.json" -o tests.json
# Tags before v1.6.0 ship schemaVersion 2 and canonical.json; v1.6.0 and later put canonical on each case.
# optional: curl -fsSL "$BASE/patterns.json" -o patterns.json

# Your runner: for each case, decode input with your engine and compare to expect;
# if your engine encodes, encode message + expect and compare the result to canonical
# (schemaVersion 2: from canonical.json; schemaVersion 3: from each case's canonical field).
# Fail the job on any mismatch. Refuse to run if schemaVersion is unsupported.
```

When MECP finds a new edge case it lands in a PR, ships in the next cut, and appears under the new tag. Bumping `VER` in your CI is how unknown clients pick up those pins.

## Reference harness

This repo’s oracle is `npm run test-freetext` (`scripts/check-freetext.mjs`). It imports the reference codec in [`packages/mecp`](../packages/mecp) and still reads [`SPEC.md`](../SPEC.md) and [`patterns.json`](patterns.json) so the module cannot drift. The codec is not a required client dependency.

To see what the reference decoder makes of your own messages (for example, to compare it with your decoder on a bug's neighbours), pipe them to `--decode`, one per line. It prints one JSON line per message, `{"input": ..., "decoded": ..., "message": ...}`, with `decoded` in the same shape as a case's `expect` and `message` in the same shape as a case's `message` (`null` means not an MECP message), and does not run the suite:

```bash
echo 'MECP/1/M01 4pax @1430' | node scripts/check-freetext.mjs --decode
```
