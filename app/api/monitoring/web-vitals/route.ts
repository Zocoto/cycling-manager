import { after } from "next/server";
import { parseWebPerformanceSample } from "@/lib/performance/samples";
import { hashPublicActivityClient } from "@/lib/security/public-activity-client";
import { persistPerformanceSamples } from "@/services/performance-monitoring";

const MAX_BODY_BYTES = 16_000;

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return new Response(null, { status: 403 });
  if (Number(request.headers.get("content-length")) > MAX_BODY_BYTES) return new Response(null, { status: 413 });
  const reader = request.body?.getReader();
  if (!reader) return new Response(null, { status: 400 });
  const decoder = new TextDecoder();
  let bytes = 0;
  let rawBody = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_BODY_BYTES) {
        void reader.cancel().catch(() => undefined);
        return new Response(null, { status: 413 });
      }
      rawBody += decoder.decode(value, { stream: true });
    }
    rawBody += decoder.decode();
  } catch {
    return new Response(null, { status: 400 });
  } finally {
    reader.releaseLock();
  }
  let input: unknown;
  try { input = JSON.parse(rawBody); } catch { return new Response(null, { status: 400 }); }
  const rawMetrics = input && typeof input === "object" && "metrics" in input ? (input as { metrics: unknown }).metrics : null;
  if (!Array.isArray(rawMetrics) || rawMetrics.length > 10) return new Response(null, { status: 400 });
  const samples = rawMetrics.flatMap((metric) => {
    const sample = parseWebPerformanceSample(metric);
    return sample ? [sample] : [];
  });
  if (!samples.length) return new Response(null, { status: 400 });
  const clientHash = hashPublicActivityClient(request.headers, "web-vitals");
  after(() => persistPerformanceSamples(samples, clientHash));
  return new Response(null, { status: 204 });
}
