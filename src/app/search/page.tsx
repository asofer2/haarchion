"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { PersonCard } from "@/components/PersonCard";
import { ProductionCard } from "@/components/ProductionCard";
import { useArchive } from "@/hooks/useArchive";
import { searchCloudCatalog } from "@/lib/data";
import {
  mergeCloudSearch,
  SEARCH_SCOPE_LABELS,
  SEARCH_SCOPE_LIST,
  searchArchive,
  searchResultCount,
  type SearchResults,
  type SearchScope,
} from "@/lib/search";
import {
  isSearchSnapshotFresh,
  loadSearchSnapshot,
  searchSnapshot,
  type LoadedSearchSnapshot,
  type SearchSnapshot,
} from "@/lib/search-snapshot";
import type { Person, Production } from "@/lib/types";

/**
 * Stage 3 flag: when NEXT_PUBLIC_SEARCH_INDEX_URL points at the hourly
 * slim snapshot on Vercel Blob/CDN, search runs locally against it and
 * /api/search is only a fallback (download failed or snapshot stale).
 * Unset = previous behavior, every keystroke hits /api/search.
 */
const SEARCH_INDEX_URL = process.env.NEXT_PUBLIC_SEARCH_INDEX_URL?.trim();

const EMPTY: SearchResults = {
  people: [],
  series: [],
  films: [],
  productions: [],
};

function scopedResults(
  all: SearchResults,
  scope: SearchScope
): SearchResults {
  if (scope === "all") return all;
  if (scope === "people") {
    return { ...EMPTY, people: all.people };
  }
  if (scope === "series") {
    return { ...EMPTY, series: all.series };
  }
  if (scope === "films") {
    return { ...EMPTY, films: all.films };
  }
  // «הפקות» — כל סוגי ההפקות יחד
  return {
    ...EMPTY,
    productions: [...all.series, ...all.films, ...all.productions].sort(
      (a, b) => b.year - a.year || a.title.localeCompare(b.title, "he")
    ),
  };
}

export default function SearchPage() {
  return (
    <Suspense fallback={<p className="notice">טוען…</p>}>
      <SearchPageInner />
    </Suspense>
  );
}

