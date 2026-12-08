# Agent files for Unbound for Okta

This branch holds the rules, folder rules and skills that AI coding agents follow in this
repository. It shares no history with `main`, and nothing here ships in the extension.
Contributors install it from a clone of `main`:

```
npm run setup:claude    # Claude Code: CLAUDE.md, folder CLAUDE.md files, .claude/
npm run setup:agents    # Tools that read AGENTS.md: AGENTS.md, .agents/skills/
```

Setup fetches this branch from the canonical repository, assembles the files a tool reads,
and writes them as untracked files. Run it again to update. It keeps files you edited unless
this branch also changed them, and it shows any hook change before installing it.

## Layout

| Path | What it is | Installed as (Claude Code / AGENTS.md tools) |
|---|---|---|
| `rules/core.md` | Rules for the whole repository | `CLAUDE.md` / `AGENTS.md` |
| `rules/areas/<folder>.md` | Rules for one folder, on top of the core | `<folder>/CLAUDE.md` / a section of `AGENTS.md` |
| `skills/<name>/` | Skills in the [Agent Skills](https://agentskills.io) format | `.claude/skills/` / `.agents/skills/` |
| `claude/tail.md` | Claude Code notes, appended to the core | end of `CLAUDE.md` / — |
| `claude/agents/` | Read-only reviewers | `.claude/agents/` / skills of the same name |
| `claude/hooks/`, `claude/settings.json` | Hooks and permissions | `.claude/` / — |
| `checks/` | This branch's CI checks | not installed |

## Writing rules

- Keep shared files (`rules/`, `skills/`) tool-neutral. To name a rules file, write
  `{{rules}}` for the core rules or `{{area:src/content}}` for a folder's. Setup fills in
  the file each tool installs, and an unknown token fails the build.
- Folder rules only add to the core rules; they never contradict them.
- Name reviewers plainly (`ui-reviewer`), not as "the ui-reviewer agent": other tools
  install them as skills.
- Skill frontmatter stays inside the Agent Skills spec: `name` (matching the folder),
  `description` (at most 1,024 characters), and optionally `license`, `compatibility`,
  `metadata` and `allowed-tools`.
- Hooks run on contributors' machines without a prompt. A hook is `node` running one script
  from `claude/hooks/`. Settings may not set `env`, credential helpers, MCP servers,
  extra directories, a default permission mode, a permission bypass or a status line.
  `checks/run.mjs` enforces all of this.

## Editing loop

Work in a worktree of this branch beside your clone of `main`:

```
git fetch origin agents
git worktree add ../okta-unbound-agents-src agents
```

1. Edit in the worktree.
2. Check it: `node checks/run.mjs --main ../okta-unbound` and
   `node --test claude/hooks/hooks.test.mjs`.
3. Try it in your clone of `main`: `npm run setup:claude -- --from ../okta-unbound-agents-src`.
4. Open a pull request against `agents`. Once it merges, run setup again without `--from`.

To try someone else's pull request: `npm run setup:claude -- --pr <number>`. It prints an
UNREVIEWED banner, because the change hasn't been merged.

**From a fork:** forks copy only the default branch, so create `agents` in your fork
before opening a pull request:

```
git fetch upstream agents
git push origin FETCH_HEAD:refs/heads/agents
```

## Checks

`.github/workflows/agents.yml` runs on every pull request and push to this branch. It:
- checks out `main` beside the branch and runs `checks/run.mjs` against it, which covers
  cited paths, skill frontmatter, size budgets, tool-neutral wording and the settings rules;
- runs the hook tests;
- assembles both targets with `main`'s setup script, on Linux and on Windows.

On `main`, the advisory `agents-drift` job runs the same checks, so a change to `main`
that breaks something here is reported there.
