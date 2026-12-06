// functions/api/calendar/[name].ts  →  /api/calendar/blau etc.
const CALENDARS: Record<string, string> = {
  blau: '5dng0qc4afc0ermkftjkjkjbto@group.calendar.google.com',
  gruen: 's00gq959vahfudff7sibnlvmtc@group.calendar.google.com',
  gelb: 'ebtlck9e6qc68qblitof6942eo@group.calendar.google.com',
};

export async function onRequestGet(context: { params: Record<string, string | string[]> }) {
  const id = CALENDARS[context.params.name as string];
  if (!id) {
    return new Response('Not found', { status: 404 });
  }

  const upstream = await fetch(
    `https://calendar.google.com/calendar/ical/${encodeURIComponent(id)}/public/basic.ics`,
    // `cf` is Cloudflare-specific and not in the standard RequestInit type
    { cf: { cacheTtl: 600, cacheEverything: true } } as RequestInit,
  );

  if (!upstream.ok) {
    return new Response('Calendar unavailable', { status: 502 });
  }

  return new Response(upstream.body, {
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
    },
  });
}