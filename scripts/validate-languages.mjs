/**
 * Validate language JSON files against the English reference schema.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { languagePackHashes } from './language-pack-hashes.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const LANGUAGES_DIR = join(ROOT, 'languages');
const WEB_UI_DIR = join(ROOT, 'web-ui');
const REFERENCE = 'en.json';
const TEMPLATE = '_template.json';

const CODE_REGEX = /^[A-Z]\d{2}$/;
const VALID_SEVERITIES = ['0', '1', '2', '3'];
const PRINTABLE_ASCII = /^[\x20-\x7E]*$/;

const REQUIRED_STRING_FIELDS = [
  'language',
  'language_name',
  'language_name_en',
  'language_name_latin',
  'flag_emoji',
];

const REQUIRED_OBJECT_FIELDS = [
  'severities',
  'categories',
  'codes',
  'ui',
  'deprecations',
];

function isObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function loadJson(filename) {
  const path = join(LANGUAGES_DIR, filename);
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (err) {
    throw new Error(`${filename}: invalid JSON (${err.message})`);
  }
}

function diffKeys(expected, actual) {
  const expectedSet = new Set(expected);
  const actualSet = new Set(actual);
  return {
    missing: expected.filter((k) => !actualSet.has(k)),
    extra: actual.filter((k) => !expectedSet.has(k)),
  };
}

function validateLanguageFile(filename, data, reference, options) {
  const errors = [];
  const prefix = filename;

  if (!isObject(data)) {
    return [`${prefix}: root value must be a JSON object`];
  }

  for (const field of REQUIRED_STRING_FIELDS) {
    const value = data[field];
    if (typeof value !== 'string' || value.trim() === '') {
      errors.push(`${prefix}: missing or empty string field "${field}"`);
    }
  }

  const direction = data.text_direction;
  if (direction !== 'ltr' && direction !== 'rtl') {
    errors.push(`${prefix}: text_direction must be "ltr" or "rtl"`);
  }

  for (const field of REQUIRED_OBJECT_FIELDS) {
    if (!isObject(data[field])) {
      errors.push(`${prefix}: missing object field "${field}"`);
    }
  }

  if (errors.length > 0) {
    return errors;
  }

  if (options.requireFilenameMatch) {
    const stem = filename.replace(/\.json$/, '');
    if (data.language !== stem) {
      errors.push(
        `${prefix}: language field "${data.language}" must match filename stem "${stem}"`,
      );
    }
  }

  const { missing: missingSev, extra: extraSev } = diffKeys(
    VALID_SEVERITIES,
    Object.keys(data.severities),
  );
  if (missingSev.length) errors.push(`${prefix}: missing severities: ${missingSev.join(', ')}`);
  if (extraSev.length) errors.push(`${prefix}: unexpected severities: ${extraSev.join(', ')}`);

  for (const key of VALID_SEVERITIES) {
    const sev = data.severities[key];
    if (!sev) continue;
    if (typeof sev.local !== 'string' || sev.local.trim() === '') {
      errors.push(`${prefix}: severities.${key}.local must be a non-empty string`);
    }
    if (typeof sev.label !== 'string' || sev.label.trim() === '') {
      errors.push(`${prefix}: severities.${key}.label must be a non-empty string`);
    }
  }

  const expectedCats = Object.keys(reference.categories);
  const { missing: missingCats, extra: extraCats } = diffKeys(
    expectedCats,
    Object.keys(data.categories),
  );
  if (missingCats.length) errors.push(`${prefix}: missing categories: ${missingCats.join(', ')}`);
  if (extraCats.length) errors.push(`${prefix}: unexpected categories: ${extraCats.join(', ')}`);

  for (const key of expectedCats) {
    const cat = data.categories[key];
    if (!cat) continue;
    if (typeof cat.name !== 'string' || cat.name.trim() === '') {
      errors.push(`${prefix}: categories.${key}.name must be a non-empty string`);
    }
    if (typeof cat.icon !== 'string' || cat.icon.trim() === '') {
      errors.push(`${prefix}: categories.${key}.icon must be a non-empty string`);
    } else if (reference.categories[key].icon !== cat.icon) {
      errors.push(`${prefix}: categories.${key}.icon must be "${reference.categories[key].icon}"`);
    }
  }

  const { missing: missingCodes, extra: extraCodes } = diffKeys(
    Object.keys(reference.codes),
    Object.keys(data.codes),
  );
  if (missingCodes.length) {
    errors.push(`${prefix}: missing codes (${missingCodes.length}): ${missingCodes.join(', ')}`);
  }
  if (extraCodes.length) {
    errors.push(`${prefix}: unexpected codes (${extraCodes.length}): ${extraCodes.join(', ')}`);
  }

  for (const [code, text] of Object.entries(data.codes)) {
    if (!CODE_REGEX.test(code)) {
      errors.push(`${prefix}: invalid code key "${code}" (expected ${CODE_REGEX})`);
    }
    if (typeof text !== 'string' || text.trim() === '') {
      errors.push(`${prefix}: codes.${code} must be a non-empty string`);
    }
  }

  // Packs keep codebook UI only (unknown_code). Site/web-tool strings live in web-ui/.
  const packUiKeys = ['unknown_code'];
  const { missing: missingUi, extra: extraUi } = diffKeys(packUiKeys, Object.keys(data.ui));
  if (missingUi.length) {
    errors.push(`${prefix}: missing ui keys (${missingUi.join(', ')})`);
  }
  if (extraUi.length) {
    errors.push(
      `${prefix}: unexpected ui keys (${extraUi.length}) — site/web-tool strings belong in web-ui/: ${extraUi.slice(0, 20).join(', ')}${extraUi.length > 20 ? ', ...' : ''}`,
    );
  }

  for (const [key, text] of Object.entries(data.ui)) {
    if (typeof text !== 'string' || text.trim() === '') {
      errors.push(`${prefix}: ui.${key} must be a non-empty string`);
    }
  }

  for (const [code, note] of Object.entries(data.deprecations)) {
    if (!CODE_REGEX.test(code)) {
      errors.push(`${prefix}: deprecations key "${code}" is not a valid code`);
    }
    if (typeof note !== 'string' || note.trim() === '') {
      errors.push(`${prefix}: deprecations.${code} must be a non-empty string`);
    }
  }

  if (!options.allowTodoPlaceholders) {
    for (const [path, text] of stringLeaves(data)) {
      if (text.includes('TODO:')) errors.push(`${prefix}: ${path} still has a TODO placeholder`);
    }
  }

  return errors;
}

function stringLeaves(value, path = '') {
  if (typeof value === 'string') return [[path, value]];
  if (!isObject(value)) return [];
  return Object.entries(value).flatMap(([k, v]) => stringLeaves(v, path ? `${path}.${k}` : k));
}

/** English codebook display strings; flag_emoji and language names are out of scope. */
function englishDisplayStrings(data) {
  const entries = [];
  if (isObject(data.codes)) {
    for (const [code, text] of Object.entries(data.codes)) {
      entries.push([`codes.${code}`, text]);
    }
  }
  if (isObject(data.severities)) {
    for (const key of VALID_SEVERITIES) {
      const sev = data.severities[key];
      if (!isObject(sev)) continue;
      entries.push([`severities.${key}.local`, sev.local]);
      entries.push([`severities.${key}.label`, sev.label]);
    }
  }
  if (isObject(data.categories)) {
    for (const [key, cat] of Object.entries(data.categories)) {
      if (!isObject(cat)) continue;
      entries.push([`categories.${key}.name`, cat.name]);
    }
  }
  if (isObject(data.ui) && 'unknown_code' in data.ui) {
    entries.push(['ui.unknown_code', data.ui.unknown_code]);
  }
  return entries;
}

