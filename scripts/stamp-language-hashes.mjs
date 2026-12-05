/** Refresh freetext/manifest.json languagePacks SHA-256 digests from languages/. */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { languagePackHashes } from './language-pack-hashes.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const path = join(ROOT, 'freetext/manifest.json');
const manifest = JSON.parse(readFileSync(path, 'utf8'));
manifest.languagePacks = languagePackHashes();
writeFileSync(path, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`Stamped ${Object.keys(manifest.languagePacks).length} languagePacks digests into freetext/manifest.json`);
