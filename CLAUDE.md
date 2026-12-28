# CLAUDE.md

Rules for Claude when working in this repo.

## Git workflow

- Never commit to, push to, or merge into `main`. A ruleset on GitHub also blocks direct pushes.
- Start each change on a new branch from an up-to-date `main`, named `claude/<short-description>`.
- Commit and push the branch, then stop. The repo owner opens, reviews and merges the pull requests.
- Do not try to work around the branch rules, including through GitHub Actions workflows.

## Commits

- Write commit messages in the style of 2000s MSN Messenger messages (emoticon codes, `~*~`, "lol", "brb"). Still make it clear what changed.
- Do not add a `Co-Authored-By` line.
- Commit as `Claude <noreply@anthropic.com>`, set in the repo's local git config, not globally.

## Security

- This repo is public. Never commit keys, tokens, personal details or local machine paths.
