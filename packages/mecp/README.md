# @mecp/mecp

Non-normative reference decoder and encoder for [MECP](https://github.com/mecp-org/MECP).

The wire format in [`SPEC.md`](https://github.com/mecp-org/MECP/blob/main/SPEC.md) is authoritative. Anyone may reimplement MECP from the spec alone. This package is one implementation, kept in the spec repository so it cannot lag the protocol. If this code and the spec disagree, the spec wins.

`protocolVersion` is the MECP release this build implements. The npm version is the same string.

## Install

```bash
npm install @mecp/mecp@X.Y.Z
```

Use the version that matches the protocol release you claim. Cut release publishes that version as `latest`. Do not depend on `@mecp/mecp@0.0.0` or `@mecp/mecp@0.0.1`; those placeholders have no codec.

## Use

```js
import { decode, encode, protocolVersion } from '@mecp/mecp';

const decoded = decode('MECP/0/M01 M07 P05 2pax 48.6520,20.1305');
decoded?.conventions.pax; // 2
decoded?.remainder; // remaining freetext as received, claimed tokens removed

const composed = encode({
  severity: 0,
  codes: ['M01', 'P05'],
  pax: 2,
  gps: { lat: 48.652, lon: 20.1305 },
});
if (composed.ok) {
  // transmit composed.text only when ok is true
}
```

`decode` returns `null` when the input is not an MECP message. A successful result includes `raw`, `normalized`, `canonical`, claim spans, and remaining freetext.

`encode` writes §6.6 canonical form. It removes §6.6 whitespace from both ends of `freetext`. It refuses a non-conforming string and any string over 200 UTF-8 bytes. It also refuses structured input whose first token after the codes would be a code, such as `freetext: "I75 blocked"` after `T01`; rewrite that token (`I-75`) or put a non-code token first.

`canonicalDuration(minutes)` gives the §6.6 form of a duration, for showing a decoded `conventions.duration`: `canonicalDuration(90)` is `1h30min`. It returns `null` unless `minutes` is a whole number from 1 to 2147483647.

## Copy into an app with no bundler

Install or download a pinned version at build time. Copy one file and serve that copy. Do not load this package from a CDN at runtime.

```text
node_modules/@mecp/mecp/mecp.js
```

```html
<script type="module">
  import { decode } from './mecp.js';
</script>
```

The `exports` path `./mecp.js` stays the same from release to release.

## Conformance

Pin `freetext/tests.json` from the matching MECP release tag and run every case. This package is optional. The suite is how a decoder proves it follows the spec.

## License

MIT. The protocol specification is CC0. Language packs are not part of this package.
