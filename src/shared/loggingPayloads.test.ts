/**
 * Source guard for D-187: no module on the list hands a caught error to the
 * logger.
 *
 * A caught error can carry a message or stack derived from an Okta response
 * (`errorSummary` interpolates the group or user that failed), and
 * `logger.error` emits in production. CLAUDE.md's rule is "identifiers and
 * outcomes only", so each `log.error`/`log.warn` in these modules logs an
 * app-controlled payload. The behavioral pins live beside the modules that
 * have a cheap seam (`apiRequest`, `welcomeStore`, `useFirstRun`,
 * `useSearchWithDropdown`); this guard covers every module on the D-187 list,
 * including the ones whose catch is only reachable through a browser API.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/** The modules D-187 swept; a module is added here as its sites are fixed. */
const MODULES = [
  'src/background/reinjectContentScripts.ts',
  'src/content/apiRequest.ts',
  'src/content/groupHandlers.ts',
  'src/content/userHandlers.ts',
  'src/shared/scheduler/apiScheduler.ts',
  'src/shared/storage/auditStore.ts',
  'src/shared/storage/greetingStore.ts',
  'src/shared/storage/presetStore.ts',
  'src/shared/storage/profileDisplayStore.ts',
  'src/shared/storage/welcomeStore.ts',
  'src/shared/tabState/tabStateManager.ts',
  'src/sidepanel/components/groups/GroupExportModal.tsx',
  'src/sidepanel/components/groups/detail/useGroupMembersSection.ts',
  'src/sidepanel/components/groups/detail/useRemoveDeprovisioned.ts',
  'src/sidepanel/components/rules/useRulesListState.ts',
  'src/sidepanel/contexts/SchedulerContext.tsx',
  'src/sidepanel/hooks/getUserGroupsRequest.ts',
  'src/sidepanel/hooks/ruleMergeRun.ts',
  'src/sidepanel/hooks/useAddGroupMember.ts',
  'src/sidepanel/hooks/useDebouncedUserSearch.ts',
  'src/sidepanel/hooks/useFirstRun.ts',
  'src/sidepanel/hooks/useGroupAccessGrants.ts',
  'src/sidepanel/hooks/useGroupRuleReferences.ts',
  'src/sidepanel/hooks/useMemberMfaScan.ts',
  'src/sidepanel/hooks/useOktaApi/core.ts',
  'src/sidepanel/hooks/useOktaApi/exportEngine.ts',
  'src/sidepanel/hooks/useOktaApi/groupCleanup.ts',
  'src/sidepanel/hooks/useOktaApi/groupDiscovery.ts',
  'src/sidepanel/hooks/useOktaApi/profileOperations.ts',
  'src/sidepanel/hooks/useOktaApi/ruleWrites.ts',
  'src/sidepanel/hooks/useRuleImpact.ts',
  'src/sidepanel/hooks/useRuleLifecycle.ts',
  'src/sidepanel/hooks/useRulesData.ts',
  'src/sidepanel/hooks/useSearchWithDropdown.ts',
];

/** Properties of a caught binding that are app-controlled and safe to log. */
const SAFE_PROPERTIES = ['name', 'status', 'code'];

