/**
 * MECP reference decoder and encoder.
 * Non-normative: SPEC.md is authoritative. Anyone may reimplement from the spec.
 * Patterns, decode order, limits, and boundary class B are frozen here so this
 * module runs with no checkout. scripts/check-freetext.mjs asserts they still
 * match SPEC.md and freetext/patterns.json.
 */

export const protocolVersion = '1.6.1';
export const maxMessageBytes = 200;

export const frozenPatterns = {
  "decodeOrder": [
    "appDesignator",
    "gps",
    "timestamp",
    "language",
    "callsign",
    "reference",
    "pax",
    "duration"
  ],
  "message": {
    "encode": "^MECP/([0-3])/([A-Z][0-9]{2}(?: [A-Z][0-9]{2})*)(?: ([^ \\t\\n\\f\\r\\u0085\\u2028\\u2029](?:[^\\n\\f\\r\\u0085\\u2028\\u2029]*[^ \\t\\n\\f\\r\\u0085\\u2028\\u2029])?))?$",
    "decode": "^MECP/([0-3])/([A-Z][0-9]{2}(?:[\\t \\u00A0\\u1680\\u2000-\\u200A\\u202F\\u205F\\u3000]+[A-Z][0-9]{2})*)(?:[\\t \\u00A0\\u1680\\u2000-\\u200A\\u202F\\u205F\\u3000]+([^\\t \\n\\f\\r\\u0085\\u2028\\u2029\\u00A0\\u1680\\u2000-\\u200A\\u202F\\u205F\\u3000](?:[^\\n\\f\\r\\u0085\\u2028\\u2029]*[^\\t \\n\\f\\r\\u0085\\u2028\\u2029\\u00A0\\u1680\\u2000-\\u200A\\u202F\\u205F\\u3000])?))?$"
  },
  "pax": {
    "encode": "([1-9][0-9]*)pax",
    "decode": "0*([1-9][0-9]*) ?[Pp][Aa][Xx]",
    "validate": "pax",
    "limits": {
      "rejectDecimalFraction": true,
      "rejectColonClockMinutes": true,
      "includeLeadingZerosInGuards": true,
      "cap": 2147483647
    }
  },
  "gps": {
    "encode": "(-?(?:0|[1-9][0-9]{0,2})\\.[0-9]{1,6}),(-?(?:0|[1-9][0-9]{0,2})\\.[0-9]{1,6})",
    "decode": "([+-]?[0-9]+\\.[0-9]+), ?([+-]?[0-9]+\\.[0-9]+)",
    "validate": "gps",
    "limits": {
      "lat": { "min": -90, "max": 90 },
      "lon": { "min": -180, "max": 180 }
    }
  },
  "timestamp": {
    "encode": "@((?:[01][0-9]|2[0-3])[0-5][0-9])",
    "decode": "@([01]?[0-9]|2[0-3]):?([0-5][0-9])"
  },
  "language": {
    "encode": "@([a-z]{2,3}(?:-[a-z0-9]{2,8})*)",
    "decode": "@([A-Za-z]{2,3}(?:[-_][A-Za-z0-9]{2,8})*)"
  },
  "callsign": {
    "encode": "~([A-Z0-9]+(?:/[A-Z0-9]+)*)",
    "decode": "~([A-Za-z0-9]+(?:/[A-Za-z0-9]+)*)",
    "validate": "callsign",
    "limits": {
      "maxLength": 12
    }
  },
  "reference": {
    "encode": "#([a-z0-9]+(?:-[a-z0-9]+)*)",
    "decode": "#([A-Za-z0-9_-]+)",
    "validate": "reference",
    "limits": {
      "normalisedMustMatchEncode": true
    }
  },
  "duration": {
    "scope": "R03",
    "encode": [
      "([1-9][0-9]*)min",
      "([1-9][0-9]*)h(?:([0-5]?[0-9])min)?",
      "([1-9][0-9]*)d"
    ],
    "decode": [
      "(?:[Ee][Tt][Aa] ?)?([0-9]+) ?[Hh] ?([0-9]+) ?[Mm][Ii][Nn]",
      "(?:[Ee][Tt][Aa] ?)?([0-9]+) ?[Hh]",
      "(?:[Ee][Tt][Aa] ?)?([0-9]+) ?[Mm][Ii][Nn]",
      "(?:[Ee][Tt][Aa] ?)?([0-9]+) ?[Dd]",
      "^(?:[Ee][Tt][Aa] ?)?([0-9]+)([.,][0-9]+)?"
    ],
    "decodeKinds": ["hm", "h", "min", "d", "bare"],
    "limits": {
      "minMinutes": 1,
      "capMinutes": 2147483647,
      "rejectDecimalFraction": true,
      "rejectColonClockMinutes": true,
      "bareRejectsGroup2": true,
      "bareRejectsDecimalBoundary": true,
      "bareRejectsColonMinutes": true
    }
  },
  "appDesignator": {
    "scopeCategory": "U",
    "encode": "([a-z][a-z0-9-]{0,31})",
    "decode": "^([a-z][a-z0-9-]{0,31})",
    "limits": {
      "mustStartAtIndex0": true
    }
  }
};

