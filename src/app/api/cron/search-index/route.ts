import { del, list, put } from "@vercel/blob";
import { NextRequest, NextResponse } from "next/server";
import { getCachedFirestoreArchive } from "@/lib/archive-server";
import { buildSearchSnapshot } from "@/lib/search-snapshot";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const STABLE_PATHNAME = "search-index.json";
const VERSIONED_PREFIX = "search-index-";
/** Keep the current and previous versioned snapshots, prune the rest. */
const KEEP_VERSIONED = 2;

function authorized(request: NextRequest): boolean {
  const secret =
    process.env.CRON_SECRET?.trim() ||
    process.env.AGENT_CRON_SECRET?.trim();
  if (!secret) return false;
  return request.headers.get("authorization") === `Bearer ${secret}`;
}

/**
 * Hourly cron: rebuild the slim search snapshot from the shared archive
 * and publish it to Vercel Blob (CDN) for client-side search.
 *
 * The versioned file is written first; only then is the stable file the
 * client fetches overwritten, so a failed run leaves the previous
 * snapshot in place. Requires a Blob store connected to the project
 * (BLOB_READ_WRITE_TOKEN) — without it this returns 503 and the client
 * keeps falling back to /api/search.
 */
export async function GET(request: NextRequest) {
  if (!authorized(request)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!process.env.BLOB_READ_WRITE_TOKEN?.trim()) {
    return NextResponse.json(
      {
        error: "blob_not_configured",
        detail:
          "Connect a Vercel Blob store to the project so BLOB_READ_WRITE_TOKEN is set.",
      },
      { status: 503 }
    );
  }

  try {
    const archive = await getCachedFirestoreArchive();
    const snapshot = buildSearchSnapshot(archive);
    const body = JSON.stringify(snapshot);

    const versioned = await put(
      `${VERSIONED_PREFIX}${snapshot.hash}.json`,
      body,
      {
        access: "public",
        addRandomSuffix: false,
        allowOverwrite: true,
        contentType: "application/json",
        cacheControlMaxAge: 60 * 60,
      }
    );

    const stable = await put(STABLE_PATHNAME, body, {
      access: "public",
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: "application/json",
      // Short CDN cache so a fresh hourly snapshot is picked up quickly;
      // the client also checks generatedAt and falls back if stale.
      cacheControlMaxAge: 300,
    });

    // Prune old versioned snapshots, keeping the newest few as rollback.
    try {
      const { blobs } = await list({ prefix: VERSIONED_PREFIX });
      const stale = blobs
        .filter((blob) => blob.pathname !== STABLE_PATHNAME)
        .sort((a, b) => b.uploadedAt.getTime() - a.uploadedAt.getTime())
        .slice(KEEP_VERSIONED);
      if (stale.length > 0) {
        await del(stale.map((blob) => blob.url));
      }
    } catch (error) {
      console.warn("search-index prune failed", error);
    }

    return NextResponse.json({
      ok: true,
      generatedAt: snapshot.generatedAt,
      hash: snapshot.hash,
      people: snapshot.people.length,
      productions: snapshot.productions.length,
      characters: snapshot.characters.length,
      bytes: Buffer.byteLength(body),
      url: stable.url,
      versionedUrl: versioned.url,
    });
  } catch (error) {
    console.warn("search-index cron failed", error);
    return NextResponse.json(
      { error: "search_index_failed" },
      { status: 500 }
    );
  }
}
