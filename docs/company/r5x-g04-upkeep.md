# Dept G4 upkeep audit: COMPANY.md and PROGRESS.md

Checked Dec 20, 2026, about 18:45 HKT. Read only audit. No edits made to either file. Fixes below are proposals for the CEO.

## Summary

COMPANY.md runs to Round 5 at line 142. PROGRESS.md stops at the pre-ship state of Round 1. The two files disagree on ship status, screenshot gates, roster size, and current method. PROGRESS.md needs a new section per round, or a dated archive split, before anyone trusts it as the log.

## PROGRESS.md stale lines

1. Line 3: "Updated Dec 20, 2026" with no time. COMPANY.md carries times to 18:43 HKT the same day. Add a time stamp on every update.
2. Lines 5 to 38: roster audit covers the original 30 only. Round 2, Round 3, and the 101 agent Round 5 have no roster rows. Evidence links point at Round 1 reports only, while docs/company now holds r2, r3, r5, and r5x reports.
3. Line 38: "Done prep, CEO pushes" for Employee 30. COMPANY.md line 90 records the v1 push done and read back, commit a7495f65058de4a4d6077c0761d9f3d1ac6a8f45. Close this row or mark it Round 1 only.
4. Line 40: "Nobody idle. Nobody duplicating" reads as current fact. It describes Round 1 integration. Date it or move it under a Round 1 heading.
5. Lines 42 to 53: "CEO integration done" lists Round 1 wiring with no round label. Later rounds changed the scene state, including the black scene in Round 3 and the Step 1 snow base in Round 5. Label the section Round 1 and add later sections.
6. Line 53: "npm run build passes. Preview server serves 200 on port 4173." No date, no commit. A reader cannot tell which tree passed. Add date and commit each time this claim is renewed.
7. Lines 55 to 59: screenshot gate status says Employees 27 and 28 "are attacking the harness from two angles now" and visual QA "stays honestly unpassed". COMPANY.md line 142 records the Step 1 screenshot gate passed in Anthony Chrome at 18:41 to 18:43 HKT, with W movement, track, and camera follow seen. Update this section with that pass and name the gates still open.
8. Line 65: "Tripo pair is ready for a title hero pass next." Round 3 line 135 holds Tripo with no render impact, and Round 5 work is one system at a time from the snow base. "Next" is stale. Restate the hold and its release condition.
9. Line 69: "All 30 employees delivered or working" is checked. The company is now 101 agents per COMPANY.md line 142. The checklist needs a Round 5 version.
10. Line 71: ride POV gates open, VM adapter null, needs Anthony desktop Chrome. Partly superseded by the Step 1 pass in Anthony Chrome. Split the line: Step 1 snow POV passed, sand and worm POV gates still open.
11. Line 72: GitHub push unchecked. COMPANY.md line 90 says pushed and read back, and line 142 names green base commit 25e6800. Check the box and record both commits with dates.
12. Line 73: Vercel verification unchecked. COMPANY.md line 90 says "Vercel check in progress", and the live title now reads as a Step 1 snowflow copy per the Dept F4 deploy note. Record the verified URL, check time, and which build it serves.
13. Line 74: README play link unchecked. README.md line 7 already carries the Vercel play link. Check the box.
14. Whole file: no entries for Round 2 max shaders, the Round 3 black scene, the debug tools at COMPANY.md line 138, or the Round 5 expansion. The log skips the three biggest events of the day.

## COMPANY.md stale lines

1. Line 4: "Playable v1 shipped" and "Vercel auto-deploys" sit in the goal line with no warning that v1 rendered a near-black scene, per line 130. Add a status line under the goal naming the current build, the green base commit, and the Step 1 state.
2. Lines 6 to 17: architecture decisions read as locked and current. Round 3 and Round 5 changed the method to copy Snow Flow first and rebuild one system at a time. Mark this block as Round 1 decisions and point to the current method at lines 132 and 142.
3. Lines 19 to 25: Waves A, B, C describe Round 1 staffing. No wave structure exists for the 70 new department agents. Add the department roster or a pointer to where it lives.
4. Line 62 to 69: polish backlog has no status marks. Several items, such as the snow word grep, conflict with the Step 1 snow base, where snow words are correct for now. Date the backlog and park items that wait for the sand step.
5. Line 77: report path rule says docs/company/NN-name.md. Rounds 2, 3, and 5 use r2, r3, r5, r5b, and r5x prefixes. Update the rule to name every live prefix and who owns each.
6. Lines 79 to 86: screenshot gates list six gates with no pass or fail state. Gate 1 baseline passed at Step 1. Add a status column with date and evidence path per gate.
7. Line 84: "Employees 27 and 28 own the screenshot harness." Round 5 gives QA and Screenshot to Department F. Name the current owners.
8. Line 90: "Vercel check in progress" is stale. The deploy has been fetched since, and the served build changed to the Step 1 copy. Replace with the verified result and time, or delete the clause.
9. Line 91: Round 2 plan says CEO "pushes v2, verifies Vercel serves the new build." Line 130 stopped the max shaders pass. Mark Round 2 as stopped, with the stop time and the condition for resuming.
10. Line 93: performance guard says ride POV shots need Anthony desktop Chrome. That happened for Step 1. Keep the VM adapter fact, add the Step 1 pass, and name which POV shots remain.
11. Lines 128 to 139: Round 3 has no outcome line. A reader cannot tell whether the black scene root cause was found, or whether safe mode and the debug panel shipped and passed. Add an outcome line with evidence.
12. Line 138: "Debug tools shipped with the fix" claims a fix with no commit, date, or gate result attached. Add commit and verification state.
13. Line 141 to 142: Round 5 expansion is one dense paragraph. It names 7 departments with no member list, no G department roster, and r5b reports that do not exist in docs/company yet. Expand into a roster table or link a roster file, and mark r5b as planned until files land.
14. Whole file: no Round 4 section. The jump from Round 3 to Round 5 invites confusion, and at least one r5 report already flags the missing step list. Add one line explaining the numbering, or renumber with a note.

## Cross file conflicts to resolve first

1. Ship status: PROGRESS.md lines 72 to 74 unchecked versus COMPANY.md lines 4 and 90 shipped. Resolve in PROGRESS.md with commits and times.
2. Screenshot gates: PROGRESS.md line 59 unpassed versus COMPANY.md line 142 Step 1 passed. Resolve with a per gate status list in both files, owned by Department F.
3. Headcount: PROGRESS.md line 69 says 30 employees, COMPANY.md line 142 says 101 agents. PROGRESS.md needs the new roster or a pointer.
4. Current scene: PROGRESS.md describes a wired sandworm game, COMPANY.md line 142 describes a snow scene base rebuilt one system at a time. State the current build plainly at the top of both files.

## Suggested upkeep routine

1. CEO updates PROGRESS.md at every gate, push, and round change, with time stamps.
2. Each round section in COMPANY.md ends with an outcome line: passed, stopped, or superseded, plus evidence.
3. Dept G runs this audit after each round and files it as r5x-g04-upkeep with a date suffix.
