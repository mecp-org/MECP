# ADR 0007: Capability requests and matching replies

**Status:** Accepted
**Date:** 2026-12-25
**Issue:** [#98](https://github.com/mecp-org/MECP/issues/98)

## Context

The shared codebook can say “need help” (`C01` Send rescue) or “services
present” (`X06`), but it cannot name the **capability** being asked for or
coming: police, fire suppression, or ambulance. Jurisdiction and agency
names (Sheriff, State Trooper, RCMP, Guardia Civil) are not worldwide and
were already rejected when issue [#7](https://github.com/mecp-org/MECP/issues/7)
proposed an `E*` org chart.

A request should name the resource, not the agency that might provide it.
The same county sheriff can supply law enforcement or wildfire support; a
civilian sender names which capability is needed. Codes are append-only, so
the request and the matching reply belong in the same append.

## Decision

Append six Coordination / Response codes. English glosses:

| Code | English text |
|------|----------------|
| `C09` | Send police |
| `C10` | Send firefighters |
| `C11` | Send ambulance |
| `R08` | Police coming |
| `R09` | Firefighters coming |
| `R10` | Ambulance coming |

Wording uses **Send** (matching `C01`) and **… coming** (matching `R02`).

- `C10` / `R09` mean fire suppression of any kind. Structure vs wildland
  stays in `T07` plus location. Translators use the local usual word for
  the fire service.
- `C11` / `R10` are one medical-transport ask. Acuity stays in `M*`. There
  is no BLS / ALS split.
- Agency and jurisdiction detail stay in freetext or Private Use `U`
  ([ADR 0006](0006-private-use-and-b04.md)).

Rejected for the shared table:

- US-specific agency names and a Local / Regional / National / Gendarmerie
  hierarchy
- A separate search-and-rescue code (`C01` already covers rescue)
- Mental-health / social-services response (too regional; freetext or `U`)
- Typed **presence** (`X06` stays generic)
- Encoding CAP, FEMA NIMS resource typing, or ISO/TR 22351 on the wire

No new freetext convention. A scoped qualifier can be proposed later if
real traffic shows a repeating pattern.

## Consequences

- Shared codebook grows from 120 to 126 codes; 12 categories unchanged.
- Clients that have not updated show `unknown_code` for the new IDs.
  Existing messages keep their meanings.
- Language packs gain six strings. C10 / R09 translations need the local
  fire-service term and native-speaker review.

## What would violate this

- Putting agency, jurisdiction, or hierarchy names in the shared glosses.
- Splitting fire into structure vs wildland, or ambulance into BLS vs ALS,
  without a superseding ADR.
- Adding typed presence codes that redefine `X06`.