/** Frozen §6.1 rule 4 boundary class, as a RegExp character-class source. */
export const frozenBoundaryClass =
  `[\\t\\n\\f\\r ,.;:!?'"()\\[\\]{}\\u00A0\\u1680\\u2000-\\u200A\\u202F\\u205F\\u3000\\u060C\\u061B\\u061F\\u06D4\\u00AB\\u00BB\\u2013\\u2014\\u2018-\\u201D\\u2026\\u3001\\u3002\\u300C-\\u300F\\u3010\\u3011\\uFF01\\uFF08\\uFF09\\uFF0C\\uFF0E\\uFF1A\\uFF1B\\uFF1F]`;

const patterns = frozenPatterns;
const DECODE_ORDER = patterns.decodeOrder;
const B_CLASS = frozenBoundaryClass;
const B_ONE = new RegExp(`^${B_CLASS}$`);

const FORBIDDEN_BREAK = /[\n\f\r\u0085\u2028\u2029]/;
const FORBIDDEN_ENCODE = /[\n\f\r\u0085\u2028\u2029\uFEFF]/;
const CODE_RE = /^[A-Z][0-9]{2}$/;

function isDecodeSpace(ch) {
  return (
    ch === '\t' ||
    ch === ' ' ||
    ch === '\u00A0' ||
    ch === '\u1680' ||
    (ch >= '\u2000' && ch <= '\u200A') ||
    ch === '\u202F' ||
    ch === '\u205F' ||
    ch === '\u3000'
  );
}

function stripTrailingLineEnding(input) {
  if (input.endsWith('\r\n')) return input.slice(0, -2);
  if (input.endsWith('\n') || input.endsWith('\r')) return input.slice(0, -1);
  return input;
}

function trimTrailingDecodeSpace(input) {
  let end = input.length;
  while (end > 0 && isDecodeSpace(input[end - 1])) end -= 1;
  return input.slice(0, end);
}

function trimDecodeSpace(input) {
  let start = 0;
  while (start < input.length && isDecodeSpace(input[start])) start += 1;
  return trimTrailingDecodeSpace(input.slice(start));
}

function isCodeAt(text, index) {
  return index + 3 <= text.length && CODE_RE.test(text.slice(index, index + 3));
}

/** §6.1 Codes rule 6: first token after the encoder's intended codes, or '' if none. */
function firstTokenAfterCodes(text, severity, codes) {
  const prefix = `MECP/${severity}/${[...codes].sort().join(' ')}`;
  if (text === prefix) return '';
  if (!text.startsWith(`${prefix} `)) return '';
  const rest = text.slice(prefix.length + 1);
  const space = rest.indexOf(' ');
  return space === -1 ? rest : rest.slice(0, space);
}

