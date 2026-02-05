# Reddit Pain‑Point Finder

A Next.js app that turns a product URL or idea into a Reddit‑backed pain‑point report. It enriches the input with OpenAI `web_search`, generates search queries, pulls Reddit posts, and classifies them into complaints, requests, and needs.

## Setup

1. Install dependencies

```
npm install
```

2. Add environment variables

Create a `.env.local` file with:

```
OPENAI_API_KEY=...
OPENAI_MODEL=gpt-4o-mini
REDDIT_CLIENT_ID=...
REDDIT_CLIENT_SECRET=...
REDDIT_USER_AGENT=pain-point-finder/0.1
ENABLE_X=false
```

3. Run the dev server

```
npm run dev
```

## API

`POST /api/analyze`

```json
{
  "type": "url",
  "value": "https://example.com/product",
  "filters": {
    "includeSubreddits": ["SaaS"],
    "excludeSubreddits": ["jokes"],
    "timeRange": "year",
    "maxPosts": 100
  }
}
```

Response contains `product`, `metrics`, and ranked `results`.