function validateEnglishAscii(filename, data) {
  const errors = [];
  for (const [path, text] of englishDisplayStrings(data)) {
    if (typeof text !== 'string') continue;
    if (!PRINTABLE_ASCII.test(text)) {
      errors.push(`${filename}: ${path} must be printable ASCII`);
    }
  }
  return errors;
}

function main() {
  const files = readdirSync(LANGUAGES_DIR)
    .filter((name) => name.endsWith('.json'))
    .sort();

  if (!files.includes(REFERENCE)) {
    console.error(`Missing reference language file: ${REFERENCE}`);
    process.exit(1);
  }

  const reference = loadJson(REFERENCE);
  const allErrors = [];

  allErrors.push(
    ...validateLanguageFile(REFERENCE, reference, reference, {
      requireFilenameMatch: true,
      allowTodoPlaceholders: false,
    }),
  );
  allErrors.push(...validateEnglishAscii(REFERENCE, reference));

  for (const filename of files) {
    if (filename === REFERENCE) continue;
    const data = loadJson(filename);
    const isTemplate = filename === TEMPLATE;
    allErrors.push(
      ...validateLanguageFile(filename, data, reference, {
        requireFilenameMatch: !isTemplate,
        allowTodoPlaceholders: isTemplate,
      }),
    );
    if (!isTemplate && !existsSync(join(WEB_UI_DIR, filename))) {
      allErrors.push(`languages/${filename}: missing matching web-ui/${filename}`);
    }
  }
  if (!existsSync(join(WEB_UI_DIR, REFERENCE))) {
    allErrors.push(`languages/${REFERENCE}: missing matching web-ui/${REFERENCE}`);
  }

  const manifestPath = join(ROOT, 'freetext/manifest.json');
  try {
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    const packs = manifest.languagePacks;
    if (!isObject(packs)) {
      allErrors.push(
        'freetext/manifest.json: languagePacks must be an object of pack filename → SHA-256 hex',
      );
    } else {
      const current = languagePackHashes();
      const expectedNames = Object.keys(packs).sort();
      const currentNames = Object.keys(current).sort();
      if (expectedNames.join('\0') !== currentNames.join('\0')) {
        allErrors.push(
          `freetext/manifest.json languagePacks keys ${JSON.stringify(expectedNames)} !== ${JSON.stringify(currentNames)} (refresh hashes)`,
        );
      }
      for (const name of expectedNames) {
        if (!(name in current)) continue;
        if (packs[name] !== current[name]) {
          allErrors.push(
            `freetext/manifest.json languagePacks[${name}] is stale (got ${current[name]}, refresh hashes)`,
          );
        }
      }
    }
  } catch (err) {
    allErrors.push(`freetext/manifest.json: ${err.message}`);
  }

  if (allErrors.length > 0) {
    console.error(`Language validation failed with ${allErrors.length} error(s):\n`);
    for (const err of allErrors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }

  const languageCount = files.filter((f) => f !== TEMPLATE).length;
  console.log(
    `Validated ${languageCount} language file(s)` +
      (files.includes(TEMPLATE) ? ' and template' : '') +
      ` against ${REFERENCE} (${Object.keys(reference.codes).length} codes, ${Object.keys(reference.ui).length} ui keys).`,
  );
}

main();
