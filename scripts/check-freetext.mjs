/**
 * Conformance harness for §6.1 freetext patterns.
 * - Validates tests.json against freetext/schema.json (schemaVersion 3)
 * - Asserts manifest.json schemaVersion is an integer equal to schema.json $defs/schemaVersion
 * - Loads decodeOrder and per-convention limits from freetext/patterns.json
 * - Asserts every pattern string in freetext/patterns.json appears verbatim in SPEC.md
 * - Asserts every case has exactly the schemaVersion 3 fields and every expect key names a
 *   convention, so a misspelt key cannot pass as "not decoded"
 * - Decodes every convention in each freetext/tests.json input
 *   with RE2-compatible JS RegExp (no lookaround) and compares the result with expect;
 *   an absent key or a null value means the value is not decoded, and expect: null means
 *   not an MECP message
 * - Checks each case's message (severity, codes, remaining freetext) against the decode of input
 * - Encodes each case's message and expect in §6.6 canonical form and checks it matches canonical;
 *   checks canonical decodes to the same codes and values as the input (GPS may lawfully round per §6.6) and
 *   re-encodes to itself; asserts decodeOrder matches §6.1 rule 5 text
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SPEC = readFileSync(join(ROOT, 'SPEC.md'), 'utf8');
const patterns = JSON.parse(readFileSync(join(ROOT, 'freetext/patterns.json'), 'utf8'));
const tests = JSON.parse(readFileSync(join(ROOT, 'freetext/tests.json'), 'utf8'));
const suiteSchema = JSON.parse(readFileSync(join(ROOT, 'freetext/schema.json'), 'utf8'));

/** §6.1 rule 5 decode order — machine-readable in patterns.json (claimed tokens; later overlaps fail). */
const DECODE_ORDER = patterns.decodeOrder;
if (!Array.isArray(DECODE_ORDER) || DECODE_ORDER.length === 0) {
  throw new Error('freetext/patterns.json must define a non-empty decodeOrder array');
}

