import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist", "vendor", "static/surrogates", "node_modules", ".bench","src/credits/credits.js"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  { files: ["scripts/**"], languageOptions: { globals: { console: "readonly", process: "readonly", Buffer: "readonly" } } },
);

