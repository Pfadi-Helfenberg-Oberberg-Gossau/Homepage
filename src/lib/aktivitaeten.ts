// Shared data access for the Aktivitäten page and the calendar feeds.
import client from "@/lib/directus";
import { readItems } from "@directus/sdk";
import type { ProgramEntry } from "@/lib/ical";

/** Stufen shown with a program card on the Aktivitäten page */
export const AKTIVITAETS_STUFEN = ["Biberstufe", "Wolfsstufe", "Pfadistufe"];

/** Path of the Aktivitäten page, used for links in the calendar feeds */
export const AKTIVITAETEN_PATH = "/pfadiaktivitaet";

/** Fallback when `site` is not set in astro.config */
export const DEFAULT_SITE = "https://www.pfadigossau.ch";

/** Slug used in the feed URL, e.g. "Roverstufe" -> "roverstufe" */
export const stufeSlug = (name: string) => name.toLowerCase();

/** Whether a program entry belongs to the given Stufe */
export const gehoertZuStufe = (p: Pick<ProgramEntry, "stufen">, stufe: string) =>
  (p.stufen ?? []).includes(stufe);

/** Names of all published Stufen, each gets its own calendar feed */
export async function fetchStufenNamen(): Promise<string[]> {
  const stufen = await client.request(
    readItems("stufen", {
      filter: { status: { _eq: "published" } },
      fields: ["name"],
      sort: ["sort"],
    }),
  );
  return stufen.map((s) => s.name as string);
}

/** Planned (draft) and confirmed (published) programs, archived ones excluded */
export async function fetchProgramme(): Promise<ProgramEntry[]> {
  const programme = (await client.request(
    readItems("program", {
      filter: { status: { _in: ["published", "draft"] } },
      fields: [
        "id",
        "status",
        "stufen",
        "Titel",
        "Ort",
        "Schlussort",
        "Startzeit",
        "Schlusszeit",
        "Mitnehmen",
        "Zusatzinfos",
        "Datum",
        "Enddatum",
      ],
      sort: ["Datum"],
      limit: -1,
    }),
  )) as ProgramEntry[];

  return programme;
}