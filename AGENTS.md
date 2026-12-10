# AGENTS.md

Guidance for AI coding agents (and humans) working on Taskify.
Product scope, decisions and phases live in [PLAN.md](PLAN.md). Read it first.

## Commits

We follow [Conventional Commits 1.0.0](https://www.conventionalcommits.org/en/v1.0.0/).

```
<type>(<optional scope>): <description>

[optional body]

[optional footer(s)]
```

- **Types:** `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`, `revert`
- **Scopes (use when helpful):** `auth`, `db`, `ui`, `shell`, `palette`, `tasks`, `projects`, `people`, `meetings`, `i18n`, `deploy`
- Description: imperative, lowercase, no trailing period, max ~72 chars (`feat(tasks): add quick add parser`)
- Breaking changes: `feat(db)!: ...` and/or a `BREAKING CHANGE:` footer
- **Commit small and often:** one logical change per commit (a dependency setup, a component, a feature slice). Never mix refactors with features.
- Each commit should build (`npm run build`) and pass lint.
- Never commit secrets (`.env*` except `.env.example`).

## Workflow

- Work phase by phase as listed in PLAN.md; tick off what's done there.
- Before committing: `npm run lint` and `npm run typecheck`.
- Update this file when you add a convention, script or important folder.