function SearchPageInner() {
  const { data, loading, error } = useArchive();
  const searchParams = useSearchParams();
  const [q, setQ] = useState(searchParams.get("q") || "");
  const [scope, setScope] = useState<SearchScope>("all");
  const [cloud, setCloud] = useState<{
    people: Person[];
    productions: Production[];
  }>({ people: [], productions: [] });
  const [catalog, setCatalog] = useState<{
    people: Person[];
    productions: Production[];
  }>({ people: [], productions: [] });
  const [cloudPending, setCloudPending] = useState(false);
  const [catalogPending, setCatalogPending] = useState(false);
  // undefined = still downloading, null = unavailable/stale, use fallback
  const [snapshot, setSnapshot] = useState<
    LoadedSearchSnapshot | null | undefined
  >(SEARCH_INDEX_URL ? undefined : null);

  useEffect(() => {
    if (!SEARCH_INDEX_URL) return;
    let cancelled = false;
    void fetch(SEARCH_INDEX_URL, { headers: { Accept: "application/json" } })
      .then(async (res) => {
        if (!res.ok) throw new Error(`search index ${res.status}`);
        return (await res.json()) as SearchSnapshot;
      })
      .then((raw) => {
        if (cancelled) return;
        const loaded = loadSearchSnapshot(raw);
        setSnapshot(
          isSearchSnapshotFresh(loaded.generatedAt) ? loaded : null
        );
      })
      .catch(() => {
        if (!cancelled) setSnapshot(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const term = q.trim();
    let cancelled = false;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      if (term.length < 2) {
        setCloud({ people: [], productions: [] });
        setCatalog({ people: [], productions: [] });
        setCloudPending(false);
        setCatalogPending(false);
        return;
      }
      setCloud({ people: [], productions: [] });
      setCatalog({ people: [], productions: [] });
      setCloudPending(true);
      // Snapshot search is local; only hit /api/search as fallback once
      // we know the snapshot is unavailable or stale.
      setCatalogPending(snapshot === null || snapshot === undefined);
      void searchCloudCatalog(term)
        .then((found) => {
          if (!cancelled) setCloud(found);
        })
        .finally(() => {
          if (!cancelled) setCloudPending(false);
        });
      if (snapshot !== null) return;
      void fetch(`/api/search?q=${encodeURIComponent(term)}`, {
        headers: { Accept: "application/json" },
        signal: controller.signal,
      })
        .then(async (res) => {
          if (!res.ok) return { people: [], productions: [] };
          return (await res.json()) as {
            people?: Person[];
            productions?: Production[];
          };
        })
        .then((found) => {
          if (cancelled) return;
          setCatalog({
            people: found.people || [],
            productions: found.productions || [],
          });
        })
        .catch(() => undefined)
        .finally(() => {
          if (!cancelled) setCatalogPending(false);
        });
    }, term.length < 2 ? 0 : 300);
    return () => {
      cancelled = true;
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [q, snapshot]);

  const allResults = useMemo(() => {
    const base = data ? searchArchive(data, q) : EMPTY;
    // Same 40+40 cap and merge order as /api/search, so results and
    // ordering match the server search this replaces.
    const fromSnapshot = snapshot
      ? (() => {
          const found = searchSnapshot(snapshot, q);
          return {
            people: found.people.slice(0, 40),
            productions: [
              ...found.films,
              ...found.series,
              ...found.productions,
            ].slice(0, 40),
          };
        })()
      : catalog;
    return mergeCloudSearch(mergeCloudSearch(base, fromSnapshot), cloud);
  }, [catalog, cloud, data, q, snapshot]);

  const results = useMemo(
    () => scopedResults(allResults, scope),
    [allResults, scope]
  );

  const total = searchResultCount(allResults);
  const productionCount =
    allResults.series.length +
    allResults.films.length +
    allResults.productions.length;
  const hasQuery = q.trim().length > 0;

  if (loading && !data) return <p className="notice">טוען…</p>;
  if (error || !data) return <p className="form-error">{error || "שגיאה"}</p>;

  return (
    <>
      <h1 className="page-title">חיפוש</h1>
      <p className="notice" style={{ marginBottom: "1rem" }}>
        חיפוש בכל הארכיון — אישים, סדרות, סרטים והפקות.
      </p>
      <div className="search-box" style={{ marginBottom: "1rem" }}>
        <label>
          חיפוש באישים, בסדרות, בסרטים ובהפקות
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="למשל: מדבב, שחקן, פאודה, אלמגור…"
            autoFocus
          />
        </label>
      </div>

      <div className="chip-row" style={{ marginBottom: "1.25rem" }}>
        {SEARCH_SCOPE_LIST.map((key) => {
          const count =
            key === "all"
              ? total
              : key === "people"
                ? allResults.people.length
                : key === "series"
                  ? allResults.series.length
                  : key === "films"
                    ? allResults.films.length
                    : productionCount;
          return (
            <button
              key={key}
              type="button"
              className={`chip chip-btn ${scope === key ? "on" : ""}`}
              onClick={() => setScope(key)}
            >
              {SEARCH_SCOPE_LABELS[key]}
              {hasQuery ? ` (${count})` : ""}
            </button>
          );
        })}
      </div>

      {!hasQuery ? (
        <p className="muted">הקלידו שם, כותרת, ז׳אנר או שם דמות כדי לחפש.</p>
      ) : total === 0 && (cloudPending || catalogPending) ? (
        <p className="muted">מחפש…</p>
      ) : total === 0 ? (
        <p className="muted">לא נמצאו תוצאות ל«{q.trim()}».</p>
      ) : searchResultCount(results) === 0 ? (
        <p className="muted">אין תוצאות במסנן זה — נסו «הכול».</p>
      ) : (
        <>
          {(scope === "all" || scope === "people") &&
            results.people.length > 0 && (
              <section className="section" style={{ marginTop: "1rem" }}>
                <div className="section-head">
                  <h2>אישים</h2>
                  <p>{results.people.length}</p>
                </div>
                <div className="grid-cards">
                  {results.people.map((person) => (
                    <PersonCard key={person.id} person={person} />
                  ))}
                </div>
              </section>
            )}

          {scope === "all" && results.series.length > 0 && (
            <section className="section">
              <div className="section-head">
                <h2>סדרות</h2>
                <p>{results.series.length}</p>
              </div>
              <div className="grid-cards">
                {results.series.map((production) => (
                  <ProductionCard
                    key={production.id}
                    production={production}
                  />
                ))}
              </div>
            </section>
          )}

          {scope === "all" && results.films.length > 0 && (
            <section className="section">
              <div className="section-head">
                <h2>סרטים</h2>
                <p>{results.films.length}</p>
              </div>
              <div className="grid-cards">
                {results.films.map((production) => (
                  <ProductionCard
                    key={production.id}
                    production={production}
                  />
                ))}
              </div>
            </section>
          )}

          {scope === "all" && results.productions.length > 0 && (
            <section className="section">
              <div className="section-head">
                <h2>הפקות נוספות</h2>
                <p>{results.productions.length}</p>
              </div>
              <div className="grid-cards">
                {results.productions.map((production) => (
                  <ProductionCard
                    key={production.id}
                    production={production}
                  />
                ))}
              </div>
            </section>
          )}

          {scope === "series" && (
            <section className="section" style={{ marginTop: "1rem" }}>
              <div className="section-head">
                <h2>סדרות</h2>
                <p>{results.series.length}</p>
              </div>
              <div className="grid-cards">
                {results.series.map((production) => (
                  <ProductionCard
                    key={production.id}
                    production={production}
                  />
                ))}
              </div>
            </section>
          )}

          {scope === "films" && (
            <section className="section" style={{ marginTop: "1rem" }}>
              <div className="section-head">
                <h2>סרטים</h2>
                <p>{results.films.length}</p>
              </div>
              <div className="grid-cards">
                {results.films.map((production) => (
                  <ProductionCard
                    key={production.id}
                    production={production}
                  />
                ))}
              </div>
            </section>
          )}

          {scope === "productions" && (
            <section className="section" style={{ marginTop: "1rem" }}>
              <div className="section-head">
                <h2>הפקות</h2>
                <p>{results.productions.length}</p>
              </div>
              <div className="grid-cards">
                {results.productions.map((production) => (
                  <ProductionCard
                    key={production.id}
                    production={production}
                  />
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </>
  );
}
