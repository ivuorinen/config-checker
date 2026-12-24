# Zero devDependencies Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans
> to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove every devDependency from `@ivuorinen/config-checker`, which breaks its two dependency cycles.

**Architecture:** The release rules move into `.releaserc.json`, and the publish action supplies semantic-release and
one pinned preset. ESLint comes from MegaLinter in CI and from a pre-commit hook locally, through one shared config.
With nothing left to install, the install steps and the lockfile tooling go too.

**Tech Stack:** Node 26, Yarn 4.19, semantic-release 25.0.9 (inside the action), ESLint 10, pre-commit, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-24-zero-dev-dependencies-design.md`

## Global Constraints

- No `dependencies` and no `devDependencies` in `package.json` when done. Keep `yarn.lock` and `packageManager`.
- Pins: `conventional-changelog-conventionalcommits@9.3.1`, `eslint@10.17.0`, `@eslint/js@10.0.1`.
- `.editorconfig` applies to every file: 2 spaces, LF, final newline, 160 columns.
- Do not edit `docs/audit/findings/`; its own tool writes it.
- Commit only with the maintainer's explicit permission. Stage the listed paths by name, never in bulk, and check
  `git status --short` first. No attribution trailers and no `--no-verify`.

## Review Focus

- Release run on a checkout without `node_modules`: the preset must still load and notes must render (Task 1, step 4).
- Lint passing because `lib/` is ignored, as the shared config did: a bad file in `lib/` must fail (Task 2, step 4).
- MegaLinter's older ESLint 10.5.0 loading the same config as the hook's 10.17.0: both must pass (Task 2, step 5).
- `yarn install --immutable`, which `pr-lint` runs, with an empty dependency list: must exit 0 (Task 3, step 4).
- The published tarball: must keep the same five files (Task 3, step 4).

---

### Task 1: Embed the release rules

**Files:**

- Modify: `.releaserc.json`
- Modify: `.github/workflows/publish.yml:59-96`

**Interfaces:**

- Consumes: the installed `@ivuorinen/semantic-release-config` 3.0.8, as the reference to compare with.
- Produces: a release setup that reads nothing from `node_modules`; Task 3 relies on that.

- [ ] **Step 1: Run the comparison and see it fail**

```bash
node -e 'require("node:assert").deepStrictEqual(require("./.releaserc.json"), require("@ivuorinen/semantic-release-config"))'
```

Expected: `AssertionError`, because the file still uses `extends`.

- [ ] **Step 2: Replace `.releaserc.json`** with the object exported by
  `node_modules/@ivuorinen/semantic-release-config/index.cjs`, as plain JSON with no `extends`. Run step 1 again.
  Expected: no output, exit 0.

- [ ] **Step 3: Edit `publish.yml`.** Delete the steps "Enable corepack", "Cache Node Modules" and "Install
  Dependencies" with their comments. Give the "Semantic Release" step this input, above its `env`:

```yaml
        with:
          # This action runs semantic-release 25, which does not ship the
          # conventionalcommits preset that .releaserc.json names; preset 10
          # needs the changelog writer of semantic-release 26. Remove this input
          # when the action moves to 26, which bundles the preset. Renovate does
          # not track it.
          extra_plugins: conventional-changelog-conventionalcommits@9.3.1
```

- [ ] **Step 4: Simulate the publish job.** In a scratch directory, check out `cycjimmy/semantic-release-action` at
  `ad51787758d9654d5a75150a89a6fa9b3ccef95e`. There, run `npm install semantic-release` and then
  `npm install conventional-changelog-conventionalcommits@9.3.1`, both with `--ignore-scripts`. Put only the new
  `.releaserc.json` in an empty directory and use that as `cwd`. From the action directory, call `analyzeCommits` and
  `generateNotes` with the two plugin configs from that file.

| Commit                | Expected release |
| --------------------- | ---------------- |
| `feat: add x`         | `minor`          |
| `fix(core): y`        | `patch`          |
| `chore(deps): z`      | `patch`          |
| `chore(deps)!: w`     | `major`          |
| `chore(actions): q`   | `null`           |
| `chore(dev-deps): q`  | `null`           |
| `docs: d`             | `null`           |

  Expected notes: headings "Features", "Bug Fixes" and "Maintenance", and no error. Without the preset installed the
  same run must fail with `Cannot find module 'conventional-changelog-conventionalcommits'`.

- [ ] **Step 5: Lint the workflow.** Run `pre-commit run --files .releaserc.json .github/workflows/publish.yml`.
  Expected: every hook passes or is skipped.

- [ ] **Step 6: Commit** `.releaserc.json` and `.github/workflows/publish.yml` as
  `ci: embed the release rules and pin the changelog preset`.

### Task 2: Run ESLint without installing it here

**Files:**

- Modify: `eslint.config.mjs`
- Modify: `.pre-commit-config.yaml` (the existing `repo: local` block)
- Modify: `lib/config-checker.js:1-2`, `helpers/generate-md-table.js:1-2`

**Interfaces:**

- Consumes: nothing from Task 1.
- Produces: the pre-commit hook id `eslint`; `eslint.config.mjs` no longer needs `node_modules`.

- [ ] **Step 1: Add the hook** as the first entry of the `repo: local` block:

```yaml
      - id: eslint
        name: eslint
        entry: eslint
        language: node # stated so Renovate updates additional_dependencies
        types: [javascript]
        additional_dependencies: ["eslint@10.17.0", "@eslint/js@10.0.1"]
