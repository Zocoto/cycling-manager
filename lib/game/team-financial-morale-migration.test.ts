import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  "supabase/migrations/20261201160017_add_team_financial_morale.sql", "utf8",
).replaceAll("\r", "");

describe("financial morale migration isolation", () => {
  it("keeps financial settlement and existing DF calculation functions untouched", () => {
    expect(migration).not.toMatch(/(?:update|insert into|delete from)\s+public\.team_finance_transactions/i);
    expect(migration).not.toMatch(/update\s+public\.team_seasons/i);
    expect(migration).not.toMatch(/create(?: or replace)? function public\.settle_current_team_finances/i);
    expect(migration).toContain("private.get_team_financial_morale_due_credits(");
    expect(migration).toContain("Unexpected financial director projection definition.");
  });

  it("does not run morale or historical catch-ups while installing the schema", () => {
    const topLevel = migration.replace(/\$([a-z_]*)\$[\s\S]*?\$\1\$/g, "");
    expect(topLevel).not.toMatch(/select\s+(?:public|private)\.(?:settle|apply)/i);
    expect(topLevel).not.toMatch(/(?:update|insert into)\s+public\.rider_/i);
    expect(topLevel).toContain("insert into private.team_financial_morale_control");
    expect(topLevel).toContain("(now() at time zone 'Europe/Paris')::date + 1");
  });

  it("limits the public API to a service-only clock with protected private ledgers", () => {
    expect(migration).toContain("create function public.settle_due_team_financial_morale()");
    expect(migration).toContain("grant execute on function public.settle_due_team_financial_morale() to service_role;");
    expect(migration.match(/enable row level security;/g)).toHaveLength(3);
    expect(migration).toContain("set lock_timeout = '500ms' set statement_timeout = '12s'");
    expect(migration).toContain("notify pgrst, 'reload schema';");
  });
});
