# Client UX guidelines

**Non-normative.** These are the user-interface patterns that MECP clients have converged on, collected from eight current clients, including those under [Known implementations](../README.md#known-implementations), as of MECP v1.5.0. They are advice, not requirements: [`SPEC.md`](../SPEC.md) defines the wire format, and client behaviour is the client's choice ([ADR 0005](adr/0005-beacon-semantics-vs-client.md)).

## Composing

1. **Open MECP from beside the normal composer**, so it is at hand while the user is already writing a message.
2. **Ask for severity first, then category, then codes.** The severity can set the colour of the rest of the form.
3. **Offer code search as well as browsing by category.** There are 120 codes.
4. **Give each convention its own control:** person count, GPS coordinates, timestamp, callsign. The encoder then places each value in its canonical form (§6.6), and the user never types MECP by hand.
5. **Fill the position from the device's GPS, and let the user edit it.** With no fix, say so and offer to turn GPS on.
6. **Show the exact message before it is sent,** with its size in UTF-8 bytes against the 200-byte limit (§6.1). Where the transport's packet is smaller, show that limit too.
7. **Confirm a MAYDAY before it goes out,** or hand the finished line to the normal composer for the user to send.
8. **Consider a one-button distress action** for untrained users that needs no code choice.

## Displaying a received message

1. **Show the decoded meaning first, one line per part:** severity, each code's text, person count, position, time, then the remaining freetext.
2. **Keep the original message visible, or one tap away,** so a reader can check the decoding and relay the message unchanged.
3. **Decode codes in the reader's language** from the language packs, whatever language the sender used.
4. **Show the remaining freetext as the sender wrote it,** marked as their words. Don't add words around it.
5. **Use one colour per severity,** the same on the message, the alert and any map marker.
6. **Alert on a MAYDAY over whatever is on screen,** naming the severity and the sender.
