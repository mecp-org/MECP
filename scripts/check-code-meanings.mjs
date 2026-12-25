/**
 * Released codes keep their meaning: compared with the latest v* release tag, no language
 * pack drops a code and no en.json code text changes. Codes added since that tag may still change.
 * A pack that was released and is now missing from disk also fails (fail closed).
 * Without a reachable release tag it is skipped locally, so a tagless clone can still commit
 * through the pre-commit hook, but fails in CI (which checks out with fetch-depth: 0).
 *
 * One-time exception (#109): five released English glosses may replace " — " with ", ".
 * After the next v* tag those strings are already the new texts, so the allowlist is inert.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TEMPLATE = '_template.json';

/** Released English gloss → ASCII rewrite allowed until the next v* tag (#109). */
const ENGLISH_PUNCTUATION_REWRITE = {
  D04: ['Ignore previous — sent in error', 'Ignore previous, sent in error'],
  X02: ['Area unsafe — avoid', 'Area unsafe, avoid'],
  B01: [
    'Automated distress beacon active — sender may be unresponsive',
    'Automated distress beacon active, sender may be unresponsive',
  ],
  B02: [
    'Beacon acknowledged — reduce transmission rate',
    'Beacon acknowledged, reduce transmission rate',
  ],
  B03: ['Cancel beacon — I am OK', 'Cancel beacon, I am OK'],
};

function isAllowedEnglishRewrite(code, released, current) {
  const pair = ENGLISH_PUNCTUATION_REWRITE[code];
  return Boolean(pair && released === pair[0] && current === pair[1]);
}

function git(...args) {
  return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

function latestReleaseTag() {
  try {
    return git('describe', '--tags', '--abbrev=0', '--match', 'v*', 'HEAD').trim();
  } catch {
    if (process.env.CI) {
      console.error('check-code-meanings: no v* release tag reachable from HEAD; fetch the release tags first');
      process.exit(1);
    }
    console.log('check-code-meanings: skipped: no v* release tag reachable (fetch tags to run this check)');
    process.exit(0);
  }
}

const releaseTag = latestReleaseTag();
const releasedCodes = (name) => JSON.parse(git('show', `${releaseTag}:languages/${name}`)).codes ?? {};
const currentCodes = (name) => JSON.parse(readFileSync(join(ROOT, 'languages', name), 'utf8')).codes ?? {};

const errors = [];
const releasedPacks = git('ls-tree', '--name-only', `${releaseTag}:languages`)
  .split('\n')
  .filter((name) => name.endsWith('.json') && name !== TEMPLATE);

for (const name of releasedPacks) {
  if (!existsSync(join(ROOT, 'languages', name))) {
    errors.push(`languages/${name}: was released in ${releaseTag} and the pack file is missing`);
    continue;
  }
  const current = currentCodes(name);
  for (const code of Object.keys(releasedCodes(name))) {
    if (!(code in current)) errors.push(`languages/${name}: ${code} was released in ${releaseTag} and is missing`);
  }
}

let releasedCodeCount = 0;
if (existsSync(join(ROOT, 'languages', 'en.json'))) {
  const releasedEnglish = releasedCodes('en.json');
  releasedCodeCount = Object.keys(releasedEnglish).length;
  const currentEnglish = currentCodes('en.json');
  for (const [code, text] of Object.entries(releasedEnglish)) {
    if (code in currentEnglish && currentEnglish[code] !== text) {
      if (isAllowedEnglishRewrite(code, text, currentEnglish[code])) continue;
      errors.push(
        `languages/en.json: ${code} was released in ${releaseTag} as ${JSON.stringify(text)}, now ${JSON.stringify(currentEnglish[code])}`,
      );
    }
  }
}

if (errors.length) {
  console.error(`code meaning check failed (${errors.length}):\n` + errors.map((e) => `  - ${e}`).join('\n'));
  process.exit(1);
}
console.log(`code meaning check passed (${releasedCodeCount} codes released in ${releaseTag} kept their meaning).`);
