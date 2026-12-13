# krausest truth harness

Paired vanilla+spark runs of the official webdriver-ts harness against this
repo's core. `./run.sh --count 6` (headless dev loop), `--windowed --count 15`
for ledger numbers. `impl/` = the PR #2048 implementation. See
`spark-speed-up-max.md` §4-F0 and §5 (bench discipline).

The browser is `$CHROME` (default `/snap/bin/chromium`, else `chromium` on
PATH — on Arch/Omarchy that is `sudo pacman -S chromium`). The script stops
before doing anything when it is not there. To use another Chromium-based
build: `CHROME=/usr/bin/google-chrome ./run.sh …` — and name the browser in
the ledger entry, since ratios are only comparable within one browser.
