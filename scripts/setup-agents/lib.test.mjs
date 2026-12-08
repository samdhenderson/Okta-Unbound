// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  agentAsSkill,
  assemble,
  canonicalUrl,
  demoteHeadings,
  fillTokens,
  findCites,
  hashContent,
  parseArgs,
  planRun,
  rejectPath,
} from './lib.mjs';

const source = () =>
  new Map([
    ['README.md', 'branch readme'],
    ['rules/core.md', '# Project\n\nCore rule.\n'],
    [
      'rules/areas/src/content.md',
      '# Content rules\n\nScope: `src/content/`.\n\n## Detail\n\n- a rule\n',
    ],
    ['rules/areas/src/sidepanel.md', '# Side panel rules\n\nScope: `src/sidepanel/`.\n'],
    ['claude/tail.md', '## Claude Code\n\n- tail rule\n'],
    ['claude/settings.json', '{}\n'],
    ['claude/hooks/guard.mjs', 'guard'],
    ['claude/hooks/guard.test.mjs', 'test'],
    ['claude/hooks/fixtures/a.json', '{}'],
    [
      'claude/agents/ui-reviewer.md',
      '---\nname: ui-reviewer\ndescription: Use proactively to review a UI change.\ntools: Read, Grep\nmodel: sonnet\n---\n\nBody.\n',
    ],
    ['skills/unbound-test/SKILL.md', '---\nname: unbound-test\ndescription: Tests.\n---\n'],
    ['skills/unbound-test/references/a.md', 'ref'],
    ['checks/budget.mjs', 'check'],
  ]);

describe('assemble: claude', () => {
  const out = assemble('claude', source());

  it('joins the core rules and the Claude tail into one standalone CLAUDE.md', () => {
    expect(out.get('CLAUDE.md')).toBe('# Project\n\nCore rule.\n\n## Claude Code\n\n- tail rule\n');
  });

  it('writes each area file into its folder', () => {
    expect(out.get('src/content/CLAUDE.md')).toContain('Scope: `src/content/`.');
    expect(out.has('src/sidepanel/CLAUDE.md')).toBe(true);
  });

  it('copies skills, agents, hooks and settings but not hook tests or fixtures', () => {
    expect(out.has('.claude/skills/unbound-test/references/a.md')).toBe(true);
    expect(out.has('.claude/agents/ui-reviewer.md')).toBe(true);
    expect(out.has('.claude/hooks/guard.mjs')).toBe(true);
    expect(out.has('.claude/hooks/guard.test.mjs')).toBe(false);
    expect(out.has('.claude/hooks/fixtures/a.json')).toBe(false);
    expect(out.get('.claude/settings.json')).toBe('{}\n');
  });

  it('lists its ignored outputs for Claude Code worktrees, and nothing from the branch tooling', () => {
    const include = out.get('.worktreeinclude');
    expect(include).toContain('/CLAUDE.md\n');
    expect(include).toContain('/CLAUDE.local.md\n');
    expect(include).toContain('/src/content/CLAUDE.md\n');
    expect(include).not.toContain('worktrees');
    expect([...out.keys()].some((p) => p.startsWith('checks/') || p === 'README.md')).toBe(false);
  });
});

describe('assemble: agents', () => {
  const out = assemble('agents', source());

  it('inlines area rules into AGENTS.md under demoted headings', () => {
    const md = out.get('AGENTS.md');
    expect(md.startsWith('# Project\n\nCore rule.\n\n## Area rules\n')).toBe(true);
    expect(md).toContain('### Content rules');
    expect(md).toContain('#### Detail');
    expect(md).not.toContain('Claude Code');
  });

  it('writes only AGENTS.md and .agents/skills, with reviewers as same-named skills', () => {
    for (const p of out.keys())
      expect(p === 'AGENTS.md' || p.startsWith('.agents/skills/')).toBe(true);
    const reviewer = out.get('.agents/skills/ui-reviewer/SKILL.md');
    expect(reviewer).toBe(
      '---\nname: ui-reviewer\ndescription: "Use proactively to review a UI change."\n---\n\nBody.\n',
    );
  });

  it('rejects an unknown target and a source with no core rules', () => {
    expect(() => assemble('cursor', source())).toThrow(/Unknown target/);
    const s = source();
    s.delete('rules/core.md');
    expect(() => assemble('agents', s)).toThrow(/no rules\/core.md/);
  });
});

