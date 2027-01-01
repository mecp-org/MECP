/**
 * Cut a protocol release: bump versions, stamp the freetext suite, build the
 * conformance zip. Intended for .github/workflows/cut-release.yml; does not
 * commit, tag, or create the GitHub Release (the workflow does that).
 *
 * Usage: node scripts/cut-release.mjs <semver> [--zip-only]
 *
 * `--zip-only` rebuilds the conformance zip from the current tree without
 * bumping versions, folding the changelog, or restamping the manifest (resume
 * after a partial cut when the tag already exists).
 *
 * If Unreleased (or an already-folded section for this version) contains
 * **Meaning change:** (or **Meaning change to a field already in use:**) list
 * bullets, patch-only bumps are refused — cut a minor or major so
 * protocolVersion signals the decode change. The stamped manifest sets
 * meaningChanges so implementer sync scripts can stop on those releases.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, unlinkSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { languagePackHashes, languagePackPaths } from './language-pack-hashes.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SEMVER = /^([0-9]+)\.([0-9]+)\.([0-9]+)(?:-[0-9A-Za-z.-]+)?$/;

const args = process.argv.slice(2);
const zipOnly = args.includes('--zip-only');
const version = args.find((a) => a !== '--zip-only');
if (!version || !SEMVER.test(version) || args.some((a) => a !== version && a !== '--zip-only')) {
  console.error('Usage: node scripts/cut-release.mjs <semver> [--zip-only]');
  process.exit(1);
}

function read(rel) {
  return readFileSync(join(ROOT, rel), 'utf8');
}

function write(rel, text) {
  writeFileSync(join(ROOT, rel), text);
}

function bumpPackageJson(ver) {
  const pkgPath = join(ROOT, 'package.json');
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
  pkg.version = ver;
  writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`);
}

function bumpPackageLock(ver) {
  const lockPath = join(ROOT, 'package-lock.json');
  const lock = JSON.parse(readFileSync(lockPath, 'utf8'));
  lock.version = ver;
  if (lock.packages?.['']) lock.packages[''].version = ver;
  if (lock.packages?.['packages/mecp']) lock.packages['packages/mecp'].version = ver;
  writeFileSync(lockPath, `${JSON.stringify(lock, null, 2)}\n`);
}

function bumpCodec(ver) {
  const pkgRel = 'packages/mecp/package.json';
  const pkg = JSON.parse(read(pkgRel));
  pkg.version = ver;
  write(pkgRel, `${JSON.stringify(pkg, null, 2)}\n`);

  const jsRel = 'packages/mecp/mecp.js';
  const js = read(jsRel);
  const next = js.replace(
    /export const protocolVersion = '[^']+';/,
    `export const protocolVersion = '${ver}';`,
  );
  if (next === js && !js.includes(`export const protocolVersion = '${ver}';`)) {
    throw new Error('Could not bump protocolVersion in packages/mecp/mecp.js');
  }
  write(jsRel, next);

  const rootVersion = JSON.parse(read('package.json')).version;
  const codecVersion = JSON.parse(read(pkgRel)).version;
  if (codecVersion !== rootVersion || codecVersion !== ver) {
    throw new Error(
      `packages/mecp version ${codecVersion} must match package.json ${rootVersion} and cut version ${ver}`,
    );
  }
  if (!read(jsRel).includes(`export const protocolVersion = '${ver}';`)) {
    throw new Error(`packages/mecp protocolVersion must match cut version ${ver}`);
  }
}

function bumpVersionLine(rel, ver, label) {
  const text = read(rel);
  const next = text.replace(/^\*\*Version:\*\* .+$/m, `**Version:** ${ver}`);
  if (next === text) throw new Error(`Could not find **Version:** line in ${label}`);
  write(rel, next);
}

function bumpBrief(ver) {
  bumpVersionLine('MECP_Comprehensive_Brief.md', ver, 'the brief');
  bumpVersionLine('SPEC.md', ver, 'SPEC.md');
}

function stampReleaseStatus(rel, ver, label) {
  const text = read(rel);
  const next = text.replace(/^\*\*Status:\*\* .+$/m, `**Status:** Released \`v${ver}\`.`);
  if (next === text) throw new Error(`Could not find **Status:** line in ${label}`);
  write(rel, next);
}

function stampFreetextReadme(ver) {
  const rel = 'freetext/README.md';
  const tag = `v${ver}`;
  let text = read(rel);
  const replacements = [
    [/The latest released tag is \*\*v[^*]+\*\*\./, `The latest released tag is **${tag}**.`],
    [/Pin `v[^`]+` or `freetext-conformance-v[^`]+\.zip`/, `Pin \`${tag}\` or \`freetext-conformance-${tag}.zip\``],
    [/^VER=v[^\s]+/m, `VER=${tag}`],
  ];
  for (const [pattern, replacement] of replacements) {
    if (!pattern.test(text)) {
      throw new Error(`Could not stamp ${rel} with ${tag}: missing ${pattern}`);
    }
    text = text.replace(pattern, replacement);
  }
  // The cap caveat is true only while that rule is unreleased on main.
  text = text.replace(
    /\nThis tree on `main` documents an unreleased pax\/duration cap of 2147483647\. Those cap notes and cases ship in the next cut\. A \*\*v[^*]+\*\* pin does not include them\.\n/,
    '\n',
  );
  if (text.includes('unreleased pax/duration cap')) {
    throw new Error(`Could not remove the unreleased cap caveat from ${rel}`);
  }
  write(rel, text);
}

/**
 * True when release notes include a decode/protocol meaning-change list bullet
 * (`- **Meaning change:**` or `- **Meaning change to a field already in use:**`).
 * Mid-line mentions (e.g. docs quoting the marker) do not count.
 */
