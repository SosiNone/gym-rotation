# Agent instructions

## Finishing a task

When you're done with a task, run `npm test`, then commit your changes, merge them into `main` and push `main` to `origin`, unless the user tells you otherwise.

- If you're working in a git worktree on its own branch, commit there, then merge that branch into `main` (the main checkout at the repository root) and push from there.
- Pushing `main` publishes the site through GitHub Pages, but phones that installed the app only pick up changes after a release. Releases are a separate step the user starts with `/release`.