/**
 * §6.1 envelope, parsed with a loop so a long oversize decode cannot overflow
 * the stack the way a nested-repetition regex can.
 */
function extractEnvelope(input) {
  if (typeof input !== 'string') return null;
  const text = trimTrailingDecodeSpace(stripTrailingLineEnding(input));
  if (!text || FORBIDDEN_BREAK.test(text)) return null;
  if (text.length < 10 || text.slice(0, 5) !== 'MECP/' || text[6] !== '/') return null;
  const severity = text[5];
  if (severity < '0' || severity > '3') return null;

  let i = 7;
  if (!isCodeAt(text, i)) return null;
  const codes = [text.slice(i, i + 3)];
  i += 3;

  while (i < text.length) {
    const wsStart = i;
    while (i < text.length && isDecodeSpace(text[i])) i += 1;
    if (i === wsStart) return null;
    if (isCodeAt(text, i) && (i + 3 === text.length || isDecodeSpace(text[i + 3]))) {
      codes.push(text.slice(i, i + 3));
      i += 3;
      continue;
    }
    const freetext = text.slice(i);
    if (!freetext) return { severity, codes, freetext: '' };
    const first = freetext[0];
    const last = freetext[freetext.length - 1];
    if (isDecodeSpace(first) || isDecodeSpace(last)) return null;
    return { severity, codes, freetext };
  }
  return { severity, codes, freetext: '' };
}

/** Token extent: match minus one-code-point boundary on each side (rule 7). */
function tokenSpan(m, absIndex) {
  const full = m[0];
  let lo = absIndex;
  let hi = absIndex + full.length;
  if (full.length > 0 && B_ONE.test(full[0])) lo += 1;
  if (hi > lo && B_ONE.test(full[full.length - 1])) hi -= 1;
  return [lo, hi];
}

function overlapsClaimed(lo, hi, claimed) {
  for (let i = lo; i < hi; i++) {
    if (claimed.has(i)) return true;
  }
  return false;
}

function claimRange(claimed, lo, hi) {
  for (let i = lo; i < hi; i++) claimed.add(i);
}

/**
 * [start, end) of group 1 in the string m matched. Replaces the regex `d` flag, which needs
 * Chrome 90+. Valid only while group 1 is the first place its text occurs in the match:
 * true of the pax and duration patterns, where only B, `ETA ` and leading zeros precede it.
 */
function group1Span(m) {
  const start = m.index + m[0].indexOf(m[1]);
  return [start, start + m[1].length];
}

/**
 * Find the first decode match that passes validate() and does not overlap claimed.
 * Wrapped as (?:^|B)(pattern)(?:B|$). On validation/overlap failure, resume after the
 * token (full match minus trailing B), per rule 6.
 * startPos is an index into the original freetext; matching and claims stay on that string.
 */
function firstValidMatch(pattern, freetext, validate, claimed, startPos = 0) {
  const re = new RegExp(`(?:^|${B_CLASS})(?:${pattern})(?:${B_CLASS}|$)`);
  // §6.1 rule 6: to Additional Validation, a claimed character is a space.
  const unclaimed = freetext.split('').map((c, i) => (claimed.has(i) ? ' ' : c)).join('');
  let pos = startPos;
  while (pos <= freetext.length) {
    const slice = freetext.slice(pos);
    const m = slice.match(re);
    if (!m) return null;

    const abs = pos + m.index;
    const full = m[0];
    const usedRightB = B_ONE.test(full[full.length - 1]);
    const [lo, hi] = tokenSpan(m, abs);
    const resume = Math.max(abs + full.length - (usedRightB ? 1 : 0), abs + 1);

    if (overlapsClaimed(lo, hi, claimed)) {
      pos = resume;
      continue;
    }
    if (validate && !validate(m, { freetext: unclaimed, pos })) {
      pos = resume;
      continue;
    }
    m.index = abs;
    m.tokenLo = lo;
    m.tokenHi = hi;
    return m;
  }
  return null;
}

