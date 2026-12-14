# Security policy

## Reporting a vulnerability

Please report it privately, not in a public issue:
[open a private report](https://github.com/wilkinnovo/spark-html/security/advisories/new)
(the repository's Security tab, "Report a vulnerability"). Say which package
and version, what an attacker can do, and the smallest page or request that
shows it. You will get an answer within a few days, and credit in the release
notes if you want it.

## What is covered

Every package published from this repository, in its latest version. Fixes
ship as a new patch release; older versions are not patched.

- **spark-ssr** runs on a server and handles sign-in, sessions, SQL, uploads
  and file serving. What it defends against, and what it leaves to you, is
  written down in [packages/spark-ssr/SECURITY.md](packages/spark-ssr/SECURITY.md);
  each item there has a test that fails when the protection is removed.
- **spark-html** (the browser runtime) writes `{…}` as text and bound
  attributes as values, and renders a bound `href`, `src`, `action` or
  `formaction` empty when it is a `javascript:` URL.

## What is not a vulnerability here

- A template, component file or page script you load is code you chose to
  run, the same as any script on your page. Loading one from a source you do
  not control is outside what the framework can protect.
- Findings that need a modified development server, or `"csrf": false` and
  similar options you turned off yourself.
