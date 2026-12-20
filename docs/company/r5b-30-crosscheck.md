# R5B-30 Cross-check: Step 2 manifest plan and sync record

Employee 30, Release, reassigned for round 5 cross-check. Read-only except
this note. Nothing pushed. Checked 2026-12-20 about 18:47 HKT against
`r5-30-release.md`, `r5-02-sand-shader.md` section 5, `r5-04-sky.md`
section 6, `r5b-02-crosscheck.md`, `.gitignore`, and the local sync record.

## Verdict

The sync record is healthy and usable. The Step 2 push still has two blockers
to clear first, both sequencing calls for the CEO:

1. Green base commit `25e6800` (COMPANY.md, Step 1 gate passed in Anthony
   Chrome) appears nowhere in the sync record. Until the CEO confirms
   whether that commit lives on GitHub or only locally, the per-path sync
   base for Step 2 stays unproven.
2. The current tree carries round 2 code shape and a moved settings
   baseline, per `r5b-02-crosscheck.md`. Pushing current file contents
   ships that later state. Step 2 as designed applies value diffs to the
   pristine baseline, so the manifest below only becomes valid after the
   CEO restores that baseline and applies the Step 2 values.

## Sync record check

Record location is correct: sibling of the source dir at
`/home/hatch/workspace/DuneSandworm.muse-github-snapshot-sync.json`,
outside the tree. No sync record or temp file exists inside the tree, so
nothing leaks into a manifest by accident.

The record parses cleanly as a JSON array of 2 entries, each with owner,
repo, branch, source dir, commit SHA, and exact submitted paths. No
duplicate paths inside either entry.

| Entry | Commit | Paths | Docs paths | Src paths |
| --- | --- | --- | --- | --- |
| 1 | `a7495f65058de4a4d6077c0761d9f3d1ac6a8f45` | 147 | 30 | 106 |
| 2 | `adc8e3c1bfda6dd3c4f042c015fdd5a51294791a` | 187 | 69 | 107 |

Both entries name owner Anthonypop, repo DuneSandworm, branch main, and
the canonical source dir with no trailing slash. Entry 2 is the latest
recorded sync, so every path in it has sync base `adc8e3c` for the next
divergence check. All 187 paths still exist locally. Zero recorded paths
have gone missing, so the deleted-tracked-file trap has no live case.

The gap: `25e6800` has no entry. Two readings, opposite handling:

- If `25e6800` was pushed to GitHub and the record save was skipped or
  lost, the record is stale. The divergence check against `adc8e3c` will
  flag remote changes and stop the push, which is the safe failure. The
  fix is recovering the record entry from the confirmed provider result,
  with its exact submitted paths, before any new push.
- If `25e6800` is a local commit only, remote head may still be
  `adc8e3c`, and the record stands as the true base.

Either way, the push-time check settles it: `list_commits` for the head
SHA, then per-path comparison of remote content at head against content
at `adc8e3c`. A head of `adc8e3c` clears the record. Any other head
stops Step 2 until the CEO reconciles. This cross-check made no GitHub
read, so remote head is unverified here.

## Current tree size, for scale

A file walk applying `.gitignore` rules (the round 1 fallback method)
counted 291 files and 3,213,064 bytes of content, about 3.06 MiB, with an
estimated manifest near 8,666 bytes. Every file decoded as UTF-8, zero
NUL bytes, zero symlinks. All three snapshot limits pass with room:
2,000 files, 16 MiB content, 1 MiB manifest.

Against the last sync entry, 104 paths are new, all of them round 5 and
round 5 expansion notes under `docs/company/`. Src still counts 107
paths, matching entry 2. Other employees were writing cross-check notes
during this check, so the docs count moves by the hour. Counts rebuild at
push time, per the manifest gate in `r5-30-release.md`.

## Step 2 manifest plan

Recommendation: a narrow manifest carrying only the Step 2 change set.
A full-tree manifest would ship 104 new notes plus every src edit since
`adc8e3c` in one commit, and a black frame after it would reopen the
thirty-suspect hunt. Snapshot pushes delete nothing, so a narrow manifest
leaves every other remote file untouched, and older sync entries keep
covering the paths it skips.

