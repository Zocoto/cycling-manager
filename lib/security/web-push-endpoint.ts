const EXACT_PROVIDER_HOSTS = new Set([
  "fcm.googleapis.com",
  "push.services.mozilla.com",
  "updates.push.services.mozilla.com",
]);

const PROVIDER_DOMAINS = [
  "push.apple.com",
  "notify.windows.com",
  "wns.windows.com",
];

const DNS_LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const ENDPOINT_AUTHORITY = /^https:\/\/([A-Za-z0-9.-]+)\/.+/;
const INVALID_URL_CHARACTER = /[^\x21-\x7e]|[\\#<>"]/;

/** Match the authority as sent, without normalizing credentials, ports or escapes. */
export function isAllowedWebPushEndpoint(value: unknown): value is string {
  if (
    typeof value !== "string" ||
    value.length > 2048 ||
    INVALID_URL_CHARACTER.test(value)
  ) return false;

  const hostname = ENDPOINT_AUTHORITY.exec(value)?.[1]?.toLowerCase();
  if (!hostname || hostname.length > 253 || !hostname.split(".").every(label => DNS_LABEL.test(label))) {
    return false;
  }

  return EXACT_PROVIDER_HOSTS.has(hostname) ||
    PROVIDER_DOMAINS.some(domain => hostname === domain || hostname.endsWith(`.${domain}`));
}
