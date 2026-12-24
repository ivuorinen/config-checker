import { createRequire } from "node:module";

// This package has no devDependencies: ESLint comes from MegaLinter in CI and
// from the eslint hook in .pre-commit-config.yaml locally. Both expose
// @eslint/js through NODE_PATH, which `import` ignores and require() reads.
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
