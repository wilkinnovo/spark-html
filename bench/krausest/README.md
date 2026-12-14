# krausest benchmark harness

Runs the official webdriver-ts harness on vanilla and on this repo's
spark-html in the same session. Use `./run.sh --count 6` (headless) while
working, and `--windowed --count 15` or more for numbers that go in the
ledger. `impl/` is the implementation submitted in PR #2048. See
`spark-speed-up-max.md` §4-F0 and §5 for how to run benchmarks.

The browser is `$CHROME` (default `/snap/bin/chromium`, otherwise `chromium`
on PATH; on Arch/Omarchy, `sudo pacman -S chromium`). The script stops
straight away if it can't find one. To use another Chromium-based browser,
run `CHROME=/usr/bin/google-chrome ./run.sh …` and write the browser in the
ledger entry, since ratios can only be compared within one browser.

First paint is not read from this harness: it takes one sample per run. Use
`bun bench/first-paint/run.mjs` (30 cold loads per page, paired, with
`--latency` and `--against <version>`); its header explains the output.
