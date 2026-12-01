---
name: release
description: Release a new version of Gym Rotation - bump the version, tag it, push it to GitHub Pages and create a GitHub release, so installed phones get the update.
argument-hint: "[patch|minor|major|x.y.z]"
disable-model-invocation: true
---

# Release

Release what is on `main` as a new version. A release changes the version in `js/version.js` and `sw.js`; the changed `sw.js` is what makes installed phones offer **"A new version is ready"**. Pushing `main` without a release updates the website but not the installed app.

The bump is `$ARGUMENTS`: `patch`, `minor`, `major` or an exact `x.y.z`. If it is empty, pick it from the changes since the last release: `minor` when they add something new the user can see or do, `patch` otherwise. Say which you picked.

## 1. Work in the `main` checkout

- Releases are made from `main`. `git worktree list` shows which checkout has it (the line ending in `[main]`). If you are in another worktree, run every command below in that checkout; don't switch branches in your own.
- If this session has unfinished work, finish it first: commit, merge into `main` and push, as AGENTS.md says.
- If the `main` checkout has uncommitted changes, stop and tell the user. Don't commit, stash or discard them.
- `git fetch origin`. If `main` is behind `origin/main`, `git pull --ff-only`. If they have diverged, stop and ask.

## 2. Check there is something to release

- Last release: `git describe --tags --abbrev=0 --match "v*"`. No tag yet means everything is new.
- `git log --oneline <last tag>..main` (or `git log --oneline main` with no tag). If nothing is new, tell the user and stop.

## 3. Test, bump, commit, tag

1. `npm test`. If it fails, stop and show the output.
2. `npm run bump <level>`. It prints `old → new`; call the new version `X.Y.Z`.
3. Commit `js/version.js` and `sw.js` with the message `Release vX.Y.Z`.
4. `git tag -a vX.Y.Z -m "vX.Y.Z"`

## 4. Push

`git push --atomic origin main vX.Y.Z`

## 5. Create the GitHub release

Write release notes for someone who uses the app, not for a developer: a few short bullets on what changed, taken from the commits since the last release (read the diffs when a commit message isn't clear). Leave out tests, tooling and docs unless nothing else changed. Save them to a temporary file, then:

`gh release create vX.Y.Z --title "vX.Y.Z" --notes-file <file>`

## 6. Check it is live

GitHub Pages publishes `main` on its own.

1. `gh run list --workflow pages-build-deployment --commit <release commit sha> --limit 1`. The run can take a few seconds to appear.
2. `gh run watch <run id> --exit-status`. If it fails, show the user the failed run.
3. Get the site address with `gh api "repos/{owner}/{repo}/pages" --jq .html_url`, then fetch `<address>js/version.js`; it should show `X.Y.Z`. GitHub's CDN can serve the old file for up to about 10 minutes. If it still shows the old version, say so instead of waiting.

## 7. Report

Tell the user the new version, the release link, the site address, and that the phone will show **"A new version is ready"** the next time the app comes to the front (or via **⋯ → Check for updates**).