/** True when group 1 is the fractional part of a decimal (digit + .|, before it). */
function isDecimalFraction(freetext, group1Start) {
  const before = freetext[group1Start - 1];
  const before2 = freetext[group1Start - 2];
  return (before === '.' || before === ',') && before2 >= '0' && before2 <= '9';
}

/**
 * True when group 1 is the minute field of an `H:MM` / `@H:MM` clock
 * (with or without `@`; covers glued forms where timestamp cannot claim).
 */
function isColonClockMinutes(freetext, group1Start, digits) {
  if (freetext[group1Start - 1] !== ':') return false;
  if (!/^[0-5][0-9]$/.test(digits)) return false;
  // Hour immediately before the colon; `@` is optional.
  return /(?:^|[^0-9])([01]?[0-9]|2[0-3])$/.test(freetext.slice(0, group1Start - 1));
}

function validateGps(m) {
  const { lat, lon } = patterns.gps.limits;
  const latN = Number(m[1]);
  const lonN = Number(m[2]);
  return (
    Number.isFinite(latN) &&
    Number.isFinite(lonN) &&
    latN >= lat.min &&
    latN <= lat.max &&
    lonN >= lon.min &&
    lonN <= lon.max
  );
}

function validatePax(m, { freetext, pos }) {
  const limits = patterns.pax.limits;
  // The guards apply to the whole number: the decode pattern's `0*` sits outside group 1.
  const [group1Start, group1End] = group1Span(m);
  let numberStart = pos + group1Start;
  if (limits.includeLeadingZerosInGuards) {
    while (freetext[numberStart - 1] === '0') numberStart -= 1;
  }
  const number = freetext.slice(numberStart, pos + group1End);
  if (limits.rejectDecimalFraction && isDecimalFraction(freetext, numberStart)) return false;
  if (limits.rejectColonClockMinutes && isColonClockMinutes(freetext, numberStart, number)) return false;
  return true;
}

function validateCallsign(m) {
  return m[1].length <= patterns.callsign.limits.maxLength;
}

/** After Identity normalisation the tag must match the §6.1 encode alphabet. */
function validateReference(m) {
  if (!patterns.reference.limits.normalisedMustMatchEncode) return true;
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(normaliseReference(m[1]));
}

function toMinutes(kind, m) {
  const a = Number(m[1]);
  const b = m[2] !== undefined ? Number(m[2]) : 0;
  switch (kind) {
    case 'hm':
      return a * 60 + b;
    case 'h':
      return a * 60;
    case 'min':
    case 'bare':
      return a;
    case 'd':
      return a * 1440;
    default:
      return NaN;
  }
}

function scopeApplies(spec, codes) {
  if (spec.scopeCategory) {
    return codes.some((c) => c[0] === spec.scopeCategory && /^[A-Z][0-9]{2}$/.test(c));
  }
  if (spec.scope) return codes.includes(spec.scope);
  return true;
}

