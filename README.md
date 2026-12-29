# MECP — Mesh Emergency Communication Protocol

**Cross-language emergency communication for LoRa mesh networks.**

MECP is a structured text encoding that lets people who share no common spoken language exchange meaningful information over bandwidth-constrained radio links. It works like a multilingual phrasebook that happens to be machine-parseable.

A user in Scotland composes a message by tapping through a menu in English. The client generates a compact ASCII string like `MECP/0/M01 M07 P05 2pax 56.68,-5.02`. That string travels over LoRa mesh radio. A recipient in Slovakia sees each code rendered in Slovak. No internet. No translation API. Just a lookup table shipped with the app.

This repository is the **protocol home**: message format, code table, official language packs, and the JavaScript **reference** decoder. Current version and releases are on [Releases](https://github.com/mecp-org/MECP/releases); the normative wire format is [`SPEC.md`](SPEC.md). The codec is optional for clients.

## Quick Start

**Decode a message:**
```
MECP/0/M01 M07 P05 2pax 48.6520,20.1305
```
= MAYDAY: Injury, Fracture/immobile, 2 people, at GPS 48.6520, 20.1305

See [Known implementations](#known-implementations) for clients that compose and decode MECP. The JavaScript reference decoder lives in [`packages/mecp`](packages/mecp) (`@mecp/mecp`); pin [`freetext/tests.json`](freetext/tests.json) from a release tag to prove a decoder follows the spec.

## Message Format

```
MECP/<severity>/<codes> [freetext]
```

| Severity | Label | Meaning |
|----------|-------|---------|
| 0 | MAYDAY | Life-threatening, immediate response |
| 1 | URGENT | Serious, hours matter |
| 2 | SAFETY | Hazard advisory |
| 3 | ROUTINE | Non-emergency |

## Code Categories

| Cat | Name | Example |
|-----|------|---------|
| M | Medical | M01 Injury, M07 Fracture |
| T | Terrain/Infrastructure | T04 Flooding, T07 Fire |
| W | Weather | W01 Storm approaching |
| S | Supplies | S01 Need water |
| P | Position/Movement | P05 At GPS coordinates |
| C | Coordination | C01 Send rescue, C09 Send police |
| R | Response | R01 Acknowledged, R08 Police coming |
| D | Drill/Test | D01 This is a drill |
| L | Life/Leisure | L01 Beer, L04 Summit reached |
| X | Threat/Security | X01 Dangerous person nearby |
| H | Have/Offer Resources | H03 Have medical supplies |
| B | Beacon | B01 Distress beacon active |
| U | Private Use | U01–U99 app-local (no shared MECP meaning) |

See `languages/en.json` for the complete shared code table, or [`SPEC.md`](SPEC.md) for protocol detail. Letter `U` is Private Use ([ADR 0006](docs/adr/0006-private-use-and-b04.md)): not in the language packs; first freetext token is the app designator.

## Examples

```
MECP/0/M01 M07 P05 2pax 48.6520,20.1305   Emergency: injury + fracture, 2 people, GPS
MECP/2/T04 T01 P02 Poprad                   Warning: flooding, road blocked, evacuating
MECP/3/L01 L06 running late                  Social: beer, running late
MECP/0/D01 M01 M07 P05 2pax 48.65,20.13     Drill: realistic practice, no real response
MECP/2/H03 H07 P05 5pax 48.65,20.13         Offering: medical supplies + shelter for 5
MECP/0/B01 M01 P05 48.65,20.13 @1430        Beacon: automated distress signal with GPS
MECP/2/B02 R01                               Beacon acknowledged
MECP/2/B03                                   Cancel beacon, I am OK
MECP/2/U04 rem #site-a                       Private Use: app designator rem
MECP/0/X03 X02 C09 38.8976,-77.03650         MAYDAY: gunfire heard, avoid, send police, GPS
MECP/1/R08 C08 #basecamp                     URGENT: police coming, rendezvous at basecamp
```

## Why This Exists

LoRa mesh networks are growing across Europe. Communities operate nationally — Slovakia runs MeshCore, Scotland runs Meshtastic, German groups run both. These networks carry only plain text (about 230 bytes per message). There is no translation layer and no standardized vocabulary.

The failure scenario: a traveller with a mesh device in a foreign country during a crisis. Mobile networks are down. No internet. No common language. The radio link exists but is useless.

Maritime radio solved this decades ago with GMDSS. MECP is the mesh equivalent.

## Why Social Codes?

Emergency-only protocols fail because nobody learns them until the emergency. GMDSS works because sailors use it daily. MECP includes social codes (`L01` Beer, `L04` Summit reached) so people learn the interface through daily use. When someone needs `MECP/0/M07 P05 48.6520,20.1305`, their thumbs already know the path.

## Supported Languages (21)

Czech, Dutch, English, Farsi, French, German, Italian, Japanese, Norwegian, Polish, Portuguese, Russian, Serbian (Cyrillic), Simplified Chinese, Slovak, Spanish, Swedish, Traditional Chinese, Turkish, Ukrainian, Greek

## Known implementations

For recommended interface practice, see [Client UX guidelines](docs/CLIENT_UX.md).

- **MeshCore Companion** — [edleeman17/meshcore-companion](https://github.com/edleeman17/meshcore-companion): self-hosted web app (PWA) and bridge for a MeshCore companion radio that decodes MECP into severity-coloured cards, composes MECP from a form with a one-packet byte check, and pushes MAYDAY/URGENT alerts; passes the MECP v1.5.0 decode and canonical vectors.
- **mesh-client** — [Colorado-Mesh/mesh-client](https://github.com/Colorado-Mesh/mesh-client): cross-platform Electron desktop client for Meshtastic, MeshCore, and Reticulum with MECP compose, decode, and incident handling.
- **TAK bridge** — [Colorado-Mesh/meshcore-tak-bridge](https://github.com/Colorado-Mesh/meshcore-tak-bridge): Android bridge from a MeshCore companion radio to ATAK that surfaces inbound MECP messages in English and as severity-coloured map markers.
- **REM** — [FreeTAKTeam/reticulum_mobile_emergency_management](https://github.com/FreeTAKTeam/reticulum_mobile_emergency_management): Android situational-awareness app for Reticulum mesh that uses MECP for events, household status, and cross-language field messaging.
- **SV8TTL LoRa Dash** — [Antonis512/SV8TTL-LoRa-Dash](https://github.com/Antonis512/SV8TTL-LoRa-Dash): Android app for MeshCore and Meshtastic that composes MECP from a chat form, shows received messages as severity-coloured cards in any of the 21 MECP languages, and maps messages with a position as priority-coloured triangles (also sent to ATAK on Meshtastic).
- **Wadamesh** — [wadamesh.com/apps.html#mecp](https://www.wadamesh.com/apps.html#mecp): on-device MeshCore store app that composes and decodes MECP emergency messages on the radio itself.
- **mecp-app** — [mecp-org/mecp-app](https://github.com/mecp-org/mecp-app): historical Expo/React Native Meshtastic client, offline web PWA, and TypeScript `@mecp/engine`. Not actively maintained; built against pre-release spec items and not compliant with the current spec.
- **MeshCore Solo** — [MarekZegare4/MeshCore-Solo](https://github.com/MarekZegare4/MeshCore-Solo): companion firmware with standalone on-device UI. Automatically decodes MECP messages and comes with SOS beacon tool using MECP.

## Protocol version

See [Releases](https://github.com/mecp-org/MECP/releases) for the current protocol version. **Watch or subscribe to Releases** (GitHub → Watch → Custom → Releases) so you get notified when the protocol, language packs, or conformance suite change. Clients claim adherence by that version string (also the matching git tag, GitHub Release, and `version` field in `package.json`). The normative wire format lives in [`SPEC.md`](SPEC.md). Prefer citations of the form `MECP v{semver} §{section}` (e.g. `MECP v1.5.0 §6.1 rule 4`); older `S6…` / unversioned `§6…` refer to the same clauses at the cited release tag. Design rationale lives in [MECP_Comprehensive_Brief.md](MECP_Comprehensive_Brief.md).

### Freetext conformance for implementers

Pin the §6.1 decode suite from a **release tag** (or the `freetext-conformance-vX.Y.Z.zip` asset on that release), not floating `main`. See [`freetext/README.md`](freetext/README.md) for the case shape and a CI sketch. When MECP adds discrepancy pins, bump your pin to the new tag so unknown clients pick up the cases in their own CI. `@mecp/mecp` is an optional client dependency at the same version as the protocol release; it is not required to claim conformance.

## Project Structure

```
languages/                   Codebook packs (codes + ui.unknown_code), one JSON per language
web-ui/                      Site and web-tool UI strings (separate from client codebook sync)
freetext/                    §6.1 patterns, decode cases, manifest (pin by release tag)
packages/mecp/               Non-normative JavaScript reference decoder and encoder
SPEC.md                      Normative wire format (§6)
MECP_Comprehensive_Brief.md  Protocol narrative and design rationale
docs/EXTENDING.md            How to extend the standard
docs/CLIENT_UX.md            Non-normative client UX guidelines
docs/adr/                    Architecture decision records
scripts/                     Validators + cut-release (run by `npm run validate` / Actions)
```

Clients: see [Known implementations](#known-implementations).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). The highest-impact contribution is adding a verified language translation. To change the protocol, see [`docs/EXTENDING.md`](docs/EXTENDING.md).

## Licenses

| Component | License |
|-----------|---------|
| Protocol specification | CC0 1.0 (public domain) |
| Language files | CC BY 4.0 |
| JavaScript reference codec (`packages/mecp`) | [MIT](LICENSE-CODEC) |
| Original implementation (snapshot) | [MIT](LICENSE-ORIGINAL-APP-MIT) (Xiang Wong; scoped) |
| Combined mecp-app (unmaintained) | [GPLv3](https://github.com/mecp-org/mecp-app) |

The protocol is free forever. Anyone may implement MECP without restriction. Xiang Wong's [original implementation code](LICENSE-ORIGINAL-APP-MIT) is also offered under MIT at the specified historical snapshot. The combined [mecp-app](https://github.com/mecp-org/mecp-app) tree remains GPLv3; MIT permission for later contributions has not yet been established.
