import { NextResponse } from "next/server";
import { z } from "zod";
import { openai, DEFAULT_MODEL, getOutputText } from "@/lib/openai";
import { clampText, extractJson, stripHtml } from "@/lib/text";
import { mapWithConcurrency } from "@/lib/async";
import { searchReddit, RedditPost } from "@/lib/reddit";

const filtersSchema = z
  .object({
    includeSubreddits: z.array(z.string()).optional(),
    excludeSubreddits: z.array(z.string()).optional(),
    timeRange: z.enum(["day", "week", "month", "year", "all"]).optional(),
    maxPosts: z.coerce.number().min(20).max(200).optional(),
  })
  .optional();

const inputSchema = z.object({
  type: z.enum(["url", "idea"]),
  value: z.string().min(3),
  filters: filtersSchema,
});

type ProductSummary = {
  name: string;
  audience: string;
  problem: string;
  keywords: string[];
  summary: string;
};

type QueryPlan = {
  queries: string[];
  painPhrases: string[];
};

type ClassifiedResult = {
  id: string;
  title: string;
  subreddit: string;
  url: string;
  score: number;
  label: "complaint" | "request" | "need" | "other";
  evidence: string;
  snippet: string;
};

const relevanceThreshold = 0.55;

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    if (!process.env.OPENAI_API_KEY) {
      return NextResponse.json(
        { error: "Missing OPENAI_API_KEY in environment." },
        { status: 500 }
      );
    }

    if (!process.env.REDDIT_CLIENT_ID || !process.env.REDDIT_CLIENT_SECRET) {
      return NextResponse.json(
        { error: "Missing Reddit client credentials in environment." },
        { status: 500 }
      );
    }

    const body = await request.json();
    const input = inputSchema.parse(body);

    const filters = {
      includeSubreddits: input.filters?.includeSubreddits ?? [],
      excludeSubreddits: input.filters?.excludeSubreddits ?? [],
      timeRange: input.filters?.timeRange ?? "year",
      maxPosts: input.filters?.maxPosts ?? 100,
    };

    const product = await getProductSummary(input.type, input.value);
    const queryPlan = await generateQueries(product);
    const queries = buildQueries(product, queryPlan);

    const posts = await searchRedditPosts(queries, filters.timeRange, filters.maxPosts);
    const filteredPosts = filterPosts(posts, filters.includeSubreddits, filters.excludeSubreddits)
      .slice(0, filters.maxPosts);

    const classified = await mapWithConcurrency(filteredPosts, 4, (post) =>
      classifyPost(product, post)
    );

    const relevant = classified.filter(
      (item) => item.score >= relevanceThreshold && item.label !== "other"
    );

    const metrics = {
      totalPosts: classified.length,
      relevantPosts: relevant.length,
      complaints: relevant.filter((item) => item.label === "complaint").length,
      requests: relevant.filter((item) => item.label === "request").length,
      needs: relevant.filter((item) => item.label === "need").length,
    };

    const results = relevant
      .sort((a, b) => b.score - a.score)
      .slice(0, 40);

    return NextResponse.json({ product, metrics, results });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected error";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

async function getProductSummary(type: "url" | "idea", value: string): Promise<ProductSummary> {
  if (type === "url") {
    const pageText = await fetchPageText(value);
    if (pageText) {
      const summary = await summarizeFromContent(pageText, value);
      if (summary) return summary;
    }
    return summarizeFromWebSearch(value, "URL");
  }

  return summarizeFromWebSearch(value, "idea");
}

async function fetchPageText(url: string): Promise<string | null> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    const response = await fetch(url, {
      redirect: "follow",
      headers: {
        "User-Agent": "pain-point-finder/0.1",
      },
      signal: controller.signal,
    });
    clearTimeout(timeout);
    if (!response.ok) return null;
    const html = await response.text();
    const text = clampText(stripHtml(html), 12000);
    if (text.length < 600) return null;
    return text;
  } catch {
    return null;
  }
}

async function summarizeFromContent(content: string, source: string): Promise<ProductSummary | null> {
  const prompt = `You are a product researcher. Given a product page, extract a crisp summary.
Return JSON with fields:
- name (string)
- audience (string)
- problem (string)
- keywords (array of strings, 5-10)
- summary (2-3 sentences)
Only return JSON.

SOURCE: ${source}
CONTENT:\n${content}`;

  const response = await openai.responses.create({
    model: DEFAULT_MODEL,
    input: prompt,
    temperature: 0.2,
  });

  const text = getOutputText(response);
  const parsed = extractJson<ProductSummary>(text);
  return parsed ?? null;
}