/** @returns {{ value: object, lo: number, hi: number } | null} */
function decodeConvention(name, freetext, codes, claimed, priorClaims = []) {
  const spec = patterns[name];
  if (!spec) throw new Error(`unknown convention ${name}`);
  if (!scopeApplies(spec, codes)) return null;

  if (name === 'appDesignator') {
    // First freetext token only (Additional Validation: match index 0).
    const m = firstValidMatch(spec.decode, freetext, null, claimed);
    if (!m || (spec.limits?.mustStartAtIndex0 && m.index !== 0)) return null;
    return { value: { appDesignator: m[1] }, lo: m.tokenLo, hi: m.tokenHi };
  }

  if (name === 'duration') {
    const kinds = spec.decodeKinds;
    const limits = spec.limits;
    if (!Array.isArray(kinds) || kinds.length !== spec.decode.length) {
      throw new Error('duration.decodeKinds must align 1:1 with duration.decode');
    }
    const designator = priorClaims.find((c) => c.name === 'appDesignator');
    // After a claimed designator, patterns 1–4 start at the end of that token.
    const unitSearchFrom = designator ? designator.hi : 0;
    let best = null;
    spec.decode.forEach((pat, i) => {
      // The bare number (last) is a fallback, used only when no unit-bearing value matches.
      if (best && kinds[i] === 'bare') return;
      const kind = kinds[i];
      const searchFrom = kind === 'bare' ? 0 : unitSearchFrom;
      const m = firstValidMatch(
        pat,
        freetext,
        (mm, { freetext, pos }) => {
          const minutes = toMinutes(kind, mm);
          if (!(minutes >= limits.minMinutes)) return false;
          const [group1Start, group1End] = group1Span(mm).map((i) => pos + i);
          if (limits.rejectColonClockMinutes && isColonClockMinutes(freetext, group1Start, mm[1])) {
            return false;
          }
          if (kind === 'bare') {
            // Group 2 present (47.3769), or `.`/`,` used as B before more digits (1.5h).
            if (limits.bareRejectsGroup2 && mm[2] !== undefined) return false;
            const sep = freetext[group1End];
            const next = freetext[group1End + 1];
            if (
              limits.bareRejectsDecimalBoundary &&
              (sep === '.' || sep === ',') &&
              next >= '0' &&
              next <= '9'
            ) {
              return false;
            }
            // Clock-shaped `H:MM` without `@` is not a bare ETA (`R03 14:30`).
            // Only the next two characters need form a minute value; further digits
            // do not revive the match (`R03 14:300` also fails).
            if (limits.bareRejectsColonMinutes && sep === ':' && /^[0-5][0-9]/.test(freetext.slice(group1End + 1))) {
              return false;
            }
            // Overlap with an earlier person-count claim is handled by rule 5 claiming.
            return true;
          }
          // Patterns 1–4: reject a number that is only the fractional part of a decimal.
          if (limits.rejectDecimalFraction && isDecimalFraction(freetext, group1Start)) return false;
          return true;
        },
        claimed,
        searchFrom,
      );
      // First by position; on a tie the earlier pattern (already in best) wins.
      if (m && (!best || m.index < best.m.index)) best = { m, kind };
    });
    if (!best) return null;
    return {
      value: { duration: Math.min(toMinutes(best.kind, best.m), limits.capMinutes) },
      lo: best.m.tokenLo,
      hi: best.m.tokenHi,
    };
  }

  const validate =
    spec.validate === 'gps'
      ? validateGps
      : spec.validate === 'callsign'
        ? validateCallsign
        : spec.validate === 'reference'
          ? validateReference
          : spec.validate === 'pax'
            ? validatePax
            : null;
  const m = firstValidMatch(spec.decode, freetext, validate, claimed);
  if (!m) return null;
  let value;
  if (name === 'timestamp') {
    value = { timestamp: `${String(Number(m[1])).padStart(2, '0')}:${m[2]}` };
  } else if (name === 'pax') {
    value = { pax: Math.min(Number(m[1]), spec.limits.cap) };
  } else if (name === 'gps') {
    value = { gps: { lat: Number(m[1]), lon: Number(m[2]) } };
  } else if (name === 'language') {
    value = { language: m[1].toLowerCase().replace(/_/g, '-') };
  } else if (name === 'callsign') {
    value = { callsign: m[1].toUpperCase() };
  } else if (name === 'reference') {
    value = { reference: normaliseReference(m[1]) };
  } else {
    return null;
  }
  return { value, lo: m.tokenLo, hi: m.tokenHi };
}

