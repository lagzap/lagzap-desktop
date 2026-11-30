import { marked } from "marked";

// Release notes come from the GitHub release page, which wraps the
// changelog in a template (a beta badge, release date, build number, then
// "## Changelog" and the version's CHANGELOG section). Only that section is
// shown, formatted. HTML in it is shown as text, never run.

/** The changelog part of a release body, as markdown ("" when the release
 * has no changelog entry). */
export function releaseChangelog(body: string | null | undefined): string {
  let text = (body ?? "").replace(/\r\n/g, "\n");
  const heading = /^##\s+Changelog\s*$/im.exec(text);
  if (heading) text = text.slice(heading.index + heading[0].length);
  const lines = text
    .split("\n")
    // The template's note when CHANGELOG.md had no entry for the version.
    .filter((line) => !/^_?No CHANGELOG entry/i.test(line.trim()));
  return lines.join("\n").trim();
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** The changelog part formatted as HTML (safe to v-html), or "" when none. */
export function releaseNotesHtml(body: string | null | undefined): string {
  const md = releaseChangelog(body);
  if (!md) return "";
  return marked.parse(escapeHtml(md), { async: false, gfm: true, breaks: false }) as string;
}
