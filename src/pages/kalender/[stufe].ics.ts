// One calendar feed per Stufe, e.g. /kalender/roverstufe.ics
// An entry assigned to several Stufen appears in each of their feeds.
import type { APIRoute, GetStaticPaths } from "astro";
import { buildCalendar } from "@/lib/ical";
import {
  AKTIVITAETEN_PATH,
  DEFAULT_SITE,
  fetchProgramme,
  fetchStufenNamen,
  gehoertZuStufe,
  stufeSlug,
} from "@/lib/aktivitaeten";

export const getStaticPaths = (async () => {
  const [stufen, programme] = await Promise.all([fetchStufenNamen(), fetchProgramme()]);

  return stufen.map((name) => ({
    params: { stufe: stufeSlug(name) },
    props: {
      name,
      entries: programme.filter((p) => gehoertZuStufe(p, name)),
    },
  }));
}) satisfies GetStaticPaths;

export const GET: APIRoute = ({ props, site }) => {
  const base = (site?.toString() ?? DEFAULT_SITE).replace(/\/$/, "");

  const body = buildCalendar(props.entries, {
    name: `Pfadi Gossau – ${props.name}`,
    stufe: props.name,
    pageUrl: `${base}${AKTIVITAETEN_PATH}`,
  });

  return new Response(body, {
    headers: { "Content-Type": "text/calendar; charset=utf-8" },
  });
};