/** The envelope and each decoded convention in decode order, or null if it is not an MECP message. */
function decodeClaims(input) {
  const env = extractEnvelope(input);
  if (!env) return null;
  const claims = [];
  const claimed = new Set();
  for (const name of DECODE_ORDER) {
    const result = decodeConvention(name, env.freetext, env.codes, claimed, claims);
    if (!result) continue;
    claims.push({ name, ...result });
    claimRange(claimed, result.lo, result.hi);
  }
  return { env, claims, claimed };
}

/** Every convention value a decoder extracts from a message, or null if it is not an MECP message. */
function decodeMessage(input) {
  const decoded = decodeClaims(input);
  if (!decoded) return null;
  return Object.assign({}, ...decoded.claims.map((c) => c.value));
}

/** GPS digit strings from the input claim, for §6.6 formatting (same as encodeCanonical). */
function gpsCaptureStrings(input) {
  const decoded = decodeClaims(input);
  const gps = decoded?.claims.find((c) => c.name === 'gps');
  if (!gps) return null;
  const m = decoded.env.freetext.slice(gps.lo, gps.hi).match(new RegExp(`^(?:${patterns.gps.decode})`));
  if (!m) return null;
  return { lat: m[1], lon: m[2] };
}

/** §6.6 rule 3: whitespace that collapses to one space in the remaining freetext (U+FEFF is not collapsed). */
const CANONICAL_SPACE_RUN = /[\t \u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]+/g;

/** Severity, codes in message order, and the §6.6 rule 3 remaining freetext; null if it is not an MECP message. */
function decodeEnvelope(input) {
  const decoded = decodeClaims(input);
  if (!decoded) return null;
  const { env, claimed } = decoded;
  // claimed holds UTF-16 indices, so split by code unit, not code point.
  const freetext = env.freetext
    .split('')
    .filter((_, i) => !claimed.has(i))
    .join('')
    .replace(CANONICAL_SPACE_RUN, ' ')
    .replace(/^ | $/g, '');
  return { severity: Number(env.severity), codes: env.codes, freetext };
}

/**
 * §6.6 GPS coordinate form: 6 fractional digits, half away from zero (Intl default).
 * Encode from expect numbers passes the number through; canonicalize-from-input passes the
 * digit string as written (digits past a number's precision can change the rounding).
 */
const COORDINATE_FORMAT = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 6,
  useGrouping: false,
});

/** Drops the sign of a value that rounds to zero, as `signDisplay: 'negative'` would (Chrome 106+). */
function canonicalCoordinate(value) {
  const text = COORDINATE_FORMAT.format(value);
  return text === '-0.0' ? '0.0' : text;
}

/** §6.6 duration form of a whole number of minutes, 1 to the §6.1 rule 10 cap: `90` → `1h30min`. Returns null otherwise. */
export function canonicalDuration(minutes) {
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > patterns.duration.limits.capMinutes) return null;
  if (minutes % 1440 === 0) return `${minutes / 1440}d`;
  if (minutes % 60 === 0) return `${minutes / 60}h`;
  if (minutes > 60) return `${Math.floor(minutes / 60)}h${minutes % 60}min`;
  return `${minutes}min`;
}

/** §6.6 table: one decoded convention value in canonical form. */
function canonicalConvention(name, value) {
  switch (name) {
    case 'appDesignator':
      return value.appDesignator;
    case 'gps':
      return `${canonicalCoordinate(value.gps.lat)},${canonicalCoordinate(value.gps.lon)}`;
    case 'timestamp':
      return `@${value.timestamp.replace(':', '')}`;
    case 'language':
      return `@${value.language}`;
    case 'callsign':
      return `~${value.callsign}`;
    case 'reference':
      return `#${value.reference}`;
    case 'pax':
      return `${value.pax}pax`;
    case 'duration':
      return canonicalDuration(value.duration);
    default:
      throw new Error(`no canonical form for ${name}`);
  }
}