async function summarizeFromWebSearch(query: string, mode: "URL" | "idea"): Promise<ProductSummary> {
  const prompt = `You are a market researcher. Use web search to understand the product or idea.
Return JSON with fields:
- name (string)
- audience (string)
- problem (string)
- keywords (array of strings, 5-10)
- summary (2-3 sentences)
Only return JSON.

INPUT TYPE: ${mode}
QUERY: ${query}`;

  const response = await openai.responses.create({
    model: DEFAULT_MODEL,
    input: prompt,
    temperature: 0.2,
    tools: [{ type: "web_search" }],
  });

  const text = getOutputText(response);
  const parsed = extractJson<ProductSummary>(text);
  if (!parsed) {
    throw new Error("Unable to parse product summary from web search.");
  }

  return parsed;
}

async function generateQueries(summary: ProductSummary): Promise<QueryPlan> {
  const prompt = `You generate search queries to find pain points on Reddit.
Return JSON with:
- queries: 5-10 search queries
- painPhrases: 5-10 phrases people might say when they need this product
Only return JSON.

Product summary:\n${JSON.stringify(summary, null, 2)}`;

  const response = await openai.responses.create({
    model: DEFAULT_MODEL,
    input: prompt,
    temperature: 0.4,
  });

  const text = getOutputText(response);
  const parsed = extractJson<QueryPlan>(text);
  if (!parsed) {
    throw new Error("Unable to parse query plan.");
  }

  return parsed;
}

function buildQueries(summary: ProductSummary, plan: QueryPlan): string[] {
  const base = [summary.problem, summary.name, ...summary.keywords];
  const combined = [...plan.queries, ...plan.painPhrases, ...base]
    .map((item) => item.trim())
    .filter(Boolean);

  return Array.from(new Set(combined)).slice(0, 10);
}

async function searchRedditPosts(
  queries: string[],
  timeRange: "day" | "week" | "month" | "year" | "all",
  maxPosts: number
): Promise<RedditPost[]> {
  const perQueryLimit = Math.max(10, Math.ceil(maxPosts / Math.max(queries.length, 1)));
  const results = await mapWithConcurrency(queries, 3, (query) =>
    searchReddit({ query, timeRange, limit: perQueryLimit })
  );

  const all = results.flat();
  const seen = new Set<string>();
  const unique: RedditPost[] = [];

  for (const post of all) {
    if (!post.id || seen.has(post.id)) continue;
    seen.add(post.id);
    unique.push(post);
  }

  return unique;
}

function filterPosts(posts: RedditPost[], include: string[], exclude: string[]): RedditPost[] {
  const includeSet = new Set(include.map((item) => item.toLowerCase()));
  const excludeSet = new Set(exclude.map((item) => item.toLowerCase()));

  return posts.filter((post) => {
    const subreddit = post.subreddit.toLowerCase();
    if (excludeSet.has(subreddit)) return false;
    if (includeSet.size > 0 && !includeSet.has(subreddit)) return false;
    return true;
  });
}

async function classifyPost(summary: ProductSummary, post: RedditPost): Promise<ClassifiedResult> {
  const text = `${post.title}\n\n${post.selftext ?? ""}`.trim();
  const snippetBase = post.selftext?.trim() ? post.selftext : post.title;
  const snippet = snippetBase.length > 240 ? `${snippetBase.slice(0, 240)}…` : snippetBase;

  const prompt = `You classify Reddit posts based on whether they show pain points for a product.
Return JSON with:
- relevance: number between 0 and 1
- label: complaint | request | need | other
- evidence: short phrase from the post that explains why
Only return JSON.

Product summary:\n${JSON.stringify(summary, null, 2)}

Post:\n${text}`;

  const response = await openai.responses.create({
    model: DEFAULT_MODEL,
    input: prompt,
    temperature: 0,
  });

  const resultText = getOutputText(response);
  const parsed = extractJson<{ relevance: number; label: ClassifiedResult["label"]; evidence: string }>(
    resultText
  ) ?? {
    relevance: 0,
    label: "other",
    evidence: "",
  };

  return {
    id: post.id,
    title: post.title,
    subreddit: post.subreddit,
    url: post.url,
    score: Math.max(0, Math.min(1, parsed.relevance ?? 0)),
    label: parsed.label ?? "other",
    evidence: parsed.evidence ?? "",
    snippet,
  };
}
