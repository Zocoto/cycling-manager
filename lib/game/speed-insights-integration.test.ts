import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const rootLayout = readFileSync(join(process.cwd(), "app/layout.tsx"), "utf8");

describe("production performance telemetry", () => {
  it("keeps a single sampled reporter without a second analytics script", () => {
    expect(rootLayout.match(/<WebVitalsReporter \/>/g)).toHaveLength(1);
    expect(rootLayout).not.toContain("@vercel/speed-insights");
  });
});