/** §6.1 reference identity: case-insensitive, each run of `_` and `-` is one `-`. */
function normaliseReference(tag) {
  return tag.toLowerCase().replace(/[_-]+/g, '-');
}

/** §6.6 canonical form of a decoded message: its envelope and its convention values. */
function encodeMessage(message, conventions) {
  const decoded = DECODE_ORDER.filter((name) => conventions[name] != null);
  return [
    `MECP/${message.severity}/${[...message.codes].sort().join(' ')}`,
    ...decoded.map((name) => canonicalConvention(name, { [name]: conventions[name] })),
    ...(message.freetext ? [message.freetext] : []),
  ].join(' ');
}

/** §6.6 canonical form of a message, or null if it is not an MECP message. */
function encodeCanonical(input) {
  const decoded = decodeClaims(input);
  if (!decoded) return null;
  const conventions = decodeMessage(input);
  const gps = decoded.claims.find((c) => c.name === 'gps');
  if (gps) {
    // Round the coordinates as written: digits past a number's precision can change the rounding.
    const m = decoded.env.freetext.slice(gps.lo, gps.hi).match(new RegExp(`^(?:${patterns.gps.decode})`));
    conventions.gps = { lat: m[1], lon: m[2] };
  }
  return encodeMessage(decodeEnvelope(input), conventions);
}


function remainderAsReceived(freetext, claimed) {
  return freetext
    .split('')
    .filter((_, i) => !claimed.has(i))
    .join('');
}

function conventionsFromClaims(claims) {
  return Object.assign({}, ...claims.map((c) => c.value));
}

function normalizedLine(env) {
  return `MECP/${env.severity}/${env.codes.join(' ')}${env.freetext ? ` ${env.freetext}` : ''}`;
}

/** Decode a wire string. Returns null when it is not an MECP message. */
export function decode(input) {
  const decoded = decodeClaims(input);
  if (!decoded) return null;
  const { env, claims, claimed } = decoded;
  const conventions = conventionsFromClaims(claims);
  const message = decodeEnvelope(input);
  return {
    raw: input,
    normalized: normalizedLine(env),
    canonical: encodeCanonical(input),
    severity: message.severity,
    codes: message.codes,
    conventions,
    message,
    remainder: remainderAsReceived(env.freetext, claimed),
    claims: claims.map((c) => ({
      name: c.name,
      start: c.lo,
      end: c.hi,
      value: Object.values(c.value)[0],
    })),
    freetext: env.freetext,
  };
}

export function canonical(input) {
  return encodeCanonical(input);
}

export function utf8Bytes(text) {
  return new TextEncoder().encode(String(text)).length;
}

function fail(error, extra = {}) {
  return { ok: false, error, ...extra };
}

function timestampToWire(value) {
  const raw = String(value).trim().replace(/^@/, '');
  if (/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/.test(raw)) return raw;
  if (/^(?:[01][0-9]|2[0-3])[0-5][0-9]$/.test(raw)) return `${raw.slice(0, 2)}:${raw.slice(2)}`;
  return null;
}

/**
 * Compose a canonical message from structured fields.
 * Remaining freetext is the caller's prose after conventions have been pulled out.
 * Refuses non-conforming output, freetext whose first token after the codes would
 * be a code, and any string over `limit` bytes (default 200).
 * Callers must transmit `text` only when `ok` is true.
 */
