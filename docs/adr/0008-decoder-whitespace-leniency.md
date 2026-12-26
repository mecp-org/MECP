# ADR 0008: Decoder whitespace leniency

**Status:** Accepted
**Date:** 2026-12-26
**Issue:** [#111](https://github.com/mecp-org/MECP/issues/111)

## Context

§6.1 required a single ASCII space between codes and before freetext, and
forbade freetext that begins or ends with a space or tab. §6.6 then collapses
tabs, spaces and the listed Unicode spaces in the remaining freetext. Those
two rules disagreed: `MECP/1/M01 T05  x` decoded as code `M01`, and its
canonical form decoded as codes `M01` and `T05`.

The field failure is worse than the canonical mismatch. A MAYDAY typed or
pasted with a double space, a trailing space, a tab, or a no-break space was
not an MECP message on clients that followed the §6.1 pattern, so it raised
no SOS. Messages are typed under stress, on phones, and copied between apps
that insert no-break spaces.

ADR 0004 requires every decode alias to be listed in the spec. Envelope
whitespace was not split into an encode pattern and a decode pattern.

## Decision

Keep the conforming wire rule strict. Encoders emit a single ASCII space
between codes and before freetext, and emit no trailing whitespace.

Decoders, after the existing trailing line-ending strip, trim trailing §6.6
whitespace and accept a run of §6.6 whitespace as one separator between codes
and before the freetext. §6.6 whitespace is tab, space, U+00A0, U+1680,
U+2000–U+200A, U+202F, U+205F and U+3000. U+FEFF stays outside that set, as
in §6.6. Interior freetext whitespace is unchanged; canonical form still
collapses it.

A code-shaped first freetext token was already a code when separated by one
ASCII space (`MECP/1/M01 I25 closed`). Decode now applies that same greedy
rule when the separator is a longer §6.6 whitespace run.

## Consequences

- A message may become valid, or may gain codes, when a decoder reads it.
  `MECP/0/B01  help` is a beacon MAYDAY. `MECP/0/M01 B01  need help` has
  codes `M01` and `B01`.
- A scoped convention can start decoding when the scoping code was previously
  left in the freetext by extra whitespace, as with `MECP/2/L01 R03  45`.
- Canonical form of a decoded message uses the same codes as that decode.
- Clients that still require one ASCII space will drop messages that this
  rule accepts. That is a client bug against the new decode rule.

## Rejected alternatives

- **Keep strict decode; stop §6.6 from collapsing whitespace around a leading
  code-shaped token.** This leaves `MECP/0/B01  help` unrecognized, and a
  canonical string that still contains a tab or NBSP would not be encoder
  output.
- **Reject any separator other than one ASCII space followed by a
  non-whitespace character.** `MECP/1/M01 T05  x` is valid on current
  clients, and `MECP/0/B01  help` would still raise no SOS.
- **Exactly one space after each code, and allow freetext to start with
  spaces** (MeshCore-Solo). Canonical form still changes meaning:
  `MECP/1/M01  T05 x` would canonicalise to a two-code message, and
  `MECP/2/R03  45` would lose the first-token duration that its canonical
  form has.
