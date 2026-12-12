/**
 * Validate web-ui/*.json (site + web-tool strings) against web-ui/en.json.
 * Language packs keep only codebook UI (unknown_code); everything else lives here.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const WEB_UI_DIR = join(ROOT, 'web-ui');
const LANGUAGES_DIR = join(ROOT, 'languages');
const REFERENCE = 'en.json';
const TEMPLATE = '_template.json';

function isObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function loadJson(filename) {
  return JSON.parse(readFileSync(join(WEB_UI_DIR, filename), 'utf8'));
}

function diffKeys(expected, actual) {
  const actualSet = new Set(actual);
  const expectedSet = new Set(expected);
  return {
    missing: expected.filter((k) => !actualSet.has(k)),
    extra: actual.filter((k) => !expectedSet.has(k)),
  };
}

function validateFile(filename, data, reference, { allowTodoPlaceholders, requireFilenameMatch }) {
  const errors = [];
  const prefix = `web-ui/${filename}`;
  if (!isObject(data)) return [`${prefix}: root must be a JSON object`];
  if (typeof data.language !== 'string' || !data.language.trim()) {
    errors.push(`${prefix}: language must be a non-empty string`);
  } else if (requireFilenameMatch) {
    const stem = filename.replace(/\.json$/, '');
    if (data.language !== stem) {
      errors.push(
        `${prefix}: language field "${data.language}" must match filename stem "${stem}"`,
      );
    }
  }
  if (requireFilenameMatch) {
    const packPath = join(LANGUAGES_DIR, filename);
    if (!existsSync(packPath)) {
      errors.push(`${prefix}: missing matching languages/${filename}`);
    } else {
      try {
        const pack = JSON.parse(readFileSync(packPath, 'utf8'));
        const stem = filename.replace(/\.json$/, '');
        if (typeof pack.language === 'string' && pack.language !== stem) {
          errors.push(
            `${prefix}: languages/${filename} language field "${pack.language}" must match stem "${stem}"`,
          );
        }
      } catch (err) {
        errors.push(`${prefix}: languages/${filename}: ${err.message}`);
      }
    }
  }
  if (!isObject(data.ui)) {
    errors.push(`${prefix}: ui must be an object`);
    return errors;
  }
  if (Object.prototype.hasOwnProperty.call(data.ui, 'unknown_code')) {
    errors.push(`${prefix}: ui.unknown_code belongs in languages/, not web-ui/`);
  }
  const { missing, extra } = diffKeys(Object.keys(reference.ui), Object.keys(data.ui));
  if (missing.length) {
    errors.push(
      `${prefix}: missing ui keys (${missing.length}): ${missing.slice(0, 20).join(', ')}${missing.length > 20 ? ', ...' : ''}`,
    );
  }
  if (extra.length) {
    errors.push(
      `${prefix}: unexpected ui keys (${extra.length}): ${extra.slice(0, 20).join(', ')}${extra.length > 20 ? ', ...' : ''}`,
    );
  }
  for (const [key, text] of Object.entries(data.ui)) {
    if (typeof text !== 'string' || text.trim() === '') {
      errors.push(`${prefix}: ui.${key} must be a non-empty string`);
    } else if (!allowTodoPlaceholders && text.includes('TODO')) {
      errors.push(`${prefix}: ui.${key} still contains TODO`);
    }
  }
  return errors;
}

function main() {
  const files = readdirSync(WEB_UI_DIR)
    .filter((f) => f.endsWith('.json'))
    .sort();
  if (!files.includes(REFERENCE)) {
    console.error(`Missing reference web-ui file: ${REFERENCE}`);
    process.exit(1);
  }
  const reference = loadJson(REFERENCE);
  const errors = [];
  errors.push(
    ...validateFile(REFERENCE, reference, reference, {
      allowTodoPlaceholders: false,
      requireFilenameMatch: true,
    }),
  );
  for (const filename of files) {
    if (filename === REFERENCE) continue;
    const isTemplate = filename === TEMPLATE;
    errors.push(
      ...validateFile(filename, loadJson(filename), reference, {
        allowTodoPlaceholders: isTemplate,
        requireFilenameMatch: !isTemplate,
      }),
    );
  }
  if (errors.length) {
    console.error(`web-ui validation failed with ${errors.length} error(s):\n`);
    for (const err of errors) console.error(`  - ${err}`);
    process.exit(1);
  }
  const count = files.filter((f) => f !== TEMPLATE).length;
  console.log(
    `Validated ${count} web-ui file(s)` +
      (files.includes(TEMPLATE) ? ' and template' : '') +
      ` against ${REFERENCE} (${Object.keys(reference.ui).length} ui keys).`,
  );
}

main();
