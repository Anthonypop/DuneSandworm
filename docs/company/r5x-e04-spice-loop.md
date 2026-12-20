# E4 Spice Loop: Collect Loop and Spawn Ahead Rules

Scope: design note only. No code changed. Grounded in the current
`src/game/objectives.js` and `src/character/controller.js` constants.

## The loop in one line

See a bloom, ride the line to it, collect it, read the next bearing,
repeat. Twelve blooms inside 120 seconds wins. The clock running out
ends the run. Every rule below exists to keep that sentence true at
worm speed, with no dead air and no unfair spawns.

## Current baseline (keep)

| Piece | Value today | Why it works |
| --- | --- | --- |
| Active blooms | 5 | Choice without clutter. The rider always has a next target and a spare. |
| Goal and clock | 12 in 120 s | One collect every 10 s on average. Generous, so the run feels like riding, not rushing. |
| Collect radius | 7 m horizontal | Generous at 26 m/s cruise, 37.5 m/s sprint. Near misses still pay. |
| Hover height | 2.4 m over ground | Core sits in the rider eyeline. Ground ring sells the exact spot. |
| Beacon | 42 m column | Readable over a dune crest before the core is visible. |
| First scatter | 45, 72, 100, 128, 156 m | Opening view shows a chain leading away. First collect lands in about 3 s. |
| Respawn band | 95 to 175 m | 3.7 to 6.7 s of travel at cruise. Far enough to plan a line, close enough to stay hungry. |
| Spawn cone | facing plus or minus 0.55 rad | About 31 degrees each side. Inside a comfortable carve, never a U-turn. |
| Recycle distance | 280 m | A bloom left far behind rejoins ahead. |
| Nearest guidance | bearing plus distance to compass, nearest bloom burns brighter | The eye and the HUD agree on the same target. |
| Collect feedback | burst ring, flash, 8 shards, chime, HUD count | The payoff is instant and readable at speed. |
| End states | win lifts blooms gold with a volley, timeup dims and sinks them, R restarts with staggered spawn-in | Clear full stop, clean restart. |

Pacing check: with 5 blooms live and the nearest usually 45 to 100 m
out, a rider holding cruise collects roughly every 4 to 6 s when riding
the chain. The 10 s average budget leaves room for a missed line, a
breach, or a scenic detour. Keep the numbers. Fix placement quality,
not pacing.

## Spawn ahead rules (the design)

### 1. Ahead means ahead of travel, not just facing

Place blooms around a heading blended from facing and velocity. At
cruise the two agree. During a hard carve or a breach landing they can
differ, and the rider is travelling along velocity. Rule: heading =
velocity direction when speed is above 8 m/s, facing below that, with
a smooth blend between. A spawn must satisfy a forward dot product
above 0.75 against that heading, so nothing ever appears beside or
behind the rider.

### 2. Distance is time, clamped

Target travel time to a fresh spawn is 4 to 7 s at current speed,
clamped to the proven 95 to 175 m band. Slow rider, nearer spawn.
Sprinting rider, farther spawn, so the bloom never pops in under the
worm. First scatter keeps its fixed staggered distances, since the
opening chain is a teaching moment.

### 3. Cone narrows with speed

Half angle 0.55 rad at low speed, easing to 0.38 rad at sprint. Fast
riding gets targets near the current line. Slow riding gets wider
choices, which invites exploration when the clock pressure is low.
This also protects the turn budget: at full speed the worm turns
slower, so the spawn must ask for less turn.

### 4. Separation between blooms

A new spawn keeps at least 35 m from every other live bloom and at
least 0.18 rad of bearing from the nearest one. Today two respawns can
land almost on top of each other, which wastes one of the five slots
and makes the compass target ambiguous. Separation turns five blooms
into five real options spread across the cone.

### 5. Rejection sampling with a safe fallback

Try up to 8 candidate placements per spawn. Score each on cone fit,
separation, and ground slope. Take the first candidate that passes,
or the best scoring one after 8 tries. Never loop forever, never
allocate in the update path, never spawn inside the collect radius
plus a 20 m buffer. The fallback is the cone centre at mid band
distance, which is always legal.

### 6. Ground rules

Sample terrain height at the candidate point and set groundY from it,
as today. Reject candidates on extreme slope where the ring would
clip through a dune face or float off a crest edge. A bloom in a
trough is fine, since the 42 m beacon carries it. A bloom half buried
in a steep face reads as a bug, so slope is a placement input, not
just a visual one.

### 7. Recycle strays by bearing, not distance alone

