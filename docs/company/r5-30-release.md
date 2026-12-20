# R5-30 Release: teach-back

Employee 30, Release, round 5 study. Read only except this note. Nothing pushed.
Sources: `/opt/hatch/connectors/github/references/snapshot-push.md`,
`docs/company/30-release.md`, `docs/company/r2-30-release.md`, screenshot gate
rules in `COMPANY.md`, black scene evidence in the round 3 debug notes.
CEO does all pushes. This file teaches the procedure back so any release hand
can run it cold and know where each step can fail.

## 1. Snapshot push procedure, in my own words

A snapshot push sends a chosen set of local UTF-8 files to GitHub as one new
commit on a named branch. It carries file contents only. It carries no local
Git history, no tags, no file modes, no symlinks, no binary contents, and it
deletes nothing on the remote. If the job needs any of those, the connector
route is the wrong tool and the release stops for a CEO decision. There is
also no side door: no `gh auth login`, no device code, no personal token, no
credential pasted into a Git command. The push goes through the connector,
with its write approval, or it does not go.

Before anything else, inspect the full `github list-tools` result and confirm
`push_files` is actually advertised. Filtering discovery with a partial
keyword list can hide the tool or fake its absence. No advertised tool, no
push plan.

The run itself has five phases, in this order, every time:

1. **Select.** Build the file manifest, section 2 below.
2. **Resolve provenance.** Work out, per selected path, which GitHub commit
   the local copy was last synced from. The record of past syncs lives beside
   the source directory, at
   `<canonical-source-dir>.muse-github-snapshot-sync.json`, where the source
   dir is an absolute path with no trailing slash, in a persistent location.
   For this repo that is
   `/home/hatch/workspace/DuneSandworm.muse-github-snapshot-sync.json`.
   The record never lives inside the source tree, and `/` is never a source
   dir because it has no sibling slot for the record. A record that exists
   and fails to parse stops the release. Recover it. Treating a corrupt
   record as empty history invents a sync base and risks overwriting remote
   work blind.
3. **Check the target.** Read the branch with the connector read tools and
   record its head SHA with `list_commits`. A failed lookup proves nothing
   about absence; only a confirmed result counts. Then compare, per selected
   path, the remote content at head against the content at that path sync
   base, using `get_file_contents` at both points. Any remote addition,
   change, or deletion since the base is divergence. A brand new local path
   that already exists remotely is divergence too. Divergence, an unknown
   base, or an incomplete comparison all stop the push until the CEO
   reconciles or gives explicit overwrite intent for the named paths.
4. **Push.** Recheck the head SHA immediately before the write. If it moved,
   redo phase 3 against the new head. Then run the one command in section 4.
   The CLI validates the whole snapshot before writing, so a bad selection
   rejects everything and pushes nothing. There is no partial commit to
   clean up, and there is also no atomic head precondition in the CLI, so a
   concurrent writer can still land between the recheck and the write. The
   branch checks and the sync record are agent owned work.
5. **Record.** Only after the provider confirms success with a full commit
   SHA, append one entry to the sync record: owner, repo, branch, canonical
   source dir, confirmed SHA, and the exact submitted paths. Write the new
   array to a temp file beside the record and atomically replace the record.
   Keep older entries, because a path skipped in a later snapshot still
   needs its last sync SHA for the next divergence check. Advance only paths
   GitHub confirmed. A failed, rejected, or uncertain write advances
   nothing. The SHA comes from the confirmed provider result, never from a
   later head lookup, since that head might belong to another writer. If the
   record save fails after a confirmed push, report both facts plainly:
   remote write done, record unsaved, recover the record from the result
   without pushing again.

Two special cases worth teaching cold:

- **Confirmed empty repo, first upload.** Emptiness needs an explicit
  empty-repository result from the read tools. A missing branch, a generic
  error, or an access failure proves nothing. With true emptiness and no
  prior sync history, create no branch and demand no head SHA. Warn the CEO
  first that the provider may seed a README.md in its own initial commit
  before the snapshot commit, possibly on the default branch. An unselected
  README stays; a selected README replaces the seeded one. Recheck emptiness
  right before the write. If commits appeared meanwhile, switch to the
  normal existing-repo procedure. If initialization half lands and the
  snapshot fails, inspect what exists, report the extra commit or file, and
  never record the seed commit as a successful snapshot.
