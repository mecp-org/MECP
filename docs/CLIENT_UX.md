# Client UX guidelines

**Non-normative.** These are recommended practices for composing and displaying MECP, drawn from a survey of eight clients as of MECP v1.5.0: mesh-client, TAK bridge, MeshCore One, Meshcore-Solo, wadamesh, REM, MeshCore Companion and SV8TTL LoRa Dash. No client follows all of them, and some only decode. Later protocol rules in these guidelines follow the current spec. [`SPEC.md`](../SPEC.md) defines the wire format; the interface is the client's choice.

## Composing

1. **Open MECP from beside the normal composer**, so it is at hand while the user is already writing a message.
2. **Ask for severity first, then category, then codes.** The severity can set the colour of the rest of the form.
3. **Offer code search as well as browsing by category.**
4. **Give each freetext convention its own control,** emitting its encoding pattern (§6.1). Canonical order (§6.6) is optional ([ADR 0004](adr/0004-encode-decode-split.md)). Keep a way to inspect, type or paste the wire string.
5. **Fill the position from the device's GPS, and let the user edit it.** With no fix, say so and offer to turn GPS on.
6. **Show the exact message before it is sent,** with its size in UTF-8 bytes against the encoder limit (§6.1). Where the transport's packet is smaller, show that limit too.
7. **Confirm a MAYDAY before it goes out,** or hand the finished line to the normal composer for the user to send.
8. **Consider a one-button distress action** for untrained users that needs no code choice.
9. **Do not let remaining prose start the post-code section with a code-shaped token.** Decode is greedy (§6.1 Codes rules 3–5), so `I75` after `T01` becomes a second code. Rewrite it (`I-75`) or put a non-code token first, such as `2pax`.

## Displaying a received message

1. **Show the decoded meaning first, one line per part.** Show an unknown code as a code, with `ui.unknown_code` (§6.1 Codes, rule 5).
2. **Show the timestamp as sent,** in the sender's local time (§6.1 Timestamp).
3. **Keep the original message visible, or one tap away,** so a reader can check the decoding and relay the message unchanged.
4. **Decode codes in the reader's language** from the language packs, whatever language the sender used.
5. **Show the remaining freetext as the sender wrote it,** marked as their words. Don't add words around it.
6. **Use the §6.1 severity colours**, the same on the message, the alert and any map marker.
7. **Show a drill (`D01`) or test (`D02`) as such,** and don't raise a live emergency alert for it.
8. **Alert on a MAYDAY over whatever is on screen,** naming the severity and the sender. Whether URGENT also interrupts is the client's choice.
