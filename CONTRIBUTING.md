# Contributing to MECP

Thank you for your interest in MECP. This project saves lives by enabling cross-language communication over mesh networks. Every contribution matters.

This repository holds the **protocol**, **language packs**, **web-ui** site/web-tool strings, and the JavaScript **reference** decoder in [`packages/mecp`](packages/mecp). The spec remains authoritative; the codec is optional for clients. Client implementations are listed under [Known implementations](README.md#known-implementations) in the README.

## How to Contribute

### Translations (Most Needed)

The highest-impact contribution is adding or verifying a language translation.

Language packs (`languages/`) hold the **codebook**: severities, categories, codes, and `ui.unknown_code`. Site and web-tool copy lives in [`web-ui/`](web-ui/) so client pack sync is not coupled to website strings.

1. Copy `languages/_template.json` → `languages/XX.json` and `web-ui/_template.json` → `web-ui/XX.json` (ISO 639-1 code)
2. Translate every code in the language pack and every string in the matching `web-ui` file
3. Use `languages/en.json` / `web-ui/en.json` as the English reference
4. Validate: `npm run validate-languages` and `npm run validate-web-ui` (or `npm run validate`)
5. If you change any `languages/*.json` file, run `npm run stamp-language-hashes` so `freetext/manifest.json` digests stay current
6. Submit a pull request with the title: `lang: Add [Language Name] translation`
7. A native speaker must review before merge

**Warning:** Machine-translated emergency phrases are dangerous. "Fracture" mistranslated as "crack" in the wrong sense could cause real problems. Every translation must be verified by a native speaker who understands emergency/medical terminology.

### Proposing New Codes

MECP codes are permanent. A code once assigned never changes meaning. This is by design — a printed reference card from 2026 must still be valid in 2036.

1. Open an issue using the "New Code Proposal" template
2. Include: proposed code, English text, category, rationale
3. Community discussion period (minimum 7 days)
4. Codes are only appended, never renumbered or redefined

### Changing the Protocol

The normative wire format lives in [`SPEC.md`](SPEC.md). Design rationale lives in [`MECP_Comprehensive_Brief.md`](MECP_Comprehensive_Brief.md). For the full extender path, see [`docs/EXTENDING.md`](docs/EXTENDING.md). A protocol change that affects decode, encode, patterns, or the 200-byte encoder limit MUST also update [`packages/mecp`](packages/mecp); `npm run validate` fails if the frozen codec drifts from [`SPEC.md`](SPEC.md) or [`freetext/patterns.json`](freetext/patterns.json). Changes require:

1. **New vocabulary MUST be ASCII** and either inherited from GMDSS/SMCP or justified in a new ADR under [`docs/adr/`](docs/adr/).
2. **No localised token may appear in normative text.** Localised input is freetext; recognition is a local alias, not the protocol.
3. **Quantities use SI symbols.** New units require a new ADR under [`docs/adr/`](docs/adr/).
4. **Every convention needs Encode, Decode, Additional Validation, and Scope** (which code it attaches to).
5. **Patterns use `[0-9]`, never `\d`; ASCII-only case folding; RE2 subset only.**
6. **The encoder must be able to emit it, and every deployed decoder's input must still decode.**

When proposing a change:

1. Open an issue first (e.g. "Add …") — never silently edit normative text in a feature PR.
2. Link the issue and the ADR that governs the decision.
3. Include the before/after message strings that must keep working.
4. Prefer citations of the form `MECP v{semver} §{section}` (e.g. `MECP v1.6.1 §6.1 rule 4`).

### Bug Reports

Use the "Bug Report" issue template. Include:
- What you expected to happen
- What actually happened
- The exact MECP string that caused the issue (if applicable)
- MECP version (e.g. `1.6.1` or tag `v1.6.1`)

For bugs in a client implementation, open the issue against that project's repository (see [Known implementations](README.md#known-implementations)).

## Validation

Run the full suite before opening a PR (also runs on git pre-commit and in CI):

```bash
npm run validate
```

That runs `validate-languages`, `validate-web-ui`, `check-code-meanings`, `validate-spec`, `test-freetext`, `lint:js` (oxlint), and `lint:md` (markdownlint). CI also runs the same job on a weekly schedule (bitrot check for this repo only).

### Freetext cases for external CI

Add or tighten decode pins in [`freetext/tests.json`](freetext/tests.json) via a normal PR (document under `## [Unreleased]` in the changelog). Implementers pin a release tag of [`freetext/`](freetext/) in their own CI — see [`freetext/README.md`](freetext/README.md). Bumping that pin is how clients you do not know about pick up new cases.

## Cutting a release

Maintainers cut from GitHub Actions — no manual version edits, tags, or release assets:

1. Land protocol / language / freetext PRs on `main` with notes under `## [Unreleased]` in [`CHANGELOG.md`](CHANGELOG.md). Mark decode/protocol behaviour changes as a list bullet `- **Meaning change:** …` (or `- **Meaning change to a field already in use:** …`). Mid-line mentions of the marker do not count.
2. Actions → **Cut release** → enter the next semver (e.g. `1.7.0`).
3. The workflow bumps `package.json` / lock / brief, [`SPEC.md`](SPEC.md), and [`packages/mecp`](packages/mecp) versions, marks SPEC and the brief as that released version, folds Unreleased into that version, stamps [`freetext/manifest.json`](freetext/manifest.json) (including `meaningChanges`) and the named pin in [`freetext/README.md`](freetext/README.md), runs `npm run validate`, pushes `release/vX.Y.Z`, runs `validate` on that commit, reports a `validate` commit status, fast-forwards `main`, tags `vX.Y.Z`, creates the GitHub Release, uploads `freetext-conformance-vX.Y.Z.zip`, publishes `@mecp/mecp@X.Y.Z`, waits until npm serves that version, and sets `latest` to `X.Y.Z`.

Refuse to cut if Unreleased is empty or the tag already exists. If Unreleased contains any meaning-change list bullet, refuse a **patch-only** bump (e.g. `1.4.1` → `1.4.2`) — cut a minor or major so `protocolVersion` and `manifest.meaningChanges` signal the decode change to implementers.

## Code of Conduct

This project follows the [Contributor Covenant](CODE_OF_CONDUCT.md). Be kind. This is emergency infrastructure.

## License

- Protocol specification: CC0 (public domain)
- Language packs (`languages/`) and site/web-tool UI strings (`web-ui/`): CC BY 4.0
- JavaScript reference codec (`packages/mecp`): MIT
