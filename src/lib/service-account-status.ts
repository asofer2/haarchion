/**
 * Inspect FIREBASE_SERVICE_ACCOUNT_JSON without returning or logging the secret.
 */
export type ServiceAccountStatus = {
  present: boolean;
  valid: boolean;
  reason:
    | "ok"
    | "missing"
    | "placeholder"
    | "not_json"
    | "not_service_account_json";
};

function unwrapServiceAccountJson(raw: string): string {
  let value = raw.trim();
  if (
    (value.startsWith("'") && value.endsWith("'")) ||
    (value.startsWith('"') && value.endsWith('"') && !value.startsWith('{"'))
  ) {
    value = value.slice(1, -1).trim();
  }
  if (value.startsWith("{")) return value;
  try {
    const decoded = Buffer.from(value, "base64").toString("utf8").trim();
    if (decoded.startsWith("{")) return decoded;
  } catch {
    // Keep the original value; callers only learn that parsing failed.
  }
  return value;
}

export function inspectServiceAccountJson(
  raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON
): ServiceAccountStatus {
  const original = raw?.trim() || "";
  if (!original) {
    return { present: false, valid: false, reason: "missing" };
  }
  if (original === "[SENSITIVE]" || original === "SENSITIVE") {
    return { present: true, valid: false, reason: "placeholder" };
  }

  const value = unwrapServiceAccountJson(original);
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
    if (typeof parsed === "string") {
      parsed = JSON.parse(parsed);
    }
  } catch {
    return { present: true, valid: false, reason: "not_json" };
  }

  if (!parsed || typeof parsed !== "object") {
    return { present: true, valid: false, reason: "not_service_account_json" };
  }

  const account = parsed as {
    type?: unknown;
    project_id?: unknown;
    client_email?: unknown;
    private_key?: unknown;
  };
  const valid =
    account.type === "service_account" &&
    typeof account.project_id === "string" &&
    account.project_id.trim().length > 0 &&
    typeof account.client_email === "string" &&
    account.client_email.includes("@") &&
    typeof account.private_key === "string" &&
    account.private_key.includes("BEGIN");

  return {
    present: true,
    valid,
    reason: valid ? "ok" : "not_service_account_json",
  };
}

/** Shape-only diagnostics. Never includes secret contents. */
export function describeServiceAccountJsonShape(
  raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON
): Record<string, boolean | number | string> {
  const value = raw ?? "";
  const trimmed = value.trim();
  return {
    length: trimmed.length,
    startsWithBrace: trimmed.startsWith("{"),
    startsWithQuote: trimmed.startsWith('"') || trimmed.startsWith("'"),
    looksBase64: /^[A-Za-z0-9+/=\s]+$/.test(trimmed) && trimmed.length > 80,
    hasEscapedNewline: trimmed.includes("\\n"),
    hasActualNewline: value.includes("\n"),
  };
}