```

  See it fail in a scratch copy without `node_modules`: `pre-commit run eslint --all-files` there reports
  `Cannot find package '@ivuorinen/eslint-config'`. It passes in this checkout while the shared config is installed.

- [ ] **Step 2: Replace `eslint.config.mjs`:**

```js
import { createRequire } from "node:module";

// This package has no devDependencies: ESLint comes from MegaLinter in CI and
// from the pre-commit hook locally (`pre-commit run eslint --all-files`). Both
// expose @eslint/js through NODE_PATH, which `import` ignores and require() reads.
const js = createRequire(import.meta.url)("@eslint/js");

export default [
  js.configs.recommended,
  {
    files: ["**/*.js"],
    languageOptions: {
      sourceType: "commonjs",
      globals: { __dirname: "readonly", console: "readonly", process: "readonly" },
    },
  },
];
```

- [ ] **Step 3: Delete the `/* eslint no-console: ... */` header** and the blank line after it from both scripts. The
  recommended set has no `no-console`, and the `n` plugin is gone. Run `pre-commit run eslint --all-files`.
  Expected: Passed.

- [ ] **Step 4: Prove `lib/` is linted.** Create `lib/bad.js` containing `foo();` and run
  `pre-commit run eslint --files lib/bad.js`. Expected: `'foo' is not defined  no-undef`, exit 1. Delete the file.

- [ ] **Step 5: Check MegaLinter's version.** In a scratch directory, install `eslint@10.5.0` and `@eslint/js@10.0.1`.
  In a copy of the repository without `node_modules`, run that ESLint on `.` with `NODE_PATH` set to the scratch
  `node_modules`. Expected: exit 0.

- [ ] **Step 6: Commit** the four files as `chore(tooling): run ESLint from pre-commit and MegaLinter only`.

### Task 3: Remove the devDependencies and what served them

**Files:**

- Modify: `package.json` (delete `devDependencies` and the `semantic-release` script)
- Modify: `yarn.lock` (regenerated)
- Modify: `.github/workflows/pr-lint.yml:39-55`
- Delete: `.github/dependabot.yml`

**Interfaces:**

- Consumes: Tasks 1 and 2, after which nothing reads `node_modules`.
- Produces: the finished state.

- [ ] **Step 1: Edit `package.json`**, then run `yarn install`. Expected: `yarn.lock` contains one entry,
  `@ivuorinen/config-checker@workspace:.`.

- [ ] **Step 2: Edit `pr-lint.yml`.** Delete the steps "Enable corepack" and "Yarn Lock Changes" with their comments.
  The `pr-lint` action enables corepack itself.

- [ ] **Step 3: Delete `.github/dependabot.yml`.**

- [ ] **Step 4: Verify the whole change.**

| Command                                                    | Expected                                               |
| ---------------------------------------------------------- | ------------------------------------------------------ |
| `yarn install --immutable`                                 | exit 0                                                 |
| `yarn test`                                                | `configChecker tests passed`                           |
| `yarn generate-table:check`                                | `README.md config table is up to date.`                |
| `npm pack --dry-run`                                       | `LICENSE.md`, `README.md`, `package.json`, 2 in `lib/` |
| `pre-commit run --all-files`                               | every hook passes                                      |

  No reference to either config package may remain, so this must print nothing:

```bash
rg '(eslint|semantic-release)-config' package.json yarn.lock .releaserc.json eslint.config.mjs .github
```

- [ ] **Step 5: Commit** the four paths as `chore(dev-deps): remove every devDependency`.

## After the merge

None of these commit types cuts a release, so the publish fix is first exercised by the next `feat`, `fix` or
`chore(deps)` commit on `main`. Watch that run.
