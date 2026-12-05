// Supabase Edge Function: proxies TMDB so the API token never reaches the client.
// Deploy:  supabase functions deploy tmdb-search
// Secret:  supabase secrets set TMDB_TOKEN=<your TMDB v4 Read Access Token>

const TMDB = 'https://api.themoviedb.org/3'
/** app language → TMDB language; older app versions send nothing (German) */
const LANGS: Record<string, string> = { de: 'de-DE', en: 'en-US' }

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  })
}

async function tmdb(path: string, language: string): Promise<unknown> {
  const token = Deno.env.get('TMDB_TOKEN')
  if (!token) throw new Error('TMDB_TOKEN not configured')
  const sep = path.includes('?') ? '&' : '?'
  const res = await fetch(`${TMDB}${path}${sep}language=${language}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
  })
  if (!res.ok) throw new Error(`TMDB ${res.status}`)
  return res.json()
}

/** tokens already verified by this instance (imports fire hundreds of calls) */
const verified = new Map<string, number>()
const VERIFIED_FOR_MS = 5 * 60_000

/** Only signed-in users may spend the TMDB quota — the public anon key is not enough. */
async function isSignedIn(req: Request): Promise<boolean> {
  const auth = req.headers.get('Authorization')
  const url = Deno.env.get('SUPABASE_URL')
  const key = Deno.env.get('SUPABASE_ANON_KEY')
  if (!auth || !url || !key) return false
  if ((verified.get(auth) ?? 0) > Date.now()) return true
  const res = await fetch(`${url}/auth/v1/user`, { headers: { Authorization: auth, apikey: key } })
  if (!res.ok) return false
  if (verified.size > 100) verified.clear()
  verified.set(auth, Date.now() + VERIFIED_FOR_MS)
  return true
}

export async function handle(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })

  try {
    if (!(await isSignedIn(req))) return json({ error: 'not signed in' }, 401)

    const { mode, q, type, id, season, lang } = await req.json()
    const language = LANGS[String(lang)] ?? 'de-DE'
    const get = (path: string) => tmdb(path, language)

    if (mode === 'search') {
      if (!q || String(q).trim().length < 2) return json({ results: [] })
      const data = await get(
        `/search/multi?query=${encodeURIComponent(String(q))}&include_adult=false&page=1`,
      )
      return json(data)
    }

    if (mode === 'detail') {
      if (type !== 'tv' && type !== 'movie') return json({ error: 'bad type' }, 400)
      const append = type === 'movie' ? '?append_to_response=credits' : ''
      const data = await get(`/${type}/${encodeURIComponent(String(id))}${append}`)
      // tells the app which language it really got
      return json({ ...(data as object), _language: language })
    }

    // Trailer, cast and scene pictures in one request.
    if (mode === 'extras') {
      if (type !== 'tv' && type !== 'movie') return json({ error: 'bad type' }, 400)
      const short = language.slice(0, 2)
      const people = type === 'tv' ? 'aggregate_credits' : 'credits'
      const data = await get(
        `/${type}/${encodeURIComponent(String(id))}?append_to_response=videos,images,${people}` +
          `&include_image_language=null&include_video_language=${short},en,null`,
      )
      return json({ ...(data as object), _language: language })
    }

    // Streaming availability for a region (default DE).
    if (mode === 'providers') {
      if (type !== 'tv' && type !== 'movie') return json({ error: 'bad type' }, 400)
      const data = await get(`/${type}/${encodeURIComponent(String(id))}/watch/providers`)
      return json(data)
    }

    // Similar / recommended titles.
    if (mode === 'recommendations') {
      if (type !== 'tv' && type !== 'movie') return json({ error: 'bad type' }, 400)
      const [rec, sim] = await Promise.all([
        get(`/${type}/${encodeURIComponent(String(id))}/recommendations`),
        get(`/${type}/${encodeURIComponent(String(id))}/similar`),
      ])
      return json({ recommendations: rec, similar: sim })
    }

    // Trending this week (all media).
    if (mode === 'trending') {
      const data = await get('/trending/all/week')
      return json(data)
    }

    // Full show payload: status, next/last episode to air, backdrop + logo.
    if (mode === 'show') {
      const images = language === 'de-DE' ? 'de,en,null' : 'en,null'
      const data = await get(
        `/tv/${encodeURIComponent(String(id))}?append_to_response=images&include_image_language=${images}`,
      )
      return json({ ...(data as object), _language: language })
    }

    // One season's episode list (titles, air dates, runtimes, stills).
    if (mode === 'season') {
      const data = await get(
        `/tv/${encodeURIComponent(String(id))}/season/${encodeURIComponent(String(season))}`,
      )
      return json(data)
    }

    return json({ error: 'unknown mode' }, 400)
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : 'error' }, 500)
  }
}

Deno.serve(handle)
