// How link-preview.ts and sitemap.ts ask the API for data. They call the server
// straight, with the same headers api-proxy.ts sends. Going through the site's own
// /api would make one edge function call another, and every robot would share that
// function's address, and with it one rate limit.

declare const Netlify: { env: { get(name: string): string | undefined } }

const API_TIMEOUT_MS = 4000

export async function callApi(path: string, visitorIp: string): Promise<Response> {
  const target = Netlify.env.get('API_PROXY_TARGET')
  const secret = Netlify.env.get('EDGE_PROXY_SECRET')
  if (!target || !secret) throw new Error('The API proxy is not configured')
  return fetch(new URL(path, target), {
    headers: { 'x-prepify-edge': secret, 'x-prepify-client-ip': visitorIp },
    redirect: 'manual', // so the secret never follows one to another host
    signal: AbortSignal.timeout(API_TIMEOUT_MS),
  })
}
