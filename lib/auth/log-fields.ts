// Provider messages, hints and stack traces can contain personal data.
// Only keep machine-readable codes and HTTP status values in auth logs.
export function authLogFields(error: unknown) {
  const source = error && typeof error === "object" ? error : {};
  const code = "code" in source ? source.code : null;
  const status = "status" in source ? source.status : null;

  return {
    code: typeof code === "string" && /^[A-Za-z0-9_]{1,64}$/.test(code) ? code : "unknown",
    status: typeof status === "number" && Number.isInteger(status) && status >= 100 && status <= 599
      ? status : null,
  };
}