- **Missing branch in a repo with commits.** Create the branch from the CEO
  intended starting commit or branch, then run the full phase 3 checks,
  including on files the new branch inherited. The starting commit is a
  branch point. It never counts as the local files sync base, and neither
  does an unpushed local commit.

How this played out here, round 1: repo `Anthonypop/DuneSandworm`, branch
`main`, head `3399b8e938b1c8cf5fac44f7e2a7f0f6bf6f8088`, message Initial
commit, remote root holding one 14 byte README.md. The local README.md
replaced it, so the push order needed explicit overwrite intent for that one
path. Every other selected path was absent remotely. No sync record existed
yet, so that push created it. V1 landed as
`a7495f65058de4a4d6077c0761d9f3d1ac6a8f45`, read back and confirmed by the CEO.

## 2. File manifest rules

The manifest is the contract. It is a NUL delimited list of repository
relative paths, it ends in NUL, and it lives outside the source directory,
for us `/tmp/dunesandworm-paths.nul`. Hard limits: manifest at most 1 MiB,
at most 2,000 files, at most 16 MiB of UTF-8 content in total. Invalid or
duplicate paths, missing files, symlinks, non-UTF-8 bytes, or any exceeded
bound reject the whole snapshot before writing.

For a Git checkout, selection means tracked files plus unignored untracked
files, with sync records and their temp files excluded at every depth,
including nested source dirs:

```text
git -C /home/hatch/workspace/DuneSandworm ls-files --cached --others --exclude-standard -z -- . ':(glob,exclude)**/*.muse-github-snapshot-sync.json' ':(glob,exclude)**/*.muse-github-snapshot-sync.json.tmp-*' > /tmp/dunesandworm-paths.nul
```

Sync metadata stays out for a privacy reason, and the CEO hears it out loud:
a sync record can reveal other repositories targets, absolute local paths,
commit SHAs, and selected file lists. If someone explicitly asks to ship a
sync record, explain the exclusion and get agreement before omitting it.
The same two basename exclusions apply when there is no Git metadata and
paths get written by hand, and when a manifest arrives supplied by someone
else. Check supplied manifests too; trust travels with verification.

Three traps inside the selection command:

- `git ls-files` can list deleted tracked files. A missing file fails
  validation. Omitting it needs CEO agreement, and the CEO hears the
  consequence: the GitHub copy stays in place, because snapshots delete
  nothing.
- `git ls-files` can list binary assets. One binary file rejects the whole
  snapshot. Here `.gitignore` already covers `node_modules/`, `dist/`,
  `screenshots/`, `public/models/` with its GLB files, and image and video
  extensions, so the guide selection and a clean selection align. The day a
  Tripo GLB wants to ship, that is a fresh CEO decision, since snapshot
  pushes carry UTF-8 only.
- On any validation failure, name which requested files were rejected and
  why before retrying. Dropping files silently to make the push pass is a
  release lie.

Round 1 prep numbers, as a scale reference: 143 files, 1,255,554 bytes of
content (about 1.20 MiB), manifest 3,889 bytes, zero NUL bytes in any
selected file, UTF-8 decode clean across the set. Well inside all three
limits. Those numbers are stale the moment another employee writes a file,
so the manifest rebuilds at push time and counts get reconfirmed then.
Round 1 also hit a blocker worth remembering: a security check flagged
running git inside this checkout, so prep built the manifest by a plain file
walk applying `.gitignore` rules, with byte and UTF-8 checks per file. The
walk matched the tracked plus unignored untracked intent, and the CLI
validates before writing anyway. Running the exact `git ls-files` command
at push time still needs CEO approval under that flag. The fallback is a
fresh walk plus recount, agreed out loud.

For local files, always push with `github push-files`. It reads bounded
inputs through privsep descriptors and runs the file input validation above.
The `github call-tool --name push_files` route exists only for content
assembled in the command itself, never for local files, and it skips that
validation. Both routes hit the same MCP tool, token, and write approval.
The adapter prepares inputs. Branch checks and sync records stay ours.

## 3. Vercel verification method

Config first, because it is short: `vercel.json` sets build command
`npm run build`, output directory `dist`, framework `vite`. That matches
`package.json` and Vite defaults, `index.html` sits at the repo root,
`package-lock.json` ships for a reproducible install, and a single page game
with zero client routes needs no rewrites. V1 deployed and served correctly
under this config, so it stays unchanged until evidence says otherwise.
Custom cache headers add risk for zero gain: Vercel revalidates index.html
by default and hashed asset names handle asset caching.

