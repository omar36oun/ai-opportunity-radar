# Contributing

Thanks for your interest. Please note that the project currently has **no license** (see the README), so contributions are accepted only after the maintainer has agreed to terms with you – open an issue first.

## Workflow

1. Open an issue describing the bug or idea.
2. Fork, branch from `main`, keep the change focused.
3. Run `npm test` and `npm run lint`; both must pass.
4. Add or update tests for behaviour you change. Network access in tests is not allowed – stub it.
5. Update [CHANGELOG.md](CHANGELOG.md) and any affected file in `docs/`.
6. Open a pull request that explains *why* as well as *what*.

## Ground rules

- **Honesty over polish.** Do not label data as verified unless something verified it. Do not add fake sources, fake statistics or placeholder integrations.
- **Treat external text as hostile.** Sanitise on ingest, escape on output, fetch untrusted URLs only through `src/util/safe-fetch.js`.
- **Model-written text is a reading aid, never evidence.** Nothing a local model writes (such as the "In a nutshell" summary) may feed a score, a confidence or a status, and the model must only see text the source itself wrote.
- **Stay lightweight.** No paid APIs, no new services, and a very good reason for any new dependency.
- **No secrets** in commits, tests or screenshots. Use environment variables; document them in `.env.example`.
- Screenshots must come from the running application (`scripts/capture-screenshots.js`).

See [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) for setup and conventions.
