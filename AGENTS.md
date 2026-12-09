<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

## Owner delivery preference

- For work the owner requests, proceed through implementation, verification and production deployment without asking for repeated step-by-step validation. This standing authorization covers normal delivery steps within the requested scope, not unrelated or broader mutations.
- Ask only for indispensable missing information or a genuine product arbitration. Platform permission requirements and production safety rules remain in force.

## Owner's generic test accounts

- `config/managed-test-accounts.json` records the twenty generic accounts explicitly identified by the owner on 2026-12-09. Use this registry when the owner refers to their generic test accounts, so they do not have to repeat the names.
- Resolve each director's current active team assignment before an operation. The last known team is a reference, not permission to modify a team after a change of manager.
- This registry identifies the scope of requested bulk work; it does not activate a recurring bot or authorize unrelated gameplay actions.
- When the owner requests full-season programmes for these accounts, plan every current rider toward 30 season race days, with at least 25 where the real calendar permits. Verify each rider's native projected total before declaring the account finished; a busy team calendar alone is insufficient.
- Preserve sponsor priorities and prefer Elite and world events for Elite or highly ranked teams, with their leading riders on the major events. When the owner changes priorities mid-operation, leave already completed accounts unchanged if requested.
- Audit sporting suitability separately from race-day totals: check the best relevant specialists against each major event, including hybrid profile variants and actual stage segments. Do not treat today's low form as a lasting handicap for an event several weeks away; plan recovery and use a realistic future condition assessment.
- Orient each rider's programme toward their actual strengths: climbers on mountain stages and suitable tours, puncheurs on hilly races, cobbled specialists on cobbles, rouleurs on time trials and rolling support, sprinters on genuine sprint opportunities. Assess useful secondary qualities and explicit support duties separately; never merge mountain and hills or use a blanket rating threshold to approve every terrain. Normalize route segments through the same native functions as the application before comparing profiles.

## Sponsor jersey assets

- Follow `Docs/sponsor-jersey-quality.md` for every sponsor jersey creation or edit.
- The sponsor identity must shape the jersey construction; do not paste a logo or wordmark over an unrelated generic design.
- Run `npm run sponsors:validate:strict` before committing sponsor assets.

## Production database availability

- Never run integration fixtures, temporary gameplay mutations, or migration rehearsals against the live Supabase project (`ikagfuchasnsakpouosg`), even inside a transaction ending in `ROLLBACK`. Rollback does not prevent locks, memory pressure, or downtime. Use an isolated test database.
- Production diagnostics must be read-only, bounded, and run one at a time. Avoid whole-table JSON aggregations and broad repeated scans. Stop expensive work immediately if SQL connectivity or service health deteriorates.
- Apply only the reviewed migrations required for the task. Do not combine a production migration with integration fixtures or benchmarks in the same transaction. Bound lock waits and query execution, inspect the outcome, and verify database health before promoting an application deployment.
- Following a SQL timeout or client disconnect, verify that the diagnostic transaction has ended. Cancel only an exactly identified task-owned diagnostic; never terminate player sessions or scheduled gameplay jobs indiscriminately.
- Do not report recovery or deployment as successful until database connectivity and the live application have both been verified. Check missed scheduled work and use the existing idempotent settlement paths for any confirmed catch-up.
