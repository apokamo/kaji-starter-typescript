import eslint from "@eslint/js";
import prettier from "eslint-config-prettier";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      ".claude/**",
      ".kaji-artifacts/**",
      ".tools/**",
      "coverage/**",
      "dist/**",
      "node_modules/**",
      "tests/fixtures/**",
      "tmp/**",
      "tools/kaji/**",
    ],
  },
  eslint.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: {
          allowDefaultProject: ["*.config.mjs"],
        },
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  prettier,
);
