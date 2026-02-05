export type RedditPost = {
  id: string;
  title: string;
  selftext: string;
  subreddit: string;
  url: string;
  score: number;
  createdUtc: number;
};

type RedditToken = {
  token: string;
  expiresAt: number;
};

let cachedToken: RedditToken | null = null;

export async function getRedditToken(): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now()) {
    return cachedToken.token;
  }

  const clientId = process.env.REDDIT_CLIENT_ID;
  const clientSecret = process.env.REDDIT_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    throw new Error("Missing Reddit client credentials.");
  }

  const auth = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
  const response = await fetch("https://www.reddit.com/api/v1/access_token", {
    method: "POST",
    headers: {
      Authorization: `Basic ${auth}`,
      "Content-Type": "application/x-www-form-urlencoded",
      "User-Agent": process.env.REDDIT_USER_AGENT ?? "pain-point-finder/0.1",
    },
    body: "grant_type=client_credentials",
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Reddit auth failed: ${response.status} ${text}`);
  }

  const data = (await response.json()) as { access_token: string; expires_in: number };
  cachedToken = {
    token: data.access_token,
    expiresAt: Date.now() + (data.expires_in - 60) * 1000,
  };

  return cachedToken.token;
}

export async function searchReddit(params: {
  query: string;
  timeRange: "day" | "week" | "month" | "year" | "all";
  limit: number;
}): Promise<RedditPost[]> {
  const token = await getRedditToken();
  const url = new URL("https://oauth.reddit.com/search");
  url.searchParams.set("q", params.query);
  url.searchParams.set("limit", String(params.limit));
  url.searchParams.set("sort", "relevance");
  url.searchParams.set("t", params.timeRange);
  url.searchParams.set("type", "link");
  url.searchParams.set("raw_json", "1");

  const response = await fetch(url.toString(), {
    headers: {
      Authorization: `Bearer ${token}`,
      "User-Agent": process.env.REDDIT_USER_AGENT ?? "pain-point-finder/0.1",
    },
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Reddit search failed: ${response.status} ${text}`);
  }

  const data = (await response.json()) as {
    data: { children: Array<{ data: any }> };
  };

  return (data.data.children ?? []).map((child) => {
    const post = child.data || {};
    return {
      id: post.id,
      title: post.title ?? "",
      selftext: post.selftext ?? "",
      subreddit: post.subreddit ?? "",
      url: `https://www.reddit.com${post.permalink ?? ""}`,
      score: post.score ?? 0,
      createdUtc: post.created_utc ?? 0,
    } satisfies RedditPost;
  });
}
