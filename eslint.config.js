import js from '@eslint/js';
import typescript from '@typescript-eslint/eslint-plugin';
import typescriptParser from '@typescript-eslint/parser';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import prettier from 'eslint-config-prettier';

// House rules enforced through `no-restricted-syntax`. One rule can hold only one
// list, so each block below composes the selectors that apply to its files with
// `restrict(...)`. The rules are stated in CONTRIBUTING.md.
const SCHEDULER_BYPASS = {
  selector:
    "CallExpression[callee.property.name='sendMessage'][callee.object.property.name='tabs']",
  message:
    'Do not call chrome.tabs.sendMessage directly — it bypasses the ApiScheduler rate limiting. Route API traffic through useOktaApi (makeApiRequest) / coreApi.sendMessage. See docs/architecture.md.',
};
// A `Promise.all` over a `.map()` is a fan-out whose size depends on the data.
// Checked in the side panel, where Okta operations are written. The cache folder
// is left out because its fan-outs are IndexedDB writes.
const FAN_OUT = {
  selector:
    "CallExpression[callee.object.name='Promise'][callee.property.name=/^all(Settled)?$/] > CallExpression.arguments[callee.property.name='map']",
  message:
    'A fan-out sized by data runs through coreApi.runOperation, so it is rate limited and reported. See docs/scheduler.md.',
};
const RAW_CONTROL = {
  selector: 'JSXOpeningElement[name.name=/^(button|input|select|textarea)$/]',
  message:
    'Use the shared Button, Input, Select or Textarea from components/shared. See docs/components.md.',
};
const HAND_DIALOG = {
  selector: "JSXAttribute[name.name='role'][value.value='dialog']",
  message:
    'Use the shared Modal, Popover or AnchoredPanel, which carry the dialog contract. See docs/ux-guidelines.md.',
};
// A rung's strip goes in `Rung`'s `strip` slot, the one place it can dock, and the
// shared `ActionBar` is only ever rendered by an `<Entity>ActionBar` wrapper.
const STRIP_OUTSIDE_RUNG = {
  selector:
    "JSXElement[openingElement.name.name=/^[A-Z]\\w+ActionBar$/]:matches(:not(JSXAttribute[name.name='strip'] JSXElement), :matches(JSXElement, JSXFragment) > JSXElement)",
  message:
    "An <Entity>ActionBar is a rung's strip: pass it as <Rung strip={…}>, the only place it docks and keeps the band's spacing.",
};
const RAW_ACTION_BAR = {
  selector: "JSXOpeningElement[name.name='ActionBar']",
  message:
    'Render the shared ActionBar only from an <Entity>ActionBar wrapper (a *ActionBar.tsx file), and put that wrapper in <Rung strip={…}>.',
};
const restrict = (...selectors) => ({ 'no-restricted-syntax': ['error', ...selectors] });

export default [
  {
    ignores: ['dist/**', 'node_modules/**', '.github/**', 'docs/**'],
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
      // Architecture guard (docs/architecture.md): Okta API traffic goes through the
      // ApiScheduler.
      ...restrict(SCHEDULER_BYPASS),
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
  // A data-sized fan-out in the side panel goes through `runOperation`.
  {
    files: ['src/sidepanel/**/*.{ts,tsx}'],
    ignores: ['src/sidepanel/cache/**', '**/*.test.{ts,tsx}', '**/*.stories.tsx'],
    rules: restrict(SCHEDULER_BYPASS, FAN_OUT),
  },
  // Components outside `components/shared` may not hand-roll a form control or a
  // dialog. The shared folder is where those elements are allowed to exist.
  {
    files: ['src/**/*.tsx'],
    ignores: ['src/sidepanel/components/shared/**', '**/*.test.tsx', '**/*.stories.tsx'],
    rules: restrict(SCHEDULER_BYPASS, FAN_OUT, RAW_CONTROL, HAND_DIALOG),
  },
  // The side panel's rungs take their strip through `Rung`, and only an
  // `<Entity>ActionBar` wrapper renders the shared `ActionBar`.
  {
    files: ['src/sidepanel/**/*.tsx'],
    ignores: ['src/sidepanel/components/shared/**', '**/*.test.tsx', '**/*.stories.tsx'],
    rules: restrict(
      SCHEDULER_BYPASS,
      FAN_OUT,
      RAW_CONTROL,
      HAND_DIALOG,
      STRIP_OUTSIDE_RUNG,
      RAW_ACTION_BAR,
    ),
  },
  {
    files: ['src/sidepanel/**/*ActionBar.tsx'],
    ignores: ['src/sidepanel/components/shared/**', '**/*.test.tsx', '**/*.stories.tsx'],
    rules: restrict(SCHEDULER_BYPASS, FAN_OUT, RAW_CONTROL, HAND_DIALOG, STRIP_OUTSIDE_RUNG),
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
    rules: restrict(FAN_OUT),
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
