# ADR 0009: Encoder freetext must not start a code

**Status:** Accepted
**Date:** 2026-12-31
**Issue:** [#137](https://github.com/mecp-org/MECP/issues/137)

## Context

§6.1 Codes rules 3–5 make decode greedy: the code section continues through
every well-formed `[A-Z][0-9]{2}` token, including IDs that are not in the
codebook. `MECP/0/T01 I75 blocked` is therefore codes `T01` and `I75`, with
freetext `blocked`. ADR 0008 already recorded the same collision for
`MECP/1/M01 I25 closed`.

That decode is required for forward compatibility. An old client must keep a
future shared code, an unallocated `B04`–`B99`, or a Private Use `Uxx`, as a
code rather than folding it into freetext.

The failure is on encode. Structured input `codes: ["T01"]` and freetext
`I75 blocked` currently produces a conforming wire string that every decoder
reads as two codes. Canonical form then sorts those codes. Highway IDs,
apartment numbers and `B52` are the mild cases: receivers show
`ui.unknown_code`. A leading assigned ID is worse: `B01`, `M01` or `D01` in
that position changes beacon, injury or drill meaning.

A composer cannot both keep rule 5 and treat the same token as the first
freetext word. The wire has no unused escape that decoders already honour.

## Decision

Keep greedy decode and rule 5 unchanged. Existing on-wire messages keep
their current decode.

An encoder MUST NOT emit a message whose first token after the code section
matches the decoder's code test: exactly `[A-Z][0-9]{2}`, then end or a
space. That first token is the start of conventions plus remaining freetext.

- `2pax`, GPS, `@0630`, `#tag`, `~CALL`, `45min` and a `U`-scoped designator
  are not codes, so a later `I75` in the remaining prose is ordinary freetext.
- `I75blocked` and `I-75` fail the decoder's code test and remain legal.
- Canonical re-encode of a decoded message stays legal: greedy decode has
  already consumed any leading code-shaped tokens, so remaining freetext
  cannot start with one.

Composers that need a highway ID or similar token in freetext rewrite it
(`I-75`) or place a non-code token first. A client MAY still emit ordinary
prose such as a leading hyphen before `I75 blocked`. That hyphen is freetext,
not a decoder convention.

## Consequences

- Structured encode of `T01` plus freetext `I75 blocked` is refused, rather
  than transmitted as codes `T01` and `I75`.
- Decode of a received `MECP/0/T01 I75 blocked` is unchanged.
- `@mecp/mecp` `encode()` refuses the colliding structured freetext and does
  not rewrite it.
- Clients that still emit that structured freetext are non-conforming
  encoders against this rule.

## Rejected alternatives

- **Treat unknown well-formed tokens as freetext.** This breaks rule 5.
  Future codes and Private Use `Uxx` would not survive old clients as codes.
- **Auto-prefix a leading hyphen and space when freetext starts with a
  code-shaped token.** That silently rewrites the sender's prose and invents a
  client convention.
- **Add a decoder separator.** A new token is a protocol change, and every
  deployed decoder would still read today's messages greedily.