/** The names a source file binds a caught error to: `catch (x)`, `.catch((x) =>`, `.catch(x =>`. */
function catchBindings(source: string): Set<string> {
  const names = new Set<string>();
  const patterns = [
    /\bcatch\s*\(\s*([A-Za-z_$][\w$]*)/g,
    /\.catch\(\s*\(\s*([A-Za-z_$][\w$]*)/g,
    /\.catch\(\s*([A-Za-z_$][\w$]*)\s*=>/g,
  ];
  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern)) names.add(match[1]);
  }
  return names;
}

/** Reduce an argument list to its code: string contents dropped, `${}` bodies kept. */
function codeOf(args: string): string {
  let out = '';
  for (let i = 0; i < args.length; i++) {
    const ch = args[i];
    if (ch === "'" || ch === '"') {
      i++;
      while (i < args.length && args[i] !== ch) i += args[i] === '\\' ? 2 : 1;
      out += ' ';
    } else if (ch === '`') {
      i++;
      while (i < args.length && args[i] !== '`') {
        if (args[i] === '$' && args[i + 1] === '{') {
          let depth = 1;
          i += 2;
          while (i < args.length && depth > 0) {
            if (args[i] === '{') depth++;
            if (args[i] === '}') depth--;
            if (depth > 0) out += args[i];
            i++;
          }
          out += ' ';
        } else {
          i += args[i] === '\\' ? 2 : 1;
        }
      }
    } else {
      out += ch;
    }
  }
  return out;
}

/** The argument text of every `log.<level>(...)` call in `source` (balanced parens). */
function logCalls(source: string): string[] {
  const calls: string[] = [];
  const start = /\blog\.(?:error|warn|info|debug)\(/g;
  for (const match of source.matchAll(start)) {
    let depth = 1;
    let i = match.index + match[0].length;
    const begin = i;
    while (i < source.length && depth > 0) {
      const ch = source[i];
      if (ch === "'" || ch === '"' || ch === '`') {
        i++;
        while (i < source.length && source[i] !== ch) i += source[i] === '\\' ? 2 : 1;
      } else if (ch === '(') depth++;
      else if (ch === ')') depth--;
      i++;
    }
    calls.push(source.slice(begin, i - 1));
  }
  return calls;
}

/**
 * The `log.*` calls in `source` that reference a caught error in any way: the
 * bare binding, `.message`, `.stack`, `String(x)`, `{ error: x }`, an
 * `instanceof Error ? x.message` guard, or the single-argument `log.error(x)`.
 * Only {@link SAFE_PROPERTIES} on the binding are allowed.
 *
 * @param source - TypeScript source text.
 * @returns The offending call texts, empty when the source is clean.
 */
function callsReferencingCaughtError(source: string): string[] {
  const names = catchBindings(source);
  if (names.size === 0) return [];
  const offenders: string[] = [];
  for (const args of logCalls(source)) {
    const code = codeOf(args);
    const hit = [...names].some((name) => {
      const escaped = name.replace(/\$/g, '\\$');
      // A reference: the bare name, not a property of something else and not an object key.
      const ref = new RegExp(
        `(?<![\\w$.])${escaped}(?![\\w$])(?!\\s*:)(\\.[A-Za-z_$][\\w$]*)?`,
        'g',
      );
      return [...code.matchAll(ref)].some((m) => !m[1] || !SAFE_PROPERTIES.includes(m[1].slice(1)));
    });
    if (hit) offenders.push(args);
  }
  return offenders;
}

describe('callsReferencingCaughtError (the guard itself)', () => {
  const flagged = (body: string) =>
    callsReferencingCaughtError(`try {} catch (error) { ${body} }`).length;

  it.each([
    ["log.error('x', error);"],
    ['log.error(error);'],
    ["log.warn('x', error.message);"],
    ["log.warn('x', error.stack);"],
    ["log.debug('x', String(error));"],
    ["log.error('x', { id, error });"],
    ["log.error('x', { error: error });"],
    ["log.error('x', { error: error instanceof Error ? error.message : 'Unknown' });"],
    ['log.info(`x ${error}`);'],
    ["log.error('x', { message: error instanceof Error ? error.message : String(error) });"],
    ["log.error(\n  'x',\n  error,\n);"],
  ])('flags %s', (body) => {
    expect(flagged(body)).toBe(1);
  });

  it('flags the other binding forms: err, .catch((e) =>, .catch(e =>', () => {
    expect(callsReferencingCaughtError("try {} catch (err) { log.warn('x', err); }")).toHaveLength(
      1,
    );
    expect(callsReferencingCaughtError("p.catch((e) => log.error('x', e));")).toHaveLength(1);
    expect(callsReferencingCaughtError("p.catch(e => log.error('x', e.message));")).toHaveLength(1);
  });

  it.each([
    ["log.error('x');"],
    ["log.warn('x', { groupId, status });"],
    ["log.error('x', message);"],
    ["log.error('x', { name: error.name });"],
    ["log.error('x', { status: error.status, code: error.code });"],
    ["log.error('the error was not read');"],
    ["log.error('x', { error: 'fixed' });"],
  ])('passes %s', (body) => {
    expect(flagged(body)).toBe(0);
  });
});

describe('modules swept by D-187', () => {
  it.each(MODULES)('%s logs no caught error object', (path) => {
    const source = readFileSync(resolve(process.cwd(), path), 'utf8');
    expect(callsReferencingCaughtError(source)).toEqual([]);
  });
});
