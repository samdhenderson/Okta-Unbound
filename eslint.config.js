import js from '@eslint/js';
import typescript from '@typescript-eslint/eslint-plugin';
import typescriptParser from '@typescript-eslint/parser';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import prettier from 'eslint-config-prettier';

export default [
  {
    // `.design-sync/**` holds design-sync tooling, not app source: the owned
    // preview wrappers there mirror the converter's own generated `compose()`
    // helper, whose `any`s are inherent to introspecting Storybook CSF exports
    // at runtime. They are compiled by esbuild for the design bundle and never
    // enter the extension build, so linting them to `src/` rules would force a
    // pointless divergence from the generator they must stay in step with.
    //
    // `reel/**` is the demo reel's Remotion composition: a separate npm project
    // with its own React, its own TypeScript and its own `type-check` script,
    // deliberately outside the extension's graphs so a Remotion upgrade cannot
    // break the build. `npm run lint` only ever walks `src`, so this
    // line changes nothing there; it is here because `lint-staged` passes
    // explicit paths and would otherwise judge a Remotion composition by the
    // side panel's React rules. `react-hooks/immutability` already flagged a
    // local accumulator inside a `useMemo` that renders no component at all.
    ignores: ['dist/**', 'node_modules/**', '.github/**', 'docs/**', '.design-sync/**', 'reel/**'],
  },
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      parser: typescriptParser,
      parserOptions: {
        ecmaVersion: 'latest',
        sourceType: 'module',
        ecmaFeatures: {
          jsx: true,
        },
      },
      globals: {
        chrome: 'readonly',
        browser: 'readonly',
        console: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        setInterval: 'readonly',
        clearInterval: 'readonly',
        global: 'readonly',
        URL: 'readonly',
        URLSearchParams: 'readonly',
        __dirname: 'readonly',
        document: 'readonly',
        Blob: 'readonly',
        crypto: 'readonly',
        window: 'readonly',
        fetch: 'readonly',
        navigator: 'readonly',
        AbortController: 'readonly',
        RequestInit: 'readonly',
        Response: 'readonly',
        NodeJS: 'readonly',
        alert: 'readonly',
        confirm: 'readonly',
        HTMLInputElement: 'readonly',
        HTMLTextAreaElement: 'readonly',
        HTMLElement: 'readonly',
        HTMLDivElement: 'readonly',
        IntersectionObserver: 'readonly',
        IDBKeyRange: 'readonly',
        // XML and base64, for the SAML decoder (`sidepanel/saml/decodeSaml.ts`).
        DOMParser: 'readonly',
        XMLDocument: 'readonly',
        Node: 'readonly',
        Element: 'readonly',
        ParentNode: 'readonly',
        atob: 'readonly',
        TextDecoder: 'readonly',
        // The guide's title card draws and measures SVG directly
        // (`guide/show/KeysTitle.tsx`), and sizes its frame to its own box.
        SVGSVGElement: 'readonly',
        SVGGElement: 'readonly',
        SVGTextElement: 'readonly',
        SVGTSpanElement: 'readonly',
        SVGPathElement: 'readonly',
        ResizeObserver: 'readonly',
      },
    },
    plugins: {
      '@typescript-eslint': typescript,
      react: react,
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...js.configs.recommended.rules,
      ...typescript.configs.recommended.rules,
      ...react.configs.recommended.rules,
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
      'react/react-in-jsx-scope': 'off',
      'react/prop-types': 'off', // Using TypeScript for type checking
      '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
      // The base rule reads a TypeScript overload signature as a redeclaration; the
      // TypeScript-aware rule knows overloads and still catches a real one.
      'no-redeclare': 'off',
      '@typescript-eslint/no-redeclare': 'error',
      // No-`any` policy (`docs/development.md`): the message/API-layer burndown is done and
      // the §7 god components are decomposed, so every production `any` is now either
      // gone or an intentional, reason-annotated `eslint-disable`. Flipped warn→error.
      // Exceptions: test/setup files (mocks) via the override block below.
      '@typescript-eslint/no-explicit-any': 'error',
      // React Compiler rules - these are performance suggestions, not bugs
      // Setting state in effects is valid React when done intentionally
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      'react-hooks/set-state-in-effect': 'warn', // Downgrade from error to warning
      // Logging policy (`docs/development.md`): use the logger util (src/shared/utils/logger.ts),
      // not raw console. Migration complete — logger.ts is the only production
      // console.* holder (allowed via its own override); tests may spy on console.
      'no-console': 'error',
      // Architecture guard (docs/architecture.md): Okta API traffic must go through
      // the ApiScheduler. Raw `chrome.tabs.sendMessage` is the direct side-panel→
      // content path that bypasses rate limiting — forbid new call sites. Existing
      // holders are grandfathered in the override block below.
      'no-restricted-syntax': [
        'error',
        {
          selector:
            "CallExpression[callee.property.name='sendMessage'][callee.object.property.name='tabs']",
          message:
            'Do not call chrome.tabs.sendMessage directly — it bypasses the ApiScheduler rate limiting. Route API traffic through useOktaApi (makeApiRequest) / coreApi.sendMessage. See docs/architecture.md.',
        },
      ],
      'no-debugger': 'warn',
      'no-undef': 'warn', // Downgrade from error to warning
      '@typescript-eslint/ban-ts-comment': 'warn',
      '@typescript-eslint/no-non-null-assertion': 'warn',
      'react/no-unescaped-entities': 'warn', // Downgrade from error to warning
    },
    settings: {
      react: {
        version: 'detect',
      },
    },
  },
  // Grandfathered holders of raw `chrome.tabs.sendMessage` (see the guard above).
  // Sanctioned (keeps raw access): apiScheduler.ts (the rate-limited path's own
  // dispatch to content — the endpoint the guard steers traffic toward),
  // useOktaApi/core.ts, and useOktaTabContext.ts (lightweight page-context probes,
  // not rate-limited API traffic). §8's transport migration is COMPLETE — every
  // legacy read/write bypass (searchUsers, getUserDetails, useRuleLifecycle,
  // useGroupLiveSearch, getUserGroups, and fetchGroupRules) now routes through the
  // scheduler, so only the three sanctioned entries remain.
  {
    files: [
      'src/shared/scheduler/apiScheduler.ts',
      'src/sidepanel/hooks/useOktaApi/core.ts',
      'src/sidepanel/hooks/useOktaTabContext.ts',
    ],
    rules: {
      'no-restricted-syntax': 'off',
    },
  },
  // Tests may spy on / stub console (e.g. suppressing expected warnings) and use
  // `any` in mocks/fixtures where modelling the full Okta shape adds no value.
  {
    // The user guide is a second extension page that must stay deployable as a
    // plain static site (`docs/guide.md`), so it may not touch the extension
    // runtime at all. Opening the guide, and everything else chrome-bound, lives
    // in `src/shared/guide.ts`, which the guide never imports.
    files: ['src/guide/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-globals': [
        'error',
        { name: 'chrome', message: 'The guide is chrome-free; see docs/guide.md.' },
      ],
    },
  },
  {
    files: ['**/*.test.{ts,tsx}', 'src/test/**/*.{ts,tsx}'],
    rules: {
      'no-console': 'off',
      '@typescript-eslint/no-explicit-any': 'off',
    },
  },
  // Storybook stories: CSF requires a default export (the `meta`) alongside the
  // named story exports, which trips react-refresh/only-export-components. Disable
  // it for stories (mirrors the test-file override). See docs/component-explorer.md.
  {
    files: ['**/*.stories.{ts,tsx}'],
    rules: {
      'react-refresh/only-export-components': 'off',
    },
  },
  // Disable ESLint rules that conflict with Prettier (must be last).
  prettier,
];
