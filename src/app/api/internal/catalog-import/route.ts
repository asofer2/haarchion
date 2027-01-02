import { NextRequest, NextResponse } from "next/server";
import { getAuth } from "firebase-admin/auth";
import { isSiteAdmin } from "@/lib/admin";
import { getFirebaseAdminApp } from "@/lib/firebase-admin";
import { runPublishedCatalogImport } from "@/lib/import-published-catalog";
import { inspectServiceAccountJson } from "@/lib/service-account-status";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

async function adminFromRequest(request: NextRequest) {
  const header = request.headers.get("authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) return null;

  const app = getFirebaseAdminApp();
  if (!app) return null;

  try {
    const decoded = await getAuth(app).verifyIdToken(token);
    const admin = isSiteAdmin({
      uid: decoded.uid,
      displayName: typeof decoded.name === "string" ? decoded.name : undefined,
      email: decoded.email,
    });
    return admin ? decoded : null;
  } catch {
    return null;
  }
}

function unauthorized() {
  return NextResponse.json(
    { ok: false, error: "unauthorized" },
    { status: 401, headers: { "Cache-Control": "private, no-store" } }
  );
}

/**
 * One-time published-catalog import. Public visitors cannot trigger this:
 * a verified site-admin Firebase ID token is required.
 *
 * POST { "write": false } dry-runs. POST { "write": true } commits.
 */
export async function POST(request: NextRequest) {
  const admin = await adminFromRequest(request);
  if (!admin) return unauthorized();

  const credential = inspectServiceAccountJson();
  if (!credential.present || !credential.valid) {
    return NextResponse.json(
      {
        ok: false,
        error: "service_account_unusable",
        credential: {
          present: credential.present,
          valid: credential.valid,
          reason: credential.reason,
        },
      },
      { status: 503, headers: { "Cache-Control": "private, no-store" } }
    );
  }

  let write = false;
  try {
    const body = (await request.json()) as { write?: unknown };
    write = body?.write === true;
  } catch {
    write = false;
  }

  try {
    const report = await runPublishedCatalogImport({ write });
    return NextResponse.json(
      { ok: true, report },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "import_failed";
    return NextResponse.json(
      { ok: false, error: message },
      { status: 500, headers: { "Cache-Control": "private, no-store" } }
    );
  }
}

export async function GET(request: NextRequest) {
  const admin = await adminFromRequest(request);
  if (!admin) return unauthorized();
  return NextResponse.json(
    { ok: false, error: "use_post" },
    { status: 405, headers: { "Cache-Control": "private, no-store" } }
  );
}