describe('rejectPath', () => {
  it.each([
    ['../CLAUDE.md', /segment/],
    ['/etc/passwd', /absolute/],
    ['C:/x/CLAUDE.md', /absolute/],
    ['.claude\\hooks\\a.mjs', /backslash/],
    ['.claude/hooks/aux.mjs', /reserved/],
    ['.claude/hooks/a.', /dot or space/],
    ['.claude/settings.local.json', /protected/],
    ['CLAUDE.local.md', /protected/],
    ['.claude/worktrees/x/CLAUDE.md', /protected/],
    ['package.json', /not an output/],
    ['.git/hooks/pre-commit', /not an output/],
  ])('refuses %s', (p, why) => {
    expect(rejectPath('claude', p)).toMatch(why);
  });

  it('keeps each target to its own outputs', () => {
    expect(rejectPath('claude', 'src/content/CLAUDE.md')).toBeNull();
    expect(rejectPath('agents', 'src/content/CLAUDE.md')).toMatch(/not an output/);
    expect(rejectPath('agents', '.agents/skills/x/SKILL.md')).toBeNull();
    expect(rejectPath('claude', '.agents/skills/x/SKILL.md')).toMatch(/not an output/);
  });

  it('fails assembly when two outputs differ only by case', () => {
    const s = source();
    s.set('skills/Unbound-Test/SKILL.md', 'x');
    s.set('skills/unbound-test/x.md', 'y');
    s.set('skills/unbound-test/X.md', 'z');
    expect(() => assemble('agents', s)).toThrow(/only by case/);
  });
});

describe('planRun', () => {
  const h = hashContent;
  const outputs = new Map([['A', 'new']]);

  it('creates a missing file and adopts an identical one', () => {
    expect(planRun(outputs, new Map([['A', null]])).actions[0].action).toBe('create');
    expect(planRun(outputs, new Map([['A', h('new')]])).actions[0].action).toBe('unchanged');
  });

  it('treats CRLF on disk as identical', () => {
    expect(hashContent('a\r\nb\r\n')).toBe(hashContent('a\nb\n'));
  });

  it('refuses to overwrite a file this setup did not write', () => {
    expect(planRun(outputs, new Map([['A', h('mine')]])).actions[0].action).toBe('conflict');
  });

  it('updates an unedited file', () => {
    expect(planRun(outputs, new Map([['A', h('old')]]), { A: h('old') }).actions[0].action).toBe(
      'update',
    );
  });

  it('keeps a local edit when upstream did not change, and remembers the base', () => {
    const r = planRun(new Map([['A', 'old']]), new Map([['A', h('edited')]]), { A: h('old') });
    expect(r.actions[0].action).toBe('keep-local');
    expect(r.files.A).toBe(h('old'));
  });

  it('flags a file changed on both sides', () => {
    expect(planRun(outputs, new Map([['A', h('edited')]]), { A: h('old') }).actions[0].action).toBe(
      'conflict',
    );
  });

  it('restores a recorded file that was deleted locally', () => {
    expect(planRun(outputs, new Map([['A', null]]), { A: h('old') }).actions[0].action).toBe(
      'restore',
    );
  });

  it('deletes a file gone upstream only when unedited, and only its own', () => {
    const disk = new Map([
      ['A', h('new')],
      ['B', h('b')],
      ['C', h('c-edited')],
    ]);
    const r = planRun(outputs, disk, { A: h('new'), B: h('b'), C: h('c') });
    expect(r.actions.find((a) => a.path === 'B').action).toBe('delete');
    expect(r.actions.find((a) => a.path === 'C').action).toBe('leave');
    expect(r.files).toEqual({ A: h('new') });
  });
});

