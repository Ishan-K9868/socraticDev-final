# The Architect · implementation and learning plan

## Outcome
A first-time learner should be able to draw a request path, diagnose a bottleneck from traffic, and justify a more resilient design under a budget. An experienced learner should be able to test a competing design with the same workload. Everything runs in the browser. No provider account, cloud resources, paid model, or backend is involved.

## Course design
Four levels each contain three suites. Every suite has a primer, a worked calculation, a misconception to avoid, a question with feedback, and three playable briefs. Start with a small change, then combine tools, then apply the concept under a different constraint. Lessons stay open so a learner can revisit foundations or jump ahead.

1. Foundations · trace a request, choose the right storage model, balance an application pool.
2. Scaling · exploit read locality, deliver media at the edge, absorb bursts with asynchronous work.
3. Reliability · offload reads safely, partition data, survive machine failures.
4. Advanced · control unwanted load, recover from coupled incidents, combine the course in three capstones.

## A session
1. Read the client story. Inspect the workload and its normal, peak and recovery windows. Learn what each target measures.
2. Build on the starter or start from scratch. Drag or tap equipment, connect ports or use ordered wiring, select a pool to change its size. All of these actions need a touch-friendly alternative.
3. Simulate deterministic traffic. Track requests per second, node load, waiting jobs, failures and response times. Pause, seek or skip to the report.
4. Diagnose with one concrete change. Compare a second trial against the first. A route has to work as a system, with no unused scoring shortcuts. Grade observed outcomes and constraints, not equality with a secret diagram.
5. Keep an individual draft, best score, completion record and most recent measurements locally. Continue to the next mission or clone the scenario into a free lab. Never issue Dojo XP for Architect practice.

## Build sequence and verification
- Engine first. Validate the topology independently from rendering. Use one block per pool, including replica groups and sharded stores. Model aggregate traffic rather than creating a timer per request.
- Author the course alongside the engine. Exercise every worked solution, require the initial layout to need work, test disconnected paths, cold caches, overload, replica restrictions, failover and queue conservation.
- Deliver a course index, responsive editor, progressive guides, simulator and debrief. Make the handbook available in the editor. Support keyboard operation, reduced motion, local recovery and narrow screens.
- Exercise the production frontend in Chromium. Test a beginner failure and recovery, advanced incidents, the lab, navigation, and saved work. Keep the route lazy and isolated from other learning modes.

The numbers are teaching assumptions, not provider pricing, cloud benchmarks or capacity-planning advice.

## Course map

Start in the Learning Hub at **The Architect** or open `/architect`. Click a suite guide for a three-step approach and self-check. Start with `/architect/hello` for the controls. Use `/architect/lab` to experiment. A learner can try every mission without finishing prerequisites.

| Suite | Missions in order | Question to answer before moving on |
| --- | --- | --- |
| 01 · The first request | Hello, internet → The missing notebook → The student budget | What does the client ask for, what runs the code and what survives a restart? |
| 02 · Storage choices | Photo vault → Find a phrase → Last seat | Does a user need a whole file, ranked matches or the current record? |
| 03 · Share the load | Lunch rush → Two quiet servers → Festival posters | How many healthy machines can clients actually reach? |
| 04 · The hot path | Short links → Type ahead → Live leaderboard | Which answers can be reused, and which machines still see every request? |
| 05 · Closer to the edge | Album launch → Clip premiere → Newsroom feed | When do edge hits change the 95th percentile? |
| 06 · Work in the background | Mail receipts → Absorb the burst → Render farm | When can you safely acknowledge work early, and how much room will the queue need? |
| 07 · Read at scale | Book catalogue → Profile visitors → Read your writes | How many operations must still use the primary? |
| 08 · Split the data | Millions of counters → Sensor readings → One very hot key | What happens when one partition fills first? |
| 09 · Stay online | Rolling restart → Protect the ledger → Zone blackout | How many machines survive each failure? |
| 10 · Protect capacity | Duplicate taps → Ticket window → Discovery search | Can unwanted work be removed before it competes for app slots? |
| 11 · Recovery drills | Empty cache → Workers on pause → Edge bypass | Which block must absorb the work during failure and throughout recovery? |
| 12 · Launch day | Stadium stream → Market at midnight → Orbital telemetry | Can the design complete all real work under simultaneous load, failures and cost limits? |

## Worked learning sequence

In **Lunch rush**, run the starter. In second nine, 130 requests arrive and the only application server has 100 slots. Thirty requests fail each second for eight seconds. Inspect the peak in the timeline, then trace the path. The database is receiving just 100 requests per second, comfortably below its 140 limit. Buying another database copy cannot fix the drop.

Add one app unit. Without a balancer the first machine still receives all 130 requests. Add the balancer, wire the route and run it again. The 200 app slots and 140 database slots can handle all 130 requests. The bill is 6 + 20 + 14 = 40 credits. Compare that against the 45-credit budget. In the lab, copy this design and raise the peak to 150. The new bottleneck is the database.

## Simulator contract

- Every design represents one ordered request path. Multiple units represent a pool behind one block. The editor permits incomplete drafts and rejects broken routes before starting a run. Auto-wiring only connects the blocks you picked.
- The engine processes aggregate requests in one-second batches. In the middle eight seconds, it applies the selected incident and competing traffic. CDN, cache and replica responses exit early. Remaining requests reach one destination. The gateway filters unwanted traffic which would otherwise occupy app capacity first.
- The queue accepts before workers drain. At every tick, previous backlog plus genuine arrivals equals finished work plus losses plus remaining backlog. A queued acknowledgment contributes to response time even if later processing fails. The delivery target catches unfinished jobs and lost writes.
- Service times and credit prices are fictional. Tail latency is the weighted 95th percentile across responses, including fast hits. A standby has zero additional normal throughput. For sharding, one partition can handle 140 operations per second. A skewed key limits throughput to 140 divided by the busiest partition share.
- The browser stores a draft, latest measurements and best passing cost per mission under `architect.v1.*`. A failed retry preserves an earlier completion. The lab has its own record. Undo covers up to 40 changes in the current session. Reset restores the starter, preserving achievements. No data is sent to a server by the simulator.
- Excluded from this model are arbitrary service graphs, real deployments, provider costs, replication timing, retries, consensus and network jitter. Outcomes illustrate trade-offs under stated assumptions.

## Extending and checking the course

A new mission needs a stable ID, brief, hint, takeaway, workload, starter and example. Keep the ID stable across edits so a saved draft reopens. Confirm the starter needs a decision, the guide is buildable using the visible tray and a correct alternative design can pass. For a new block, update the ordered registry, pricing, validation, simulation, trace explanation, art, palette and availability rules. Add a regression that fails without the mechanism.

From `frontend/` with dependencies installed, run the following checks. The browser test expects a running frontend and Python Playwright with Chromium.

```sh
node --experimental-strip-types --test --test-isolation=none e2e/architect.test.mjs
node_modules/.bin/eslint src/features/architect src/App.tsx src/pages/LearningHub.tsx
npm run build
npm run preview -- --host 127.0.0.1 --port 4194
# In a second terminal, also from frontend/
ARCHITECT_URL=http://127.0.0.1:4194/architect python e2e/architect.py
```

The model tests cover content completeness, invalid routes, all starter and worked designs, request conservation, alternate solutions, latency, outages and queue recovery. The browser test uses a fresh profile, opens every guide and assembles all 36 worked designs through the same controls a learner uses. It checks manual wiring, retry, replay, completion, persisted progress, the lab and a narrow viewport.
