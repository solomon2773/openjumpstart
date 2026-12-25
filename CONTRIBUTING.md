# Contributing

Thank you for helping. openjumpstart is built for nonprofits whose
staff are not programmers, so plain words and safe defaults matter as much
as features.

## Before you write code

- For a bug, open an issue that says what you did, what you expected and
  what happened.
- For a feature, open an issue first, so we can agree on the shape before
  you spend time on it.
- For a security problem, do not open a public issue. Use "Report a
  vulnerability" on the repository's Security tab.

## Working on it

See "Develop" in the [README](README.md) for how to run the site and its
tests. The rules the code follows are in [AGENTS.md](AGENTS.md); they
apply to people and to AI coding assistants alike.

Before opening a pull request, run:

```sh
npm run lint
npm run typecheck
npm test
npm run build
npm run test:e2e
```

## What a good change looks like

- It works from the admin screen and by chat, with the same permission
  checks.
- Words on the screen are plain, and say what to do when something fails.
- It has tests. If it talks to an outside service, the test uses a
  stand-in, and the pull request says what was not tested for real.
- It needs no new secret to build, and nothing private is committed.

By contributing you agree that your work is licensed under the
[Apache License 2.0](LICENSE).