function changelogHasMeaningChanges(body) {
  return /^[ \t]*-[ \t]+\*\*Meaning change(?: to a field already in use)?:\*\*/m.test(body);
}

function parseSemver(ver) {
  const m = ver.match(SEMVER);
  if (!m) throw new Error(`Invalid semver: ${ver}`);
  return { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]) };
}

/** Patch-only bumps must not ship decode meaning changes (use a minor or major). */
function assertSemverFitsMeaningChanges(fromVer, toVer, meaningChanges) {
  if (!meaningChanges) return;
  const from = parseSemver(fromVer);
  const to = parseSemver(toVer);
  const patchOnly = to.major === from.major && to.minor === from.minor && to.patch > from.patch;
  if (patchOnly) {
    throw new Error(
      `Unreleased has **Meaning change:** entries; ${fromVer} → ${toVer} is a patch-only bump. ` +
        `Cut a minor or major (e.g. ${from.major}.${from.minor + 1}.0) so protocolVersion signals the decode change.`,
    );
  }
}

/** Body that will ship for `ver`: already-folded section, else current Unreleased. */
function releaseNotesBody(ver) {
  const text = read('CHANGELOG.md');
  const esc = ver.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const foldedRe = new RegExp(
    `^## \\[${esc}\\][^\\n]*\\n([\\s\\S]*?)(?=\\n---\\n|\\n## \\[)`,
    'm',
  );
  const folded = text.match(foldedRe);
  if (folded) {
    const body = folded[1].trim();
    if (!body) throw new Error(`## [${ver}] is empty — nothing to ship`);
    return body;
  }
  const unreleased = text.match(/^## \[Unreleased\]\n([\s\S]*?)\n---\n+/m);
  if (!unreleased) throw new Error('Could not find ## [Unreleased] section in CHANGELOG.md');
  const body = unreleased[1].trim();
  if (!body) throw new Error('## [Unreleased] is empty — nothing to ship');
  return body;
}

function foldChangelog(ver) {
  const rel = 'CHANGELOG.md';
  const text = read(rel);
  // Resume after a partial cut: version already folded — just rebuild release notes.
  const esc = ver.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Do not use `$` here: with /m it matches end-of-line and would capture an empty body.
  const foldedRe = new RegExp(
    `^## \\[${esc}\\][^\\n]*\\n([\\s\\S]*?)(?=\\n---\\n|\\n## \\[)`,
    'm',
  );
  const folded = text.match(foldedRe);
  if (folded) {
    const body = folded[1].trim();
    if (!body) throw new Error(`## [${ver}] is empty — nothing to ship`);
    write('.release-notes.md', `${body}\n`);
    return;
  }
  // Consume Unreleased through its trailing --- so we do not double the rule.
  const unreleasedRe = /^## \[Unreleased\]\n([\s\S]*?)\n---\n+/m;
  const m = text.match(unreleasedRe);
  if (!m) throw new Error('Could not find ## [Unreleased] section in CHANGELOG.md');
  const body = m[1].trim();
  if (!body) throw new Error('## [Unreleased] is empty — nothing to ship');

  const today = new Date().toISOString().slice(0, 10);
  const replacement =
    `## [Unreleased]\n\n---\n\n## [${ver}] - ${today}\n\n${body}\n\n---\n\n`;
  // Use a function so `$&`, `$1`, `$$`, etc. in the body are inserted literally.
  write(rel, text.replace(unreleasedRe, () => replacement));
  // For gh release --notes-file (not committed).
  write('.release-notes.md', `${body}\n`);
}

function stampManifest(ver, schemaVersion, meaningChanges) {
  const rel = 'freetext/manifest.json';
  const packs = languagePackHashes();
  let generatedAt = new Date().toISOString();
  // Resume: keep the stamped timestamp so a re-run does not diverge the Release
  // zip from the tagged commit's manifest.
  if (existsSync(join(ROOT, rel))) {
    try {
      const prev = JSON.parse(read(rel));
      if (prev.protocolVersion === ver && typeof prev.generatedAt === 'string' && prev.generatedAt) {
        generatedAt = prev.generatedAt;
      }
    } catch {
      // rewrite from scratch if the existing file is unreadable
    }
  }
  const manifest = {
    protocolVersion: ver,
    schemaVersion,
    meaningChanges: Boolean(meaningChanges),
    generatedAt,
    tests: 'tests.json',
    patterns: 'patterns.json',
    schema: 'schema.json',
    languages: 'languages/',
    languagePacks: packs,
  };
  write(rel, `${JSON.stringify(manifest, null, 2)}\n`);
}

function buildZip(ver) {
  const zipName = `freetext-conformance-v${ver}.zip`;
  const zipPath = join(ROOT, zipName);
  // Replace the archive on re-run. Info-ZIP updates in place without -FS, so
  // removed members (dropped packs / suite files) would otherwise linger.
  if (existsSync(zipPath)) unlinkSync(zipPath);
  const files = ['manifest.json', 'README.md', 'tests.json', 'patterns.json', 'schema.json'];
  for (const f of files) {
    if (!existsSync(join(ROOT, 'freetext', f))) {
      throw new Error(`missing freetext/${f}`);
    }
  }
  const packPaths = languagePackPaths();
  if (!packPaths.length) throw new Error('no language packs found under languages/');
  // Flat freetext suite files, plus languages/<pack>.json for pack drift checks.
  execFileSync('zip', ['-q', '-j', zipPath, ...files.map((f) => join('freetext', f))], {
    cwd: ROOT,
    stdio: 'inherit',
  });
  execFileSync('zip', ['-q', zipPath, ...packPaths], {
    cwd: ROOT,
    stdio: 'inherit',
  });
  return zipName;
}

if (zipOnly) {
  // Rebuild notes from the folded section (not committed) for gh release --notes-file.
  write('.release-notes.md', `${releaseNotesBody(version)}\n`);
  const zipName = buildZip(version);
  console.log(JSON.stringify({ version, tag: `v${version}`, zip: zipName, zipOnly: true }, null, 2));
  process.exit(0);
}

const schemaVersion = JSON.parse(read('freetext/schema.json')).$defs.schemaVersion?.const;
if (!Number.isInteger(schemaVersion)) throw new Error('freetext/schema.json has no integer $defs/schemaVersion const');
const previousVersion = JSON.parse(read('package.json')).version;
const meaningChanges = changelogHasMeaningChanges(releaseNotesBody(version));
assertSemverFitsMeaningChanges(previousVersion, version, meaningChanges);

bumpPackageJson(version);
bumpPackageLock(version);
bumpCodec(version);
bumpBrief(version);
stampReleaseStatus('SPEC.md', version, 'SPEC.md');
stampReleaseStatus('MECP_Comprehensive_Brief.md', version, 'the brief');
foldChangelog(version);
stampManifest(version, schemaVersion, meaningChanges);
stampFreetextReadme(version);
const zipName = buildZip(version);

console.log(
  JSON.stringify(
    {
      version,
      tag: `v${version}`,
      schemaVersion,
      meaningChanges,
      zip: zipName,
    },
    null,
    2,
  ),
);
