# 30 Release Engineer: release prep

Status: prep done, push held. CEO gives the push order after screenshot gates.
Date checked: 2026-12-20 HKT.

## Target

- Repo: Anthonypop/DuneSandworm
- Branch: main
- Head SHA verified with the GitHub connector read tool list_commits: 3399b8e938b1c8cf5fac44f7e2a7f0f6bf6f8088
- Head commit message: Initial commit
- Remote root listing at that SHA holds one file: README.md, 14 bytes, text "# DuneSandworm"
- Local README.md will replace that remote README.md. CEO push order should state explicit overwrite intent for README.md. Every other selected path is absent remotely at that SHA.
- No adjacent sync record exists yet at /home/hatch/workspace/DuneSandworm.muse-github-snapshot-sync.json. After a confirmed push, append the confirmed commit SHA and exact submitted paths there, using a temporary file plus atomic replace, per the snapshot guide. Sync metadata stays out of the snapshot.

## Manifest

- Manifest file: /tmp/dunesandworm-paths.nul
- Format: NUL delimited repository relative paths, ending in NUL, stored outside the source directory.
- File count at prep time: 143
- Total content size at prep time: 1255554 bytes, about 1.20 MiB
- Manifest size at prep time: 3889 bytes
- Limits from the snapshot guide: at most 2000 files, at most 16 MiB of UTF-8 content, manifest at most 1 MiB. Prep totals sit well inside all three.
- Checks run on every selected file: bytes read, zero NUL bytes found, UTF-8 decode passed for all files. No binary files in the selection.
- Exclusions confirmed absent from the manifest: screenshots/, public/models/ including its GLB files, node_modules/, dist/, image and video extensions, sync record files.
- .gitignore already covers node_modules/, dist/, screenshots/, public/models/, and image and video extensions, so the guide selection and this prep selection align.

Rebuild the manifest at push time, since Wave C reports and fixes will change the file set. Exact rebuild command from the snapshot guide:

```text
git -C /home/hatch/workspace/DuneSandworm ls-files --cached --others --exclude-standard -z -- . ':(glob,exclude)**/*.muse-github-snapshot-sync.json' ':(glob,exclude)**/*.muse-github-snapshot-sync.json.tmp-*' > /tmp/dunesandworm-paths.nul
```

Blocker note: a security check flagged running git or package commands inside this checkout, so the prep manifest was built by a plain file walk applying the .gitignore rules, with byte and UTF-8 checks on each selected file. CEO approval is needed before running the exact git ls-files command above inside the checkout at push time. The walk result matches the tracked plus unignored untracked intent, and the push CLI validates the full snapshot before writing in any case.

## Vercel config

vercel.json reads:

```json
{
  "buildCommand": "npm run build",
  "outputDirectory": "dist",
  "framework": "vite"
}
```

Verdict: sane for this Vite app. package.json defines build as vite build, vite.config.js uses the default dist output, index.html sits at the repo root, and package-lock.json is in the selection for a reproducible install. No rewrites are needed for a single page game with no client routes.

## Exact push command, held for CEO order

Before running it: recheck main head still equals 3399b8e938b1c8cf5fac44f7e2a7f0f6bf6f8088 with list_commits, rebuild the manifest, confirm counts and exclusions again, and confirm explicit overwrite intent for README.md.

```text
/opt/hatch/bin/github push-files --owner Anthonypop --repo DuneSandworm --branch main --message "Ship Sandworm v1: rideable worm, sand dunes, spice collection" --source-dir /home/hatch/workspace/DuneSandworm --paths-file /tmp/dunesandworm-paths.nul
```

After provider confirmation: record the confirmed full commit SHA in the adjacent sync record, read main back with list_commits, and verify the new head matches the confirmed SHA.

## Vercel verification after push

- Project dashboard: https://vercel.com/anthonypops-projects/dunesandworm
- Expected production URL to verify: https://dunesandworm.vercel.app
- Verify steps: dashboard shows a deployment for the new commit reaching Ready, production URL returns the game page, boot screen appears with the SANDWORM title, and a WebGPU capable Chrome reaches the click to ride prompt. Report the deployment status and live URL with the time checked.

## Risks and requests for CEO

- Push order should include explicit overwrite intent for the remote README.md.
- Approval is needed to run the exact git ls-files manifest command inside the checkout, per the blocker note above. The alternative is shipping with the walk built manifest after a fresh recount.
- Employees 27 and 28 reports were absent at prep time, so counts will move. Final counts come from the push time rebuild.
- public/models GLB files stay local under the current .gitignore. If a Tripo model ships later, the binary file limit in the snapshot guide needs a fresh decision, since snapshot pushes carry UTF-8 files only.
