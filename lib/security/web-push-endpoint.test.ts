import { describe, expect, it } from "vitest";

import { isAllowedWebPushEndpoint } from "./web-push-endpoint";

describe("Web Push provider endpoints", () => {
  it.each([
    "https://fcm.googleapis.com/fcm/send/subscription-token",
    "https://updates.push.services.mozilla.com/wpush/v2/subscription-token",
    "https://push.services.mozilla.com/wpush/v2/subscription-token",
    "https://web.push.apple.com/subscription-token",
    "https://cloud.notify.windows.com/?token=sub%2Fscription",
    "https://edge.wns.windows.com/channel/subscription-token",
  ])("accepts %s", (endpoint) => {
    expect(isAllowedWebPushEndpoint(endpoint)).toBe(true);
  });

  it.each([
    "https://example.invalid/subscription",
    "http://fcm.googleapis.com/subscription",
    "https://fcm.googleapis.com",
    "https://fcm.googleapis.com:444/subscription",
    "https://fcm.googleapis.com./subscription",
    "https://fcm.googleapis.com/subscription#fragment",
    "https:// fcm.googleapis.com/subscription",
    "https://fcm.googleapis.com/subscription\n",
    "https://unrelated-push.apple.com/subscription",
    "https://web.push.apple.com.example.invalid/subscription",
    "https://user@web.push.apple.com/subscription",
    "https://web.push.apple.com/" + "x".repeat(2048),
  ])("rejects %s", (endpoint) => {
    expect(isAllowedWebPushEndpoint(endpoint)).toBe(false);
  });
});
