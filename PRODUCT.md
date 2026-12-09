# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

Installable PWA, used on a phone and a laptop. Mobile web, not native.

## Users

One University of Manitoba Mechanical Engineering student in the Mechatronics stream, planning the rest of their degree (2026–2030). The student is the only user today. Classmates in the same program may use it later, so avoid hard-wiring the owner into the interface where it costs little; the owner's record stays a data file (`data/me.json`), not UI copy.

Jobs, in the order they matter:
1. **Before registration:** decide next term's courses and sections, see clashes, pin the sections they'll register for.
2. **Long-range planning:** map every term to graduation, try summer and co-op terms, pick technical electives, see the earliest possible finish.
3. **Quick checks on the phone:** what's next, what a course needs or unlocks, this week's timetable.

## Product Purpose

Turn the program's prerequisite rules and the Registrar's real timetable into a plan that will actually work: one that respects prerequisites, offering seasons, credit-hour limits and section clashes. Success is registering each term without surprises and graduating at the earliest term the timetable truly allows.

## Positioning

Built on the real section-level timetable, not just the calendar's prerequisite list. It knows which lecture, lab and tutorial times collide (including alternating-week labs), proves the earliest graduation term with an exact solver, and shows where the department's own model plans break against the real schedule. Generic degree audits and the official model plans can't do this.

## Operating Context

- Used in short sessions on a phone and longer planning sessions on a laptop; plan syncs between them via Google sign-in (Firestore), and works offline.
- Yearly ritual each July: import the Registrar's public class-schedule `.xlsx` for the next Fall and Winter (`npm run import-schedule`), update `data/me.json`, push; GitHub Actions validates, tests and deploys to GitHub Pages.
- Until a term's timetable is published, future terms reuse the latest same-season schedule and are labelled "Forecast times".

## Capabilities and Constraints

- Views: Terms board (drag-and-drop, phone menu, week view with section pinning), Auto-plan (2–3 alternatives), Electives (Mechatronics stream tracker), Models (Model A/B/4-year overlays), prerequisite Graph, Priority ranking.
- Rules: 4–5 courses and at most 18 credit hours per term; prerequisites/co-requisites; Fall-only/Winter-only courses; 5 technical electives with at least 3 from the Mechatronics stream; MECH 4234/4236/4238 need a department waiver (MECH 3550 is cancelled).
- Terminology: term codes YYYY10/50/90 (Winter/Summer/Fall); "ch" = credit hours; sections A01 (lecture), B01 (lab), T01 (tutorial).
- Stack: Vite + React + TypeScript, static hosting at `/degree-planner/` on GitHub Pages; no server beyond Firebase.
- Explanations are in plain words for an 18-year-old with no web background (problems, README).

## Evidence on Hand

- Real data: `data/courses.json` (60 courses), `data/program.json` (rules and official models), `data/sections/202690.json` and `202710.json` (2026–27 timetable), `data/me.json` (the owner's record).
- No testimonials, users or metrics beyond the owner; none should be invented.

## Product Principles

1. **Truth over optimism.** Never show a plan as fine when the real timetable says otherwise; say why, in plain words.
2. **Next term first.** The registration decision is the most frequent and highest-stakes job; it must be fastest to reach.
3. **Works where the student is.** Phone-first, offline-capable, same plan on every device.
4. **Personal now, shareable later.** Keep the owner's specifics in data files, not in the interface.

## Accessibility & Inclusion

No specific requirement beyond good practice: sufficient contrast in light and dark modes, readable text sizes on phones, touch and keyboard operability, and status never shown by colour alone.