The verification method is the changed-string check from round 2. Text fetch
of the production URL extracts static HTML copy. It runs no WebGPU, loads no
bundle, and draws no canvas. So the method proves exactly one thing well:
which build HTML the production domain serves. Design the check around that
strength.

1. **Plant a marker before the push.** One small visible version line in
   `index.html` body copy, unique to the new build, ASCII only, recorded
   exactly before pushing. Round 2 proposed `v2 max shaders` under the
   quality note on the boot card. Visible body copy extracts cleanly. Meta
   tags, JS bundle strings, WGSL shader text, and HUD code strings all fail
   under text fetch, so the marker lives in `index.html` body copy or the
   method is void. A changed tagline or quality note works as a fallback,
   with old and new strings recorded before the push.
2. **Record the before state.** Fetch `https://dunesandworm.vercel.app`,
   save the baseline strings and the fetch time, and confirm the marker is
   absent. Round 2 baseline, fetched 2026-12-20 18:22 HKT with a crawl stamp
   under a minute old: title and wordmark SANDWORM, hint bar Click to ride,
   tagline Ride the great worm across endless dunes, boot phase Summoning
   the worm, quality note Your pick is saved for the next load, the full
   controls line, and the fallback heading WebGPU could not start in this
   browser. Every string matched local `index.html` line for line. A 404 or
   placeholder page carries none of them.
3. **CEO pushes and logs the push time in HKT plus the new commit hash.**
   Vercel auto-deploys from `main`. Dashboard:
   `https://vercel.com/anthonypops-projects/dunesandworm`.
4. **Fetch and compare four things.** Marker present exactly, which is the
   pass signal. Sanity strings present, which rules out a 404 or placeholder.
   Crawl stamp after the push time, since an older stamp means the fetched
   copy predates the push and proves nothing either way. Fallback copy
   present, which is expected, because that copy lives in `index.html` at
   all times and text fetch runs no WebGPU.
5. **Handle a missing marker with timestamps.** Refetch at roughly 2, 5, and
   10 minutes after the push, logging each attempt in HKT. Builds take time
   and the production alias flips only at Ready. Marker still absent past
   10 minutes with fresh crawl stamps sends the CEO to the dashboard
   deployment list: build error, queued build, or alias still on the old
   deployment. A failed build leaves the alias serving the previous build,
   and this check catches exactly that case: fresh stamp, marker absent,
   baseline strings intact.
6. **Close the loop in writing.** Append commit hash, push time, first fetch
   showing the marker, crawl stamp, and the marker line as extracted. Search
   engine absence means nothing here; round 2 search returned zero results
   for the domain minutes after a working deploy. Direct fetch is the
   evidence.

Then the part text fetch can never do: Anthony opens the link in desktop
Chrome and rides. Section 5 explains why that step is a gate, with teeth.

## 4. Per-step commit, push, and gate sequence

Release runs as small steps, each step committed, pushed, and gated before
the next step starts. One giant snapshot carrying thirty employees work at
once makes every failure a thirty suspect hunt. Small steps keep the suspect
list short and the rollback story simple: the previous confirmed commit is
always a known good serving state.

For each step, in order:

1. **Scope the step.** One coherent change set, named in one line. Files
   owned, files touched, acceptance test stated before work starts.
2. **Build gate.** `npm run build` exits clean, `node --check` passes on
   every JS file touched. A red build stops the step here. Nothing pushes
   on a red build, ever.
3. **Screenshot gate.** Real player POV shots for the step, saved under
   `screenshots/` with stage names, each image viewed, visual bugs listed
   from what the image actually shows, fixes made, shots retaken. The gate
   passes when the screenshot looks right. Standing gate set: baseline POV,
   sand conversion POV, worm plus rider plus scarf behind and side, title
   and HUD, ability plus breach, pre-ship production build POV set. Where
   the VM has no WebGPU adapter, title and fallback shots run here, the
   exact adapter error gets recorded, and ride POV waits for Anthony
   desktop Chrome. Code inspection alone never passes a visual gate.
4. **Player path gate.** Boot from a cold load, through the title screen,
   through the click, into riding. Scripted shot mode and auto-start paths
   skip the exact code a player runs first, so they supplement this gate and
   never replace it. Section 5 is the receipt.
5. **Manifest gate.** Rebuild the manifest fresh, recount files and bytes,
   reconfirm exclusions, confirm UTF-8 cleanliness. Counts from an earlier
   step are history, not evidence.
