// Optional: real monthly search volumes from Google Ads Keyword Planner (KeywordPlanIdeaService).
// Active only when all GOOGLE_ADS_* variables are set in Vercel; otherwise reports keep AI estimates.
export type KeywordVolume = { phrase: string; monthly: number; competition: string };

const REQUIRED = ['GOOGLE_ADS_DEVELOPER_TOKEN', 'GOOGLE_ADS_CLIENT_ID', 'GOOGLE_ADS_CLIENT_SECRET', 'GOOGLE_ADS_REFRESH_TOKEN', 'GOOGLE_ADS_CUSTOMER_ID'];
const env = (name: string) => process.env[name]?.trim() || '';

export function adsConfigured() { return REQUIRED.every(name => env(name)); }

async function accessToken(fetcher: typeof fetch) {
  const response = await fetcher('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: AbortSignal.timeout(15000), cache: 'no-store',
    body: new URLSearchParams({ client_id: env('GOOGLE_ADS_CLIENT_ID'), client_secret: env('GOOGLE_ADS_CLIENT_SECRET'), refresh_token: env('GOOGLE_ADS_REFRESH_TOKEN'), grant_type: 'refresh_token' }),
  });
  if (!response.ok) throw new Error(`Google OAuth ${response.status}`);
  return String((await response.json()).access_token || '');
}

// Polish language (1030) and Poland (2616). Phrases already contain the city, e.g. "hydraulik radom".
export async function keywordVolumes(seeds: string[], fetcher: typeof fetch = fetch): Promise<KeywordVolume[]> {
  const keywords = [...new Set(seeds.map(s => s.trim().toLowerCase()).filter(Boolean))].slice(0, 20);
  if (!adsConfigured() || !keywords.length) return [];
  const token = await accessToken(fetcher);
  const customer = env('GOOGLE_ADS_CUSTOMER_ID').replace(/\D/g, '');
  const login = env('GOOGLE_ADS_LOGIN_CUSTOMER_ID').replace(/\D/g, '');
  const version = env('GOOGLE_ADS_API_VERSION') || 'v25';
  const response = await fetcher(`https://googleads.googleapis.com/${version}/customers/${customer}:generateKeywordIdeas`, {
    method: 'POST', signal: AbortSignal.timeout(20000), cache: 'no-store',
    headers: { Authorization: `Bearer ${token}`, 'developer-token': env('GOOGLE_ADS_DEVELOPER_TOKEN'), 'Content-Type': 'application/json', ...(login ? { 'login-customer-id': login } : {}) },
    body: JSON.stringify({ language: 'languageConstants/1030', geoTargetConstants: ['geoTargetConstants/2616'], keywordPlanNetwork: 'GOOGLE_SEARCH', includeAdultKeywords: false, keywordSeed: { keywords }, pageSize: 60 }),
  });
  if (!response.ok) throw new Error(`Google Ads ${response.status}`);
  const results = (await response.json())?.results;
  return (Array.isArray(results) ? results : []).map((r: { text?: string; keywordIdeaMetrics?: { avgMonthlySearches?: string | number; competition?: string } }) => ({
    phrase: String(r.text || '').toLowerCase(), monthly: Math.max(0, Math.round(Number(r.keywordIdeaMetrics?.avgMonthlySearches) || 0)), competition: String(r.keywordIdeaMetrics?.competition || ''),
  })).filter((r: KeywordVolume) => r.phrase);
}
