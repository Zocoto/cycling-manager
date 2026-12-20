"use client";

import { useEffect } from "react";
import { useReportWebVitals } from "next/web-vitals";
import { normalizePerformanceRoute } from "@/lib/performance/samples";

type ReportWebVitalsCallback = Parameters<typeof useReportWebVitals>[0];

type BufferedMetric = {
  name: string;
  value: number;
  pathname: string;
  viewportWidth: number;
};

const SAMPLE_STORAGE_KEY = "cyclostratege:web-vitals:sampled:v2";
const SAMPLE_RATE = 0.1;
const CORE_METRICS = new Set(["LCP", "INP", "CLS", "TTFB"]);
const bufferedMetrics: BufferedMetric[] = [];
let flushTimer: number | null = null;

function isSampledSession() {
  try {
    const stored = window.sessionStorage.getItem(SAMPLE_STORAGE_KEY);
    if (stored !== null) return stored === "1";
    const sampled = Math.random() < SAMPLE_RATE;
    window.sessionStorage.setItem(SAMPLE_STORAGE_KEY, sampled ? "1" : "0");
    return sampled;
  } catch {
    return false;
  }
}

function flushMetrics() {
  if (flushTimer !== null) {
    window.clearTimeout(flushTimer);
    flushTimer = null;
  }
  if (bufferedMetrics.length === 0) return;

  const body = JSON.stringify({ metrics: bufferedMetrics.splice(0) });
  if (navigator.sendBeacon?.("/api/monitoring/web-vitals", body)) return;

  void fetch("/api/monitoring/web-vitals", {
    method: "POST",
    body,
    keepalive: true,
    headers: { "content-type": "text/plain;charset=UTF-8" },
  }).catch(() => { /* Telemetry must not surface network failures in the UI. */ });
}

const bufferWebVital: ReportWebVitalsCallback = (metric) => {
  if (!CORE_METRICS.has(metric.name) || !isSampledSession()) return;

  bufferedMetrics.push({
    name: metric.name,
    value: metric.value,
    pathname: normalizePerformanceRoute(window.location.pathname),
    viewportWidth: window.innerWidth,
  });

  if (bufferedMetrics.length >= 10) { flushMetrics(); return; }

  if (flushTimer === null) {
    flushTimer = window.setTimeout(flushMetrics, 5_000);
  }
};

export function WebVitalsReporter() {
  useReportWebVitals(bufferWebVital);

  useEffect(() => {
    const flushWhenHidden = () => {
      if (document.visibilityState === "hidden") flushMetrics();
    };
    document.addEventListener("visibilitychange", flushWhenHidden);
    return () => {
      document.removeEventListener("visibilitychange", flushWhenHidden);
      flushMetrics();
    };
  }, []);

  return null;
}
