# R5X F03 Build QA

Dept F3 build QA. Run only. No code edits were made.

## Verdict

PASS. `npm run build` completed with exit code 0.

## Run details

- Date and start time: 2026-12-20 18:45:45 HKT
- Working directory: `~/workspace/DuneSandworm-clean`
- Command: `npm run build`
- Package: `dunesandworm@1.0.0`
- Build script: `vite build`
- Vite: v8.1.5
- Node: v24.22.1
- npm: 10.9.4
- Git head at run time: `5450397 Init`
- Vite build time: 10.53s
- Wall time measured by `time`: 15.046s
- Modules transformed: 492
- Exit code: 0

## Output summary

- `dist/index.html`: 6.83 kB, gzip 2.27 kB
- Main chunk `dist/assets/index-BAsGULYo.js`: 1,442.64 kB, gzip 377.04 kB, source map 4,845.01 kB
- Next largest chunk `dist/assets/thinEngine.pure-B6RDIvi0.js`: 127.45 kB, gzip 30.89 kB, source map 485.40 kB
- Next chunk `dist/assets/math.vector.pure-BQHa_fL2.js`: 64.61 kB, gzip 16.13 kB, source map 426.66 kB
- Total `dist` size after the build: 8.2M
- Files in `dist` after the build: 88
- JavaScript files in `dist/assets`: 44
- Source map files in `dist/assets`: 43

## Warnings

Two warnings appeared. Neither blocked the build.

1. Plugin timings: Vite reported significant time in plugins, with `vite:asset` at 77% and `vite:build-import-analysis` at 11%.
2. Chunk size: Vite warned that some chunks are larger than 500 kB after minification. The main chunk is the clear case at 1,442.64 kB before gzip and 377.04 kB after gzip. Vite suggested dynamic `import()` code splitting, `build.rolldownOptions.output.codeSplitting`, or a higher `build.chunkSizeWarningLimit`.

No build errors were reported. No unresolved import errors were reported.

## Working tree check

`git status --short` was identical before and after the build:

```text
 M README.md
 M index.html
 M package-lock.json
 M package.json
?? COMPANY.md
?? docs/
```

Those entries existed before this run. This QA run added no tracked file changes. `dist/` is listed in `.gitignore`, so the fresh build output did not add git status entries.

## Scope limits

This report covers the production build only. A passing Vite build proves the JavaScript graph resolves, transforms, bundles, and writes to `dist`. It does not prove runtime boot, WebGPU availability, WGSL shader compilation on a GPU, visual correctness, gameplay behaviour, or performance on target hardware. Those checks need a separate runtime or visual QA pass.