/** Boundary class B, read from §6.1 rule 4 so the harness cannot drift from SPEC.md. */
function boundaryClass() {
  const rule = SPEC.split('\n').find((line) => line.startsWith('4. Decoding patterns'));
  if (!rule?.includes(', a space') || !/one of `[^`]+`/.test(rule)) {
    throw new Error('Cannot read the boundary list B from §6.1 rule 4 in SPEC.md; update boundaryClass() to match its wording.');
  }
  const controls = [...rule.slice(0, rule.indexOf(', a space')).matchAll(/`(\\[tnfr])`/g)].map((m) => m[1]);
  const ascii = rule.match(/one of `([^`]+)`/)[1].split(' ').map((c) => c.replace(/[\\[\]^-]/g, '\\$&'));
  const codePoints = [...rule.matchAll(/U\+([0-9A-F]{4})(?:–U\+([0-9A-F]{4}))?/g)].map(([, lo, hi]) =>
    hi ? `\\u${lo}-\\u${hi}` : `\\u${lo}`,
  );
  return `[${controls.join('')} ${ascii.join('')}${codePoints.join('')}]`;
}
const B_CLASS = boundaryClass();
const B_ONE = new RegExp(`^${B_CLASS}$`);
const MESSAGE_RE = new RegExp(patterns.message.decode);

/** §6.6 / §6.1 decode separators: tab, space, and the listed Unicode spaces. */
const DECODE_SPACE_RUN = /[\t \u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]+/;
const TRAILING_DECODE_SPACE = /[\t \u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]+$/;

/** §6.1 decoder preprocessing: remove at most one trailing `\n`, `\r`, or `\r\n`. */
function stripTrailingLineEnding(input) {
  if (input.endsWith('\r\n')) return input.slice(0, -2);
  if (input.endsWith('\n') || input.endsWith('\r')) return input.slice(0, -1);
  return input;
}

/** §6.1 decoder preprocessing: trim trailing §6.6 whitespace after the line-ending strip. */
function trimTrailingDecodeSpace(input) {
  return input.replace(TRAILING_DECODE_SPACE, '');
}

function extractEnvelope(input) {
  const m = trimTrailingDecodeSpace(stripTrailingLineEnding(input)).match(MESSAGE_RE);
  if (!m) return null;
  return { severity: m[1], codes: m[2].split(DECODE_SPACE_RUN), freetext: m[3] ?? '' };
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
 * Find the first decode match that passes validate() and does not overlap claimed.
 * Wrapped as (?:^|B)(pattern)(?:B|$). On validation/overlap failure, resume after the
 * token (full match minus trailing B), per rule 6.
 */
function firstValidMatch(pattern, freetext, validate, claimed) {
  // `d` gives capture indices so Additional Validation can inspect characters
  // before group 1 (e.g. R03 decimal-fraction rejection).
  const re = new RegExp(`(?:^|${B_CLASS})(?:${pattern})(?:${B_CLASS}|$)`, 'd');
  // §6.1 rule 6: to Additional Validation, a claimed character is a space.
  const unclaimed = freetext.split('').map((c, i) => (claimed.has(i) ? ' ' : c)).join('');
  let pos = 0;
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
  let numberStart = pos + m.indices[1][0];
  if (limits.includeLeadingZerosInGuards) {
    while (freetext[numberStart - 1] === '0') numberStart -= 1;
  }
  const number = freetext.slice(numberStart, pos + m.indices[1][1]);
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
function decodeConvention(name, freetext, codes, claimed) {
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
    let best = null;
    spec.decode.forEach((pat, i) => {
      // The bare number (last) is a fallback, used only when no unit-bearing value matches.
      if (best && kinds[i] === 'bare') return;
      const kind = kinds[i];
      const m = firstValidMatch(
        pat,
        freetext,
        (mm, { freetext, pos }) => {
          const minutes = toMinutes(kind, mm);
          if (!(minutes >= limits.minMinutes)) return false;
          const group1Start = pos + mm.indices[1][0];
          if (limits.rejectColonClockMinutes && isColonClockMinutes(freetext, group1Start, mm[1])) {
            return false;
          }
          if (kind === 'bare') {
            // Group 2 present (47.3769), or `.`/`,` used as B before more digits (1.5h).
            if (limits.bareRejectsGroup2 && mm[2] !== undefined) return false;
            const group1End = pos + mm.indices[1][1];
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
      );
      // First by position; on a tie the earlier pattern (already in best) wins.
      if (m && (!best || m.index < best.m.index)) best = { m, kind };
    });
    if (!best) return null;
    return {
      value: { duration: toMinutes(best.kind, best.m) },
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
    value = { pax: Number(m[1]) };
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

function assertPatternsInSpec() {
  const missing = [];
  for (const [name, spec] of Object.entries(patterns)) {
    const list = [];
    if (typeof spec.encode === 'string') list.push(spec.encode);
    if (Array.isArray(spec.encode)) list.push(...spec.encode);
    if (typeof spec.decode === 'string') list.push(spec.decode);
    if (Array.isArray(spec.decode)) list.push(...spec.decode);
    for (const p of list) {
      if (!SPEC.includes(p)) missing.push(`${name}: ${p}`);
    }
  }
  return missing;
}

/** §6.1 rule 5 label → patterns.decodeOrder key. */
const DECODE_ORDER_SPEC_LABELS = {
  'app designator': 'appDesignator',
  'GPS coordinates': 'gps',
  timestamp: 'timestamp',
  'language hint': 'language',
  callsign: 'callsign',
  reference: 'reference',
  'person count': 'pax',
  duration: 'duration',
};

/**
 * Fail closed if patterns.decodeOrder drifts from the §6.1 rule 5 sentence.
 * Only the clause between the colon and the first period is the order list.
 */
function assertDecodeOrderInSpec() {
  const errors = [];
  const rule = SPEC.split('\n').find((line) => line.startsWith('5. Decoders apply conventions in this order:'));
  if (!rule) {
    errors.push('SPEC.md is missing §6.1 rule 5 decode-order sentence');
    return errors;
  }
  const afterColon = rule.slice(rule.indexOf(':') + 1);
  const clause = afterColon.slice(0, afterColon.indexOf('.'));
  if (!clause || afterColon.indexOf('.') < 0) {
    errors.push('§6.1 rule 5 decode-order sentence has no period-terminated order clause');
    return errors;
  }
  const labels = clause.split(',').map((s) => s.trim()).filter(Boolean);
  const mapped = [];
  for (const label of labels) {
    const key = DECODE_ORDER_SPEC_LABELS[label];
    if (!key) {
      errors.push(`§6.1 rule 5 unknown decode-order label: ${JSON.stringify(label)}`);
      continue;
    }
    mapped.push(key);
  }
  if (errors.length) return errors;
  if (mapped.length !== DECODE_ORDER.length || mapped.some((k, i) => k !== DECODE_ORDER[i])) {
    errors.push(
      `patterns.decodeOrder ${JSON.stringify(DECODE_ORDER)} !== SPEC §6.1 rule 5 ${JSON.stringify(mapped)}`,
    );
  }
  return errors;
}

/**
 * Codes and non-GPS conventions must match; GPS on the canonical string must equal §6.6 rounding
 * of the input captures (lossy six-digit half-away-from-zero is lawful).
 */
function sameDecodeAllowingGpsRounding(input, canonicalStr) {
  const fromInput = decodeMessage(input);
  const fromCanon = decodeMessage(canonicalStr);
  if (fromInput === null || fromCanon === null) return fromInput === fromCanon;

  const inputEnv = decodeEnvelope(input);
  const canonEnv = decodeEnvelope(canonicalStr);
  if (!inputEnv || !canonEnv) return false;
  // §6.6 sorts codes; decode keeps message order. Compare the same multiset.
  if (
    inputEnv.severity !== canonEnv.severity ||
    !deepEqual([...inputEnv.codes].sort(), [...canonEnv.codes].sort())
  ) {
    return false;
  }

  const inputRest = { ...fromInput };
  const canonRest = { ...fromCanon };
  delete inputRest.gps;
  delete canonRest.gps;
  if (!deepEqual(inputRest, canonRest)) return false;
  if (!fromInput.gps && !fromCanon.gps) return true;
  if (!fromInput.gps || !fromCanon.gps) return false;

  const decoded = decodeClaims(input);
  const gps = decoded.claims.find((c) => c.name === 'gps');
  if (!gps) return false;
  const m = decoded.env.freetext.slice(gps.lo, gps.hi).match(new RegExp(`^(?:${patterns.gps.decode})`));
  if (!m) return false;
  const rounded = {
    lat: Number(CANONICAL_COORDINATE.format(m[1])),
    lon: Number(CANONICAL_COORDINATE.format(m[2])),
  };
  return deepEqual(fromCanon.gps, rounded);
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

/** JSON with object keys sorted, so key order does not affect comparison. */
function canonical(v) {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (v && typeof v === 'object') {
    return `{${Object.keys(v)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(v);
}

function deepEqual(a, b) {
  return canonical(a) === canonical(b);
}

/** The envelope and each decoded convention in decode order, or null if it is not an MECP message. */
function decodeClaims(input) {
  const env = extractEnvelope(input);
  if (!env) return null;
  const claims = [];
  const claimed = new Set();
  for (const name of DECODE_ORDER) {
    const result = decodeConvention(name, env.freetext, env.codes, claimed);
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
const CANONICAL_COORDINATE = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 6,
  useGrouping: false,
  signDisplay: 'negative',
});

function canonicalDuration(minutes) {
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
      return `${CANONICAL_COORDINATE.format(value.gps.lat)},${CANONICAL_COORDINATE.format(value.gps.lon)}`;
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

function caseFieldErrors() {
  const fields = ['title', 'input', 'expect', 'message', 'canonical'];
  const errors = [];
  for (const [index, testCase] of tests.entries()) {
    const keys = Object.keys(testCase);
    if (keys.length !== fields.length || !fields.every((field) => keys.includes(field))) {
      errors.push(`tests.json[${index}]: fields ${JSON.stringify(keys)}, expected ${JSON.stringify(fields)}`);
    }
    for (const name of Object.keys(testCase.expect ?? {})) {
      if (!DECODE_ORDER.includes(name)) {
        errors.push(`tests.json[${index}]: expect names unknown convention ${JSON.stringify(name)}`);
      }
    }
  }
  return errors;
}

function schemaErrors() {
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  const validateTests = ajv.compile(suiteSchema);
  const errors = [];
  if (!validateTests(tests)) {
    for (const err of validateTests.errors ?? []) {
      errors.push(`tests.json${err.instancePath}: ${err.message}`);
    }
  }
  return errors;
}

function exitWithErrors(errors) {
  console.error(`freetext check failed (${errors.length}):\n` + errors.map((e) => `  - ${e}`).join('\n'));
  process.exit(1);
}

function runSuite() {
  const fieldErrors = [...schemaErrors(), ...caseFieldErrors()];
  if (fieldErrors.length) exitWithErrors(fieldErrors);

  const manifest = JSON.parse(readFileSync(join(ROOT, 'freetext/manifest.json'), 'utf8'));
  const schemaVersion = suiteSchema.$defs.schemaVersion?.const;
  if (!Number.isInteger(schemaVersion)) {
    exitWithErrors([`freetext/schema.json $defs/schemaVersion const is ${JSON.stringify(schemaVersion)}, expected an integer`]);
  }
  if (manifest.schemaVersion !== schemaVersion) {
    exitWithErrors([`freetext/manifest.json schemaVersion is ${JSON.stringify(manifest.schemaVersion)}, but freetext/schema.json is schemaVersion ${schemaVersion}`]);
  }

  const errors = [];
  for (const m of assertPatternsInSpec()) {
    errors.push(`pattern not found verbatim in SPEC.md: ${m}`);
  }
  for (const m of assertDecodeOrderInSpec()) {
    errors.push(m);
  }

  for (const name of DECODE_ORDER) {
    if (!patterns[name] || typeof patterns[name] !== 'object' || Array.isArray(patterns[name])) {
      errors.push(`decodeOrder names unknown convention: ${name}`);
    }
  }
  for (const name of Object.keys(patterns)) {
    if (name === 'message' || name === 'decodeOrder') continue;
    if (!DECODE_ORDER.includes(name)) {
      errors.push(`convention ${name} missing from decodeOrder`);
    }
  }
  if (patterns.duration) {
    const { decode, decodeKinds, limits } = patterns.duration;
    if (!Array.isArray(decodeKinds) || decodeKinds.length !== decode.length) {
      errors.push('duration.decodeKinds must be an array aligned 1:1 with duration.decode');
    }
    if (!limits || !(limits.minMinutes >= 1)) {
      errors.push('duration.limits.minMinutes must be >= 1');
    }
  }

  for (const t of tests) {
    const got = decodeMessage(t.input);
    // "x": null states that x is not decoded, the same as leaving x out.
    const expect = t.expect && Object.fromEntries(Object.entries(t.expect).filter(([, v]) => v !== null));
    if (!deepEqual(got, expect)) {
      errors.push(`${t.title} (${JSON.stringify(t.input)}): expected ${JSON.stringify(t.expect)}, got ${JSON.stringify(got)}`);
    }
  }

  for (const t of tests) {
    const label = `${t.title} (${JSON.stringify(t.input)})`;
    const gotMessage = decodeEnvelope(t.input);
    if (!deepEqual(gotMessage, t.message)) {
      errors.push(`${label}: expected message ${JSON.stringify(t.message)}, got ${JSON.stringify(gotMessage)}`);
    }
    const got = encodeCanonical(t.input);
    if (got !== t.canonical) {
      errors.push(`${label}: expected canonical ${JSON.stringify(t.canonical)}, got ${JSON.stringify(got)}`);
    }
    if (t.message && t.expect) {
      const conventions = Object.fromEntries(Object.entries(t.expect).filter(([, v]) => v !== null));
      // §6.6 GPS rounds from the capture text; use those digit strings so lawful
      // >6-digit inputs still encode to canonical (IEEE expect numbers can disagree).
      const gpsDigits = gpsCaptureStrings(t.input);
      if (gpsDigits && conventions.gps) conventions.gps = gpsDigits;
      const encoded = encodeMessage(t.message, conventions);
      if (encoded !== t.canonical) {
        errors.push(`${label}: message and expect encode to ${JSON.stringify(encoded)}, expected canonical ${JSON.stringify(t.canonical)}`);
      }
    }
    if (t.canonical === null) continue;
    if (!sameDecodeAllowingGpsRounding(t.input, t.canonical)) {
      errors.push(`${label}: canonical ${JSON.stringify(t.canonical)} decodes differently from the input`);
    }
    const again = encodeCanonical(t.canonical);
    if (again !== t.canonical) {
      errors.push(`${label}: canonical ${JSON.stringify(t.canonical)} is not stable, re-encodes to ${JSON.stringify(again)}`);
    }
  }

  if (errors.length) exitWithErrors(errors);
  console.log(
    `freetext check passed (${tests.length} decode, message, and encode/canonical cases, patterns present in SPEC.md).`,
  );
}

const USAGE = 'usage: node scripts/check-freetext.mjs [--decode < messages.txt]';

/**
 * --decode: run the reference decoder on messages from stdin, one per line (blank lines
 * skipped), instead of the suite. Prints one JSON line per message,
 * {"input": ..., "decoded": ..., "message": ...}, where decoded is every convention value
 * (as in tests.json expect) and message is severity, codes, and remaining freetext (as in
 * tests.json message), or null when it is not an MECP message.
 */
function runDecode() {
  const inputs = readFileSync(0, 'utf8')
    .split(/\r?\n/)
    .filter((line) => line.trim() !== '');
  const lines = inputs.map((input) =>
    JSON.stringify({ input, decoded: decodeMessage(input), message: decodeEnvelope(input) }),
  );
  if (lines.length) process.stdout.write(lines.join('\n') + '\n');
}

const args = process.argv.slice(2);
if (args.length === 0) {
  runSuite();
} else if (args.length === 1 && args[0] === '--decode') {
  runDecode();
} else {
  console.error(USAGE);
  process.exitCode = 2;
}
