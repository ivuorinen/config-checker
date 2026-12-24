# Zero devDependencies

Status: approved 2026-12-24.

## Intent

`@ivuorinen/semantic-release-config` and `@ivuorinen/eslint-config` both list `@ivuorinen/config-checker` as a runtime
dependency, and this package lists both of them as devDependencies. Break both cycles here, and bring this package's
dependencies, development ones included, as close to zero as possible.

## Goals

- `package.json` has no `dependencies` and no `devDependencies`; `yarn.lock` holds only this workspace.
- Version bumps and release-note sections stay as `@ivuorinen/semantic-release-config` 3.0.8 defines them.
- The next release succeeds. Today it would fail (see Constraints).
- JavaScript is still linted, in CI and locally.

## Non-goals

- Changing the two config packages, or migrating the seven postinstall scripts (audit-119db06a).
- Keeping the 273 ESLint rules active today. The reduction to ESLint's 64 recommended rules is accepted.
- Changing what `lib/` does.

## Constraints

- `cycjimmy/semantic-release-action` v8.1.4 runs the semantic-release from its own lockfile, 25.0.9, whatever
  `package.json` says. The publish log of 2026-12-23 confirms the version.
- semantic-release 25 does not ship the `conventionalcommits` preset, so it falls back to the one in the repository's
  `node_modules`. Since #277 that is 10.4.1, which needs a newer changelog writer than v25 has, so generating notes
  fails. semantic-release 26 ships the preset itself.
- `ivuorinen/actions/pr-lint` picks the package manager from the lockfile and runs `npm ci` without one, which fails
  here. `yarn.lock` and `packageManager` therefore stay.
- MegaLinter runs ESLint from its own container and exposes `@eslint/js` through `NODE_PATH`, which `import` ignores
  and `require` honours. pre-commit's Node environments set `NODE_PATH` as well.

## Approaches

- **No devDependencies (picked).** Release rules live in `.releaserc.json`; ESLint comes from MegaLinter in CI and
  from a pre-commit hook locally. Costs the jsdoc, unicorn, regexp, node and eslint-comments plugin rules.
- **Break the cycles, keep the rules.** Depend directly on `eslint-config-eslint` and the other packages the shared
  config wraps. Keeps nearly all rules, at about 190 installed packages for about 300 lines of code.
- **Drop ESLint.** Fewest parts, but MegaLinter skips JavaScript linting silently when no ESLint config exists.

For the release tooling, `extra_plugins` with an exact preset version was picked over `semantic_version: 26`. The
latter resolves semantic-release's whole tree afresh, without a lockfile, in the job that can publish.

## Design

- **`.releaserc.json`**: the full rules from `@ivuorinen/semantic-release-config` 3.0.8, replacing `extends`. The
  hidden types also carry `effect: "hidden"`, because preset 10 reads that key and ignores `hidden`.
- **`.github/workflows/publish.yml`**: add `extra_plugins: conventional-changelog-conventionalcommits@9.3.1`; remove
  the corepack, cache and install steps, which would install nothing in the job that holds release credentials.
- **`eslint.config.mjs`**: `@eslint/js` recommended, loaded with `createRequire`, plus the three globals the code uses.
- **`.pre-commit-config.yaml`**: a local `language: node` hook with `eslint` and `@eslint/js` pinned in
  `additional_dependencies`, which Renovate updates because the language is stated.
- **`package.json`**, **`yarn.lock`**: remove `devDependencies` and the `semantic-release` script; regenerate the lock.
- **`lib/config-checker.js`**, **`helpers/generate-md-table.js`**, **`__tests__/config-checker.test.js`**: remove the
  `/* eslint ... */` header. It turns off `no-console` and, in the first two, `n/no-process-exit`; the first rule is not
  in the recommended set and the second no longer exists.
- **`.github/workflows/pr-lint.yml`**: remove the yarn-lock-changes step, the corepack step that served it, and the
  Linter job's checkout, which the `pr-lint` action does itself.
- **`.github/dependabot.yml`**: delete. It only titles security updates for `yarn.lock`, which has nothing to update.

## Known costs

- The release rules are a copy again and can drift from the shared config. #273 removed the previous copy for that
  reason. Breaking the cycle is worth more. JSON cannot hold a comment, so `publish.yml` records the reason.
- Renovate does not track the `extra_plugins` pin. Remove it when the action moves to semantic-release 26.

## Verification

- The embedded rules match the shared config 3.0.8 exactly, apart from the added `effect` keys.
- The hidden types stay out of the notes on semantic-release 25 with preset 9 and on 26 with preset 10.
- With the action's own locked tree plus the pinned preset, and no `node_modules` here, sample commits give the
  expected bumps and notes render.
- ESLint passes through pre-commit and through a MegaLinter-like `NODE_PATH`, and fails on an undefined variable.
- Tests, the README table check, `yarn install --immutable` and every pre-commit hook pass.
- The GitHub workflows can only be exercised by a pull request and, for publishing, by the merge to `main`.
