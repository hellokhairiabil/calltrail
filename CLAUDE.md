# calltrail

## What must stay true

- A call the compiler cannot pin to one definition is reported as unresolved. A wrong link is worse than no link. If a change breaks a test that expects "unresolved", stop and say so instead of updating the expectation.
- A feature folder is imported only through its `index.ts`, so its insides can change freely. `src/architecture.test.ts` checks this.
- `docs/api.md` is the contract between the server and the web app. Change it first, then the code.
- LF and CRLF copies of a project give the same output, because Windows checkouts use CRLF. In the analyzer, text that goes into the graph is read with `textOf()`, not `getText()`.

## Checking your work

- Needs Node 22.12 or newer. Check `node -v` before installing or testing.
- Run the tests for what you changed once (`npx vitest run <path>`), then `npm run typecheck && npm test && npm run build` once at the end.
- No test imports the DOM code (app wiring, panels, search box, source view, key binding), so run the `verify` skill after changing the web app.
- On Windows, a symlink `EPERM` in the tests means Developer Mode is off. It is not a code bug.

## Working here

- Stay on the task. List other things worth doing at the end and leave them for me to pick.
- One small change per commit, in order, feature by feature. The message is one plain sentence with no bullets and no trailers, so the history reads like a changelog.
- After a feature or adjustment, remind me about the version: `npm version <patch|minor> -m "Release %s."` sets `package.json` and the git tag. Tell me when we are getting close to 1.0.0.
