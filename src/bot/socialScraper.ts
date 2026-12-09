export interface SocialCatalystItem {
  source: 'GDELT' | 'REDDIT' | 'SNAPSHOT';
  title: string;
  domain: string;
  timestamp: string;
  url: string;
}

export interface SocialScrapeResult {
  query: string;
  items: SocialCatalystItem[];
  sentimentBias: number; // -1 to +1
  source: 'LIVE_GDELT_REDDIT' | 'SNAPSHOT';
}

const STOPWORDS = new Set([
  'will',
  'the',
  'in',
  'on',
  'at',
  'by',
  'to',
  'of',
  'for',
  'or',
  'and',
  'be',
  'is',
  'are',
  'above',
  'below',
  'before',
  'after',
  'than',
  'more',
  'less',
  'what',
]);

function extractSearchKeywords(question: string): string {
  const cleaned = question
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOPWORDS.has(w.toLowerCase()))
    .slice(0, 4);
  return cleaned.length > 0 ? cleaned.join(' ') : 'Polymarket prediction market';
}

const BULLISH_TERMS = [
  'cut',
  'approve',
  'approved',
  'surge',
  'dovish',
  'cooling',
  'rally',
  'inflow',
  'win',
  'likely',
  'beats',
  'higher',
];
const BEARISH_TERMS = [
  'delay',
  'reject',
  'hawkish',
  'spike',
  'outflow',
  'veto',
  'crash',
  'unlikely',
  'misses',
  'halt',
  'drop',
];

function scoreHeadlinesBias(titles: string[]): number {
  if (titles.length === 0) return 0;
  let score = 0;
  for (const title of titles) {
    const lower = title.toLowerCase();
    for (const w of BULLISH_TERMS) {
      if (lower.includes(w)) score += 1;
    }
    for (const w of BEARISH_TERMS) {
      if (lower.includes(w)) score -= 1;
    }
  }
  return Number(Math.max(-0.85, Math.min(0.85, score / Math.max(3, titles.length * 1.5))).toFixed(3));
}

export async function scrapeSocialAndNewsCatalysts(
  marketQuestion: string
): Promise<SocialScrapeResult> {
  const query = extractSearchKeywords(marketQuestion);
  const items: SocialCatalystItem[] = [];

  const gdeltUrl = `https://api.gdeltproject.org/api/v2/doc/doc?query=${encodeURIComponent(
    query
  )}&mode=ArtList&format=json&maxrecords=5&timespan=24h&sort=DateDesc`;

  const redditUrl = `https://www.reddit.com/search.json?q=${encodeURIComponent(
    query
  )}&sort=new&limit=4&t=day`;

  const fetchJson = async (url: string) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    try {
      const res = await fetch(url, {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'PolyQuant-Workstation/2.4 (research-paper-bot)',
        },
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } finally {
      clearTimeout(timer);
    }
  };

  const [gdeltRes, redditRes] = await Promise.allSettled([fetchJson(gdeltUrl), fetchJson(redditUrl)]);

  if (gdeltRes.status === 'fulfilled') {
    const articles = (gdeltRes.value as { articles?: Array<Record<string, unknown>> })?.articles ?? [];
    for (const art of articles.slice(0, 4)) {
      if (art.title) {
        items.push({
          source: 'GDELT',
          title: String(art.title).slice(0, 140),
          domain: String(art.domain ?? 'gdeltproject.org'),
          timestamp: String(art.seendate ?? '24h'),
          url: String(art.url ?? ''),
        });
      }
    }
  }

  if (redditRes.status === 'fulfilled') {
    const children =
      (redditRes.value as { data?: { children?: Array<{ data?: Record<string, unknown> }> } })?.data
        ?.children ?? [];
    for (const child of children.slice(0, 3)) {
      const post = child.data;
      if (post?.title) {
        items.push({
          source: 'REDDIT',
          title: String(post.title).slice(0, 140),
          domain: `r/${String(post.subreddit ?? 'polymarket')}`,
          timestamp: '24h',
          url: post.permalink ? `https://www.reddit.com${String(post.permalink)}` : '',
        });
      }
    }
  }

  if (items.length === 0) {
    return {
      query,
      items: [
        {
          source: 'SNAPSHOT',
          title: `Monitoring catalyst stream for "${query}" (GDELT & Reddit rate-limited or offline)`,
          domain: 'local-cache',
          timestamp: 'now',
          url: '',
        },
      ],
      sentimentBias: 0,
      source: 'SNAPSHOT',
    };
  }

  const sentimentBias = scoreHeadlinesBias(items.map((i) => i.title));
  return {
    query,
    items,
    sentimentBias,
    source: 'LIVE_GDELT_REDDIT',
  };
}