describe('findCites', () => {
  it('reports a tracked line that names an agent file', () => {
    expect(findCites('docs/x.md', 'See CLAUDE.md for rules.\n')).toEqual([
      'docs/x.md:1: See CLAUDE.md for rules.',
    ]);
    expect(findCites('src/a.ts', 'ok\n// read .claude/skills\n')).toHaveLength(1);
    expect(findCites('docs/x.md', 'AGENTS.md\n.agents/skills\nCLAUDE.local.md\n')).toHaveLength(3);
  });

  it('ignores lookalikes, binaries and the files allowed to name them', () => {
    expect(findCites('docs/x.md', 'the agents tab; foo.claude/x; my-CLAUDE.mdx\n')).toEqual([]);
    expect(findCites('a.png', Buffer.from([0, 67, 76, 65]))).toEqual([]);
    for (const p of [
      'scripts/setup-agents.mjs',
      'scripts/setup-agents/lib.mjs',
      'package.json',
      '.gitignore',
      'CONTRIBUTING.md',
    ]) {
      expect(findCites(p, 'CLAUDE.md')).toEqual([]);
    }
  });
});

describe('parseArgs', () => {
  it('reads a target and flags', () => {
    expect(parseArgs(['claude', '--dry-run', '--from', '../src'])).toMatchObject({
      target: 'claude',
      dryRun: true,
      from: '../src',
    });
  });

  it('accepts --check-tracked without a target', () => {
    expect(parseArgs(['--check-tracked']).checkTracked).toBe(true);
  });

  it.each([
    [[], /Name a target/],
    [['cursor'], /Name a target/],
    [['claude', '--from', 'a', '--pr', '3'], /at most one/],
    [['claude', '--pr', 'abc'], /pull request number/],
    [['claude', '--ref', 'abc123'], /40-character/],
    [['claude', '--from'], /needs a value/],
    [['claude', '--bogus'], /Unknown argument/],
  ])('rejects %j', (argv, why) => {
    expect(() => parseArgs(argv)).toThrow(why);
  });
});

it('strips the git+ prefix from the repository URL', () => {
  expect(canonicalUrl({ url: 'git+https://github.com/o/r.git' })).toBe(
    'https://github.com/o/r.git',
  );
  expect(() => canonicalUrl(undefined)).toThrow(/repository/);
});

it('demotes headings outside code fences only', () => {
  expect(demoteHeadings('# A\n```\n# not a heading\n```\n## B', 2)).toBe(
    '### A\n```\n# not a heading\n```\n#### B',
  );
});

it('refuses a reviewer file without frontmatter', () => {
  expect(() => agentAsSkill('no frontmatter')).toThrow(/frontmatter/);
});

describe('fillTokens', () => {
  const folders = ['src/content'];

  it('names the rules files each target actually installs', () => {
    expect(fillTokens('claude', 'see {{rules}} and {{area:src/content}}', folders, 'x')).toBe(
      'see `CLAUDE.md` and `src/content/CLAUDE.md`',
    );
    expect(fillTokens('agents', 'see {{rules}} and {{area:src/content}}', folders, 'x')).toBe(
      'see `AGENTS.md` and the `src/content/` area rules in `AGENTS.md`',
    );
  });

  it('leaves code that only looks like a token alone', () => {
    expect(fillTokens('claude', "toast({{ text, type: 'danger' }})", folders, 'x')).toBe(
      "toast({{ text, type: 'danger' }})",
    );
  });

  it('fails on an unknown token or an area the source lacks', () => {
    expect(() => fillTokens('claude', '{{rule}}', folders, 'a.md')).toThrow(
      /a.md: unknown token \{\{rule\}\}/,
    );
    expect(() => fillTokens('claude', '{{area:src/guide}}', folders, 'a.md')).toThrow(
      /unknown token/,
    );
  });

  it('is applied to every assembled Markdown file', () => {
    const s = source();
    s.set(
      'skills/unbound-test/SKILL.md',
      '---\nname: unbound-test\ndescription: Tests.\n---\nRead {{rules}}.\n',
    );
    expect(assemble('claude', s).get('.claude/skills/unbound-test/SKILL.md')).toContain(
      'Read `CLAUDE.md`.',
    );
    expect(assemble('agents', s).get('.agents/skills/unbound-test/SKILL.md')).toContain(
      'Read `AGENTS.md`.',
    );
  });
});
