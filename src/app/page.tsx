"use client";

import { useMemo, useState } from "react";

type AnalyzeResponse = {
  product: {
    name: string;
    audience: string;
    problem: string;
    keywords: string[];
    summary: string;
  };
  metrics: {
    totalPosts: number;
    relevantPosts: number;
    complaints: number;
    requests: number;
    needs: number;
  };
  results: Array<{
    id: string;
    title: string;
    subreddit: string;
    url: string;
    score: number;
    label: "complaint" | "request" | "need" | "other";
    evidence: string;
    snippet: string;
  }>;
};

const timeRanges = [
  { value: "day", label: "Past day" },
  { value: "week", label: "Past week" },
  { value: "month", label: "Past month" },
  { value: "year", label: "Past year" },
  { value: "all", label: "All time" },
] as const;

type TimeRange = (typeof timeRanges)[number]["value"];

function parseList(value: string): string[] {
  return value
    .split(/[,\n]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

export default function Home() {
  const [type, setType] = useState<"url" | "idea">("url");
  const [value, setValue] = useState("");
  const [includeSubs, setIncludeSubs] = useState("");
  const [excludeSubs, setExcludeSubs] = useState("");
  const [timeRange, setTimeRange] = useState<TimeRange>("year");
  const [maxPosts, setMaxPosts] = useState(100);
  const [result, setResult] = useState<AnalyzeResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const placeholder =
    type === "url"
      ? "Paste a product URL (landing page, app store listing, etc.)"
      : "Describe the idea in 1-2 sentences (who it helps + problem solved).";

  const canSubmit = value.trim().length > 3 && !loading;

  const productHighlights = useMemo(() => {
    if (!result) return null;
    return [
      { label: "Audience", value: result.product.audience },
      { label: "Problem", value: result.product.problem },
      { label: "Keywords", value: result.product.keywords.join(", ") },
    ];
  }, [result]);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!canSubmit) return;

    setLoading(true);
    setError(null);
    setResult(null);

    try {
      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type,
          value,
          filters: {
            includeSubreddits: parseList(includeSubs),
            excludeSubreddits: parseList(excludeSubs),
            timeRange,
            maxPosts,
          },
        }),
      });

      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload?.error ?? "Something went wrong.");
      }

      const data = (await response.json()) as AnalyzeResponse;
      setResult(data);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unexpected error.";
      setError(message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main>
      <section className="card">
        <h1>Reddit Pain‑Point Finder</h1>
        <p className="lead">
          Connect a product idea to real user pain points. We enrich your input
          with web context, search Reddit globally, and surface the posts where
          people are asking for — or complaining about — the exact problem you
          solve.
        </p>

        <form className="section form-grid" onSubmit={handleSubmit}>
          <div>
            <label>Input type</label>
            <div className="toggle-group">
              <button
                type="button"
                className={`toggle ${type === "url" ? "active" : ""}`}
                onClick={() => setType("url")}
              >
                Product URL
              </button>
              <button
                type="button"
                className={`toggle ${type === "idea" ? "active" : ""}`}
                onClick={() => setType("idea")}
              >
                Idea description
              </button>
            </div>
          </div>

          <div>
            <label>{type === "url" ? "Product URL" : "Idea"}</label>
            <textarea
              value={value}
              placeholder={placeholder}
              onChange={(event) => setValue(event.target.value)}
            />
          </div>

          <div className="form-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
            <div>
              <label>Include subreddits (optional)</label>
              <input
                value={includeSubs}
                placeholder="e.g. SaaS, entrepreneur, productivity"
                onChange={(event) => setIncludeSubs(event.target.value)}
              />
            </div>
            <div>
              <label>Exclude subreddits (optional)</label>
              <input
                value={excludeSubs}
                placeholder="e.g. memes, jokes"
                onChange={(event) => setExcludeSubs(event.target.value)}
              />
            </div>
            <div>
              <label>Time range</label>
              <select value={timeRange} onChange={(event) => setTimeRange(event.target.value as TimeRange)}>
                {timeRanges.map((range) => (
                  <option key={range.value} value={range.value}>
                    {range.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label>Max posts</label>
              <input
                type="number"
                min={20}
                max={200}
                value={maxPosts}
                onChange={(event) => setMaxPosts(Number(event.target.value))}
              />
            </div>
          </div>

          <button className="primary" type="submit" disabled={!canSubmit}>
            {loading ? "Analyzing…" : "Find pain points"}
          </button>

          {error ? <p className="muted">{error}</p> : null}
        </form>
      </section>

      {result ? (
        <section className="section">
          <div className="card">
            <h2 style={{ fontFamily: "var(--font-serif)", marginBottom: 12 }}>Product snapshot</h2>
            <p className="muted" style={{ marginBottom: 16 }}>{result.product.summary}</p>
            <div className="inline-meta" style={{ marginBottom: 18 }}>
              <span><strong>Name:</strong> {result.product.name}</span>
            </div>
            <div className="form-grid">
              {productHighlights?.map((item) => (
                <div key={item.label}>
                  <label>{item.label}</label>
                  <div className="muted">{item.value || "—"}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="section metrics">
            <div className="metric-card">
              <h3>Posts scanned</h3>
              <span>{result.metrics.totalPosts}</span>
            </div>
            <div className="metric-card">
              <h3>Relevant</h3>
              <span>{result.metrics.relevantPosts}</span>
            </div>
            <div className="metric-card">
              <h3>Complaints</h3>
              <span>{result.metrics.complaints}</span>
            </div>
            <div className="metric-card">
              <h3>Requests</h3>
              <span>{result.metrics.requests}</span>
            </div>
            <div className="metric-card">
              <h3>Needs</h3>
              <span>{result.metrics.needs}</span>
            </div>
          </div>

          <div className="section results">
            {result.results.map((item) => (
              <article key={item.id} className="result-item">
                <div className="inline-meta" style={{ marginBottom: 8 }}>
                  <span>r/{item.subreddit}</span>
                  <span>Relevance {item.score.toFixed(2)}</span>
                </div>
                <h4>
                  <a href={item.url} target="_blank" rel="noreferrer">
                    {item.title}
                  </a>
                </h4>
                <div className={`badge ${item.label}`}>
                  {item.label.toUpperCase()}
                </div>
                <p className="muted" style={{ marginTop: 10 }}>{item.snippet}</p>
                {item.evidence ? (
                  <p className="muted" style={{ marginTop: 8 }}>
                    <strong>Why relevant:</strong> {item.evidence}
                  </p>
                ) : null}
              </article>
            ))}
          </div>
        </section>
      ) : null}
    </main>
  );
}
