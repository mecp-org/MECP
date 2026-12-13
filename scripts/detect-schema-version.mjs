/** The manifest.json schemaVersion for the case shape of a parsed freetext/tests.json. */
export function detectSchemaVersion(tests) {
  if (!Array.isArray(tests) || tests.length === 0) {
    throw new Error('freetext/tests.json is empty or not an array');
  }
  const hasTitle = tests.some((t) => typeof t.title === 'string');
  const hasConvention = tests.some((t) => typeof t.convention === 'string');
  if (hasConvention) return 1;
  if (hasTitle) return tests.some((t) => 'canonical' in t) ? 3 : 2;
  throw new Error('freetext/tests.json cases have neither title nor convention');
}