6. **Provenance gate.** Head SHA rechecked with `list_commits`, per path
   sync base compared, divergence named or cleared, explicit overwrite
   intent recorded for any path that needs it.
7. **Push.** One snapshot commit for the step, message naming the step:

   ```text
   /opt/hatch/bin/github push-files --owner Anthonypop --repo DuneSandworm --branch main --message "<step name>" --source-dir /home/hatch/workspace/DuneSandworm --paths-file /tmp/dunesandworm-paths.nul
   ```

8. **Read back.** `list_commits` shows the new head, and the head SHA equals
   the confirmed provider SHA. Then the sync record gets its appended entry,
   temp file plus atomic replace.
9. **Deploy gate.** Changed-string check from section 3 against
   `https://dunesandworm.vercel.app`, with fetch times in HKT. Marker for
   this step present, crawl stamp fresh, sanity strings intact.
10. **Live visual gate.** The deployed URL opened in a real WebGPU Chrome,
    title to click to ride, POV screenshot viewed. Only then does the step
    count as shipped, and only then does the next step start.

Failure handling per gate: a failed gate stops the line. Fix inside the same
step, rerun the failed gate, and rerun every later gate the fix could
touch. A push that lands and then fails the deploy or live visual gate gets
a forward fix step or a CEO rollback call, with the failing evidence logged
either way. Skipping a gate to catch up schedule converts one step of risk
into every later step of risk, since each new step builds on an unverified
base.

## 5. Black scene release lesson

The evidence: after the max shaders pass, Anthony gameplay screenshot showed
HUD live, timer and speed running, and the 3D scene uniformly near-black
with a faint reddish vignette, from the title backdrop onward. Auto-start
before click rode along as a second bug. Round 3 stopped shader work on the
spot: upgrades on a black frame are banned until the scene renders.

What release verification had proven by then, and what it had not:

- The changed-string check proved the production domain served the new HTML.
  True, and worth proving. It said nothing about the render.
- The build passed. Vite bundles JS happily while WGSL stays unvalidated,
  and a runtime NaN sails through a green build. The round 3 audits found
  the class clearly: a NaN poisoned on the title screen reaching camera roll
  and the view matrix blacks every mesh at once, while DOM HUD stays alive
  and speed keeps counting. HUD alive plus scene black is a render path
  signature, and no HTML fetch can see it.
- QA shot mode rendered fine, because shot mode starts already started and
  bypasses the title screen path where the poison entered. The harness
  tested a door players never use, and the player door stayed broken.
- Title and fallback screenshots passed, because DOM screens render without
  WebGPU. They prove the shell. The game lives behind the click.

The lesson, as release rules:

1. **Serving is not working.** A marker string on the live domain closes the
   deploy question only. The release question closes when a player path
   screenshot from the deployed URL shows dunes, worm, and sky.
2. **Test the player path, cold.** Title screen, wait, click, ride, breach.
   Any harness mode that skips the title, auto-starts, or injects state is a
   supplement. The gate shot comes through the same door Anthony uses.
3. **Small steps, gated each.** The black scene arrived inside a thirty
   employee shader pass, so round 3 needed parallel audits across terrain,
   sky, post, camera, character, and main just to narrow the suspect list.
   Per-step pushes with a live visual gate after each step would have caught
   the black frame at the step that introduced it, with one suspect file set
   and a known good commit one step back.
4. **A black frame freezes feature work.** Fix rendering first, prove it
   with a POV shot, then resume. Polish on an invisible scene is waste, and
   every new change muddies the audit.
5. **Report limits in the same breath as results.** Round 2 did this right:
   text fetch proves HTML serving, bundle load and WebGPU boot need Chrome.
   Every release report keeps that pairing, so a green check never reads
   wider than the evidence behind it.

## Risks and requests for CEO

1. Marker planting needs index.html owner hands each release. Assign the
   marker line, or record a fallback changed string, before the push step.
2. The exact `git ls-files` manifest command inside this checkout still sits
   under the round 1 security flag. Approve it at push time, or agree the
   walk plus recount fallback out loud.
3. Ride POV and live visual gates need Anthony desktop Chrome or parent
   driving his Chrome. The VM has no WebGPU adapter, so release evidence
   from here covers build, manifest, provenance, and HTML serving. The
   render verdict waits for real Chrome, every step.
4. Binary assets stay out of snapshot pushes. A future GLB ship needs a
   fresh route decision before the step that wants it.
