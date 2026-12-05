/**
 * SHA-256 digests of shipped language packs (excludes _template.json).
 * Used by cut-release (manifest + zip) and validate-languages (drift check).
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const LANGUAGES_DIR = join(ROOT, 'languages');
const TEMPLATE = '_template.json';

export function languagePackNames() {
  return readdirSync(LANGUAGES_DIR)
    .filter((name) => name.endsWith('.json') && name !== TEMPLATE)
    .sort();
}

export function languagePackHashes() {
  const hashes = {};
  for (const name of languagePackNames()) {
    const buf = readFileSync(join(LANGUAGES_DIR, name));
    hashes[name] = createHash('sha256').update(buf).digest('hex');
  }
  return hashes;
}

export function languagePackPaths() {
  return languagePackNames().map((name) => join('languages', name));
}