export function encode(fields = {}, limit = maxMessageBytes) {
  if (fields == null || typeof fields !== 'object') return fail('Fields must be an object.');
  const severity = Number(fields.severity);
  if (![0, 1, 2, 3].includes(severity)) return fail('Severity must be 0, 1, 2, or 3.');
  const codes = Array.isArray(fields.codes) ? fields.codes.map(String) : [];
  if (!codes.length) return fail('Pick at least one code.');
  if (codes.some((c) => !CODE_RE.test(c))) return fail('Each code must be a capital letter and two digits.');

  const conventions = {};
  if (fields.appDesignator != null && fields.appDesignator !== '') {
    const designator = String(fields.appDesignator);
    if (!scopeApplies(patterns.appDesignator, codes)) return fail('An app designator needs a U code.');
    if (!/^[a-z][a-z0-9-]{0,31}$/.test(designator)) {
      return fail('App designator must be a lowercase letter, then letters, digits, or hyphens.');
    }
    conventions.appDesignator = designator;
  }
  if (fields.gps != null) {
    const lat = Number(fields.gps.lat);
    const lon = Number(fields.gps.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      return fail('GPS coordinates are out of range.');
    }
    conventions.gps = { lat, lon };
  }
  if (fields.timestamp != null && fields.timestamp !== '') {
    const timestamp = timestampToWire(fields.timestamp);
    if (!timestamp) return fail('Timestamp must be HH:MM or HHMM.');
    conventions.timestamp = timestamp;
  }
  if (fields.language != null && fields.language !== '') {
    const language = String(fields.language).trim().replace(/^@/, '').toLowerCase().replace(/_/g, '-');
    if (!/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/.test(language)) return fail('Language hint is not a valid tag.');
    conventions.language = language;
  }
  if (fields.callsign != null && fields.callsign !== '') {
    const callsign = String(fields.callsign).trim().replace(/^~/, '').toUpperCase();
    if (callsign.length > 12 || !/^[A-Z0-9]+(?:\/[A-Z0-9]+)*$/.test(callsign)) {
      return fail('Callsign is not valid.');
    }
    conventions.callsign = callsign;
  }
  if (fields.reference != null && fields.reference !== '') {
    const reference = normaliseReference(String(fields.reference).trim().replace(/^#/, ''));
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(reference)) return fail('Reference is not valid.');
    conventions.reference = reference;
  }
  if (fields.pax != null && fields.pax !== '') {
    const pax = Number(fields.pax);
    if (!Number.isInteger(pax) || pax < 1 || pax > patterns.pax.limits.cap) {
      return fail(`Person count must be a whole number from 1 to ${patterns.pax.limits.cap}.`);
    }
    conventions.pax = pax;
  }
  if (fields.duration != null && fields.duration !== '') {
    const duration = Number(fields.duration);
    if (!codes.includes('R03')) return fail('A duration needs the R03 code.');
    if (!Number.isInteger(duration) || duration < 1 || duration > patterns.duration.limits.capMinutes) {
      return fail(`Duration must be a whole number of minutes from 1 to ${patterns.duration.limits.capMinutes}.`);
    }
    conventions.duration = duration;
  }

  const freetext = trimDecodeSpace(fields.freetext == null ? '' : String(fields.freetext));
  if (FORBIDDEN_ENCODE.test(freetext)) return fail('Freetext must not contain a line break or a byte-order mark.');
  if (freetext.includes('\t')) return fail('Freetext must not contain a tab.');

  const text = encodeMessage({ severity, codes, freetext }, conventions);
  const postCode = firstTokenAfterCodes(text, severity, codes);
  if (CODE_RE.test(postCode)) {
    return fail(`Freetext must not start with the code-shaped token ${postCode}.`);
  }
  if (FORBIDDEN_ENCODE.test(text)) return fail('Encoder produced a non-conforming message.');
  if (!new RegExp(patterns.message.encode).test(text)) return fail('Encoder produced a non-conforming message.');
  const bytes = utf8Bytes(text);
  if (!Number.isInteger(limit) || limit < 1) return fail('Byte limit must be a positive integer.');
  if (bytes > limit) {
    return fail(`Message is ${bytes} bytes, exceeds ${limit} byte limit.`, { text, bytes });
  }
  return { ok: true, text, bytes };
}

export {
  decodeClaims,
  decodeMessage,
  decodeEnvelope,
  encodeMessage,
  encodeCanonical,
  gpsCaptureStrings,
};