Proposed Step 2 paths, seven files:

| Path | Why it rides |
| --- | --- |
| `src/shaders/snow.fragment.wgsl` | Sand palette, 18 value lines, r5-02 section 5 |
| `src/shaders/lib/shading.wgsl` | Sand tints, 3 value lines, r5-02 section 5 |
| `src/shaders/lib/atmosphere.wgsl` | Dust coefficients, 9 values, r5-04 section 6 |
| `src/render/sky.js` | tauM, ground albedo, cloud amount, r5-04 section 6 |
| `src/shaders/sky.fragment.wgsl` | Ridge, disc, cirrus values, r5-04 section 6 |
| `src/core/settings.js` | Paired fogDensity and ambientBlue values |
| `index.html` | Visible version marker for the Vercel changed-string check |

All seven paths sit in both sync entries, so each one has a recorded
base at `adc8e3c`, subject to the `25e6800` question above. Combined
current size is about 157 KB, far inside every limit. Sizes and UTF-8
cleanliness reconfirm at push time, after the baseline restore and value
edits land.

Marker note: `index.html` already carries the round 2 line
`v2 max shaders` in body copy. Step 2 needs a fresh unique line, for
example `v3 step2 palette`, planted by the index owner and recorded
exactly before the push, with the old line recorded as the baseline
string. The baseline fetch of https://dunesandworm.vercel.app happens
before the push, marker confirmed absent.

Docs handling: the 104 new notes ride a separate docs-only snapshot,
before or after Step 2, at CEO choice. Each new note path has no sync
base, so that push needs a remote-absence check per path, and any path
already present remotely counts as divergence. Keeping docs out of the
Step 2 commit keeps the palette diff reviewable line by line.

This note itself, `docs/company/r5b-30-crosscheck.md`, belongs with the
docs snapshot. It has no sync base yet.

## Release sequence for Step 2

1. CEO settles `25e6800`: confirm where it lives, recover the sync entry
   if it was pushed, or confirm `adc8e3c` as remote head.
2. CEO restores the pristine baseline, applies the r5-02 and r5-04 value
   diffs, and plants the Step 2 marker line in `index.html`. The four
   deviations and baseline gaps in `r5b-02-crosscheck.md` get decided
   here, in the open.
3. Build gate: `npm run build` clean, `node --check` on touched JS.
4. Screenshot gate on the player path, title to click to ride, POV shots
   viewed. Ride POV needs Anthony desktop Chrome.
5. Manifest gate: build `/tmp/dunesandworm-paths.nul` with the seven
   paths above, NUL delimited, ending in NUL, outside the source dir.
   Recount files and bytes, confirm UTF-8, confirm no sync metadata.
   The exact `git ls-files` route still needs CEO approval under the
   round 1 security flag; the hand-written seven-path list avoids it.
6. Provenance gate: confirm `push_files` is advertised in the full
   `github list-tools` result, read head SHA with `list_commits`, compare
   each of the seven paths at head against `adc8e3c` (or the recovered
   `25e6800` base), name any divergence, record overwrite intent if the
   CEO grants it.
7. Push: one snapshot commit, message naming the step, through
   `github push-files` with the manifest. CEO runs it.
8. Read back: head SHA equals the confirmed provider SHA, then append the
   sync entry with the seven exact paths, temp file plus atomic replace,
   older entries kept.
9. Deploy gate: changed-string check on the production URL at roughly 2,
   5, and 10 minutes if needed, marker present, crawl stamp after push
   time, sanity strings intact, times logged in HKT.
10. Live visual gate: deployed URL in real WebGPU Chrome, title to click
    to ride, POV screenshot viewed. Step 2 counts as shipped only here,
    and the next step starts only after it.

## Risks and requests for CEO

1. Settle `25e6800` before anything else. It decides the sync base for
   every Step 2 path.
2. Decide the docs snapshot timing. The note pile grows daily, and each
   new path adds one remote-absence check.
3. Assign the marker line edit in `index.html` to its owner, with the
   exact string recorded before the push.
4. Binary assets stay out, as before. `public/models/` GLBs and
   screenshots remain gitignored and outside every manifest here.
