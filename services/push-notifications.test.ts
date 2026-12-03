import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createAdmin: vi.fn(),
  sendNotification: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("web-push", () => ({
  default: { setVapidDetails: vi.fn(), sendNotification: mocks.sendNotification },
}));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: mocks.createAdmin }));

import { dispatchDuePushNotifications } from "./push-notifications";

afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllEnvs();
});

describe("Web Push dispatcher", () => {
  it("only sends to validated providers, bounds concurrent requests and preserves expiry handling", async () => {
    vi.stubEnv("WEB_PUSH_PUBLIC_KEY", "fixture-public");
    vi.stubEnv("WEB_PUSH_PRIVATE_KEY", "fixture-private");
    const subscriptions = Array.from({ length: 6 }, (_, index) => ({
      id: `device-${index}`,
      auth_user_id: "recipient",
      endpoint: `https://web.push.apple.com/device-${index}`,
      p256dh: "fixture-p256dh",
      auth_key: "fixture-auth",
      failure_count: 0,
    }));
    subscriptions.push({
      ...subscriptions[0],
      id: "legacy-untrusted",
      endpoint: "https://example.invalid/subscription",
    });
    const update = vi.fn().mockReturnValue({ eq: vi.fn().mockResolvedValue({ error: null }) });
    const lookup = {
      select: vi.fn().mockReturnThis(),
      in: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      returns: vi.fn().mockResolvedValue({ data: subscriptions, error: null }),
    };
    mocks.createAdmin.mockReturnValue({
      rpc: vi.fn().mockResolvedValue({
        data: [{
          notification_id: "message",
          recipient_auth_user_id: "recipient",
          notification_attempt_count: 1,
          notification_title: "Notification",
          notification_body: "Info",
          notification_action_href: "/jeu",
          notification_event_key: "fixture",
        }],
        error: null,
      }),
      from: vi.fn((table) => table === "push_subscriptions" ? { ...lookup, update } : { update }),
    });
    const requests: Array<{ complete: () => void; expire: () => void }> = [];
    mocks.sendNotification.mockImplementation(() => new Promise<void>((resolve, reject) => {
      requests.push({ complete: resolve, expire: () => reject({ statusCode: 410 }) });
    }));

    const dispatch = dispatchDuePushNotifications({ enqueueRaceLives: false });
    await vi.waitFor(() => expect(requests).toHaveLength(4));
    for (const request of requests) request.complete();
    await vi.waitFor(() => expect(requests).toHaveLength(6));
    requests[4].complete();
    requests[5].expire();

    await expect(dispatch).resolves.toMatchObject({ claimed: 1, sent: 1, retried: 0, cancelled: 0 });
    for (const [index, call] of mocks.sendNotification.mock.calls.entries()) {
      expect(call[0].endpoint).toBe(subscriptions[index].endpoint);
      expect(call[2]).toMatchObject({ timeout: 4_000, urgency: "normal" });
    }
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ is_active: false }));
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ status: "sent" }));
  });
});