Today a bloom only recycles past 280 m. A bloom 120 m directly behind
the rider is dead weight, and worse, it can become the nearest target
and point the compass backwards. New rule: recycle a bloom when it is
behind the travel heading (dot product below 0) and farther than 90 m,
or past 280 m in any direction. Recycled blooms respawn under the
same ahead rules. The five slots stay useful at all times.

### 8. Spawn-in is protected time

A fresh bloom plays its spawn-in pop and is collectable only after
spawnT passes 0.5. The respawn band already keeps spawns far away, so
this costs nothing in normal play. It guards the edge case where a
recycle lands near a rider who just turned, and it stops a double
collect from two blooms sharing one ride-through line in the same
frame cluster.

### 9. Collect test uses the travelled segment

Test the segment from last position to current position against the
7 m radius, instead of the current point alone. At 37.5 m/s and a
clamped 0.1 s step the rider moves 3.75 m per frame, so point tests
hold up today. The segment test keeps that guarantee through frame
hitches and future speed increases. One collect per bloom per frame,
and the win check still fires on the twelfth collect before any
respawn, as today.

### 10. Guidance has hysteresis

The compass and the bright nearest bloom switch target only when a
different bloom is at least 10 m closer, or the current target is
collected or recycled. Without this, two blooms at similar range swap
the highlight back and forth and the rider chases a flickering cue.
Stable guidance is what makes the loop feel like a line to ride.

### 11. Pity rule for a dry spell

If 20 s pass with no collect while playing, the next respawn or
recycle uses a narrower cone (half angle 0.30 rad) and the near end of
the distance band. No message, no visible mercy. The desert simply
offers a kinder line. This caps frustration without touching the goal
or the clock.

### 12. Endgame pressure stays visual

Inside 15 s the pulse quickens, as today. Placement does not get
harder. The last blooms obey the same ahead rules, so a loss reads as
"ran out of time" and never as "the game hid the last one behind me".
On win or timeup, spawning and recycling stop, end visuals play, and
restart replays the staggered first scatter from the rider position
and heading.

## Loop states

| State | Entry | Exit |
| --- | --- | --- |
| Scatter | Run start or restart | Five blooms placed, staggered spawn-in running |
| Hunt | Scatter placed | Collect, recycle, or clock end |
| Collect | Segment enters 7 m radius | Burst fires, count up, bloom respawns ahead, back to Hunt |
| Won | Twelfth collect | Gold lift and volley, R restarts |
| Timeup | Clock reaches zero | Blooms dim and sink, R restarts |

## Tuning table for implementation

| Constant | Value | Notes |
| --- | --- | --- |
| ACTIVE_BLOOMS | 5 | Unchanged |
| SPICE_GOAL / TIME_LIMIT | 12 / 120 s | Unchanged |
| COLLECT_RADIUS | 7 m | Segment test, horizontal |
| FIRST_DISTANCES | 45, 72, 100, 128, 156 m | Unchanged, staggered spawn-in 0.14 s apart |
| Respawn travel time | 4 to 7 s | Clamped to 95 to 175 m |
| Cone half angle | 0.55 rad slow, 0.38 rad sprint | Blend on speed01 |
| Forward dot minimum | 0.75 | Against blended travel heading |
| Min bloom separation | 35 m and 0.18 rad bearing | Checked on every placement |
| Placement tries | 8 | Then best score, then cone centre fallback |
| Recycle rule | Behind and over 90 m, or over 280 m | Respawn under ahead rules |
| Collectable after | spawnT above 0.5 | Spawn-in protection |
| Guidance hysteresis | 10 m | Compass and bright bloom |
| Pity trigger | 20 s without a collect | Cone 0.30 rad, near band |

## Acceptance checks

- Ride straight for 60 s: collects keep coming, no bloom ever spawns
  behind or beside the rider, compass never points backwards.
- Carve hard left and right at sprint: fresh spawns stay inside a
  turn the worm can actually make at that speed.
- Ignore one bloom and ride away: it recycles ahead once behind and
  past 90 m, and the five slots all stay in play.
- Screenshot at spawn moment: new bloom beacon visible, ring sitting
  clean on the sand, no overlap with another bloom.
- Full run at cruise pace: 12 collects land well inside 120 s, and a
  lazy run still finishes or fails on time alone, never on placement.
- Restart mid run and after win and timeup: staggered chain replays
  ahead of the current heading every time.

## Files touched

- `docs/company/r5x-e04-spice-loop.md` (this note) only. Game code
  untouched.
