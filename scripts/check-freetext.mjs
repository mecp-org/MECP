/**
 * Conformance harness for §6.1 freetext patterns.
 * - Validates tests.json against freetext/schema.json (schemaVersion 3)
 * - Asserts manifest.json schemaVersion is an integer equal to schema.json $defs/schemaVersion
 * - Loads decodeOrder and per-convention limits from freetext/patterns.json
 * - Asserts every pattern string in freetext/patterns.json appears verbatim in SPEC.md
 * - Asserts the reference codec's frozen patterns and boundary class still match
 *   freetext/patterns.json and §6.1 rule 4 in SPEC.md
 * - Asserts every case has exactly the schemaVersion 3 fields and every expect key names a
 *   convention, so a misspelt key cannot pass as "not decoded"
 * - Decodes every convention in each freetext/tests.json input with the reference codec
 *   and compares the result with expect; an absent key or a null value means the value is
 *   not decoded, and expect: null means not an MECP message
 * - Checks each case's message (severity, codes, remaining freetext) against the decode of input
 * - Encodes each case's message and expect in §6.6 canonical form and checks it matches canonical;
 *   checks canonical decodes to the same codes and values as the input (GPS may lawfully round per §6.6) and
 *   re-encodes to itself; asserts decodeOrder matches §6.1 rule 5 text
 * - Checks canonicalDuration against each decoded duration token, and that it returns null
 *   unless minutes is a whole number from 1 to duration.limits.capMinutes
 * - Checks that encode() refuses structured freetext whose first token after the codes
 *   would be a code, and still emits the legal rewrite and non-code-prefix forms
 * - Checks that encode() refuses an app designator without a U code
 * - Checks that encode() trims §6.6 whitespace from both ends of the freetext
 * - When require(esm) is enabled, checks that require('@mecp/mecp') loads the same module
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import {
  canonical,
  canonicalDuration,
  decode,
  decodeEnvelope,
  decodeMessage,
  encode,
  encodeCanonical,
  encodeMessage,
  frozenBoundaryClass,
  frozenPatterns,
  gpsCaptureStrings,
  protocolVersion,
} from '../packages/mecp/mecp.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SPEC = readFileSync(join(ROOT, 'SPEC.md'), 'utf8');
const patterns = JSON.parse(readFileSync(join(ROOT, 'freetext/patterns.json'), 'utf8'));
const tests = JSON.parse(readFileSync(join(ROOT, 'freetext/tests.json'), 'utf8'));
const suiteSchema = JSON.parse(readFileSync(join(ROOT, 'freetext/schema.json'), 'utf8'));
const rootPackage = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const codecPackage = JSON.parse(readFileSync(join(ROOT, 'packages/mecp/package.json'), 'utf8'));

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

  const gpsDigits = gpsCaptureStrings(input);
  if (!gpsDigits) return false;
  const rounded = {
    lat: Number(CANONICAL_COORDINATE.format(gpsDigits.lat)),
    lon: Number(CANONICAL_COORDINATE.format(gpsDigits.lon)),
  };
  return deepEqual(fromCanon.gps, rounded);
}

const CANONICAL_COORDINATE = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 6,
  useGrouping: false,
  signDisplay: 'negative',
});

/** JSON with object keys sorted, so key order does not affect comparison. */
function canonicalJson(v) {
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(',')}]`;
  if (v && typeof v === 'object') {
    return `{${Object.keys(v)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonicalJson(v[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(v);
}

function deepEqual(a, b) {
  return canonicalJson(a) === canonicalJson(b);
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
  for (const minutes of [0, -1, 1.5, NaN, null, '90', patterns.duration?.limits?.capMinutes + 1, 1e25]) {
    const got = canonicalDuration(minutes);
    if (got !== null) {
      const shown = Number.isNaN(minutes) ? 'NaN' : JSON.stringify(minutes);
      errors.push(`canonicalDuration(${shown}) is ${JSON.stringify(got)}, expected null`);
    }
  }
  if (process.features.require_module) {
    try {
      if (createRequire(import.meta.url)('@mecp/mecp').decode !== decode) {
        errors.push("require('@mecp/mecp') does not load packages/mecp/mecp.js");
      }
    } catch (error) {
      errors.push(`require('@mecp/mecp') throws: ${error.message}`);
    }
  }
  if (!deepEqual(frozenPatterns, patterns)) {
    errors.push('packages/mecp frozenPatterns !== freetext/patterns.json');
  }
  if (frozenBoundaryClass !== boundaryClass()) {
    errors.push('packages/mecp frozenBoundaryClass !== SPEC.md §6.1 rule 4 boundary class');
  }
  if (protocolVersion !== rootPackage.version || codecPackage.version !== rootPackage.version) {
    errors.push(
      `codec protocolVersion ${protocolVersion} / packages/mecp ${codecPackage.version} !== package.json ${rootPackage.version}`,
    );
  }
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
    let got;
    try {
      got = decodeMessage(t.input);
    } catch (err) {
      errors.push(`${t.title} (${JSON.stringify(t.input)}): decode threw ${err}`);
      continue;
    }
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
    if (canonical(t.input) !== t.canonical) {
      errors.push(`${label}: canonical() !== encodeCanonical()`);
    }
    const decoded = decode(t.input);
    if (t.canonical === null) {
      if (decoded !== null) errors.push(`${label}: decode() succeeded for a non-MECP input`);
      continue;
    }
    if (!decoded || decoded.canonical !== t.canonical) {
      errors.push(`${label}: decode().canonical ${JSON.stringify(decoded?.canonical)} !== ${JSON.stringify(t.canonical)}`);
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
    if (t.expect?.duration != null && !t.canonical.split(' ').includes(canonicalDuration(t.expect.duration))) {
      errors.push(`${label}: canonicalDuration(${t.expect.duration}) is not a token of canonical ${JSON.stringify(t.canonical)}`);
    }
    if (!sameDecodeAllowingGpsRounding(t.input, t.canonical)) {
      errors.push(`${label}: canonical ${JSON.stringify(t.canonical)} decodes differently from the input`);
    }
    const again = encodeCanonical(t.canonical);
    if (again !== t.canonical) {
      errors.push(`${label}: canonical ${JSON.stringify(t.canonical)} is not stable, re-encodes to ${JSON.stringify(again)}`);
    }
  }

  const encodeCases = [
    { fields: { severity: 0, codes: ['T01'], freetext: 'I75 blocked' }, ok: false, token: 'I75' },
    { fields: { severity: 0, codes: ['M01'], freetext: 'B52' }, ok: false, token: 'B52' },
    { fields: { severity: 0, codes: ['T01'], freetext: 'M25 blocked' }, ok: false, token: 'M25' },
    { fields: { severity: 0, codes: ['T01'], freetext: 'B01 blocked' }, ok: false, token: 'B01' },
    { fields: { severity: 0, codes: ['T01'], freetext: 'I-75 blocked' }, ok: true, text: 'MECP/0/T01 I-75 blocked' },
    { fields: { severity: 0, codes: ['T01'], freetext: 'blocked I75' }, ok: true, text: 'MECP/0/T01 blocked I75' },
    { fields: { severity: 0, codes: ['T01'], freetext: 'I75blocked' }, ok: true, text: 'MECP/0/T01 I75blocked' },
    {
      fields: { severity: 0, codes: ['T01'], pax: 2, freetext: 'I75 blocked' },
      ok: true,
      text: 'MECP/0/T01 2pax I75 blocked',
    },
    { fields: { severity: 0, codes: ['A00'], appDesignator: 'a' }, ok: false, token: 'U code' },
    { fields: { severity: 0, codes: ['U04'], appDesignator: 'a' }, ok: true, text: 'MECP/0/U04 a' },
    { fields: { severity: 0, codes: ['A00'], freetext: ' help ' }, ok: true, text: 'MECP/0/A00 help' },
    { fields: { severity: 0, codes: ['A00'], freetext: '\u00a0help\t' }, ok: true, text: 'MECP/0/A00 help' },
    { fields: { severity: 0, codes: ['A00'], freetext: ' ' }, ok: true, text: 'MECP/0/A00' },
    { fields: { severity: 0, codes: ['A00'], freetext: 'a\tb' }, ok: false, token: 'tab' },
  ];
  for (const t of encodeCases) {
    const got = encode(t.fields);
    const label = `encode ${JSON.stringify(t.fields)}`;
    if (t.ok) {
      if (!got.ok || got.text !== t.text) {
        errors.push(`${label}: expected ${JSON.stringify(t.text)}, got ${JSON.stringify(got)}`);
      }
    } else if (got.ok || !String(got.error ?? '').includes(t.token)) {
      errors.push(`${label}: expected refusal naming ${t.token}, got ${JSON.stringify(got)}`);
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
