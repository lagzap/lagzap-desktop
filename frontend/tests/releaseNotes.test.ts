import { describe, expect, test as it } from "bun:test";
import { releaseChangelog, releaseNotesHtml } from "../utils/releaseNotes";

const template = (changelog: string) => `🟡 **Beta** — feedback welcome

**Released:** 2026-11-26 · **Windows build:** \`#61\` · **Channel:** beta

---

## Changelog

${changelog}`;

describe("release notes", () => {
  it("keeps only the changelog section", () => {
    const md = releaseChangelog(template("### Added\n- Recruit a Friend."));
    expect(md).toBe("### Added\n- Recruit a Friend.");
  });

  it("is empty when the release has no changelog entry", () => {
    const body = template("_No CHANGELOG entry for this version yet. Edit `CHANGELOG.md` under `## [0.1.3-beta.9]` before tagging._");
    expect(releaseChangelog(body)).toBe("");
    expect(releaseNotesHtml(body)).toBe("");
  });

  it("formats markdown instead of showing its codes", () => {
    const html = releaseNotesHtml(template("### Fixed\n- **Faster** start."));
    expect(html).toContain("<h3>Fixed</h3>");
    expect(html).toContain("<strong>Faster</strong>");
    expect(html).not.toContain("###");
  });

  it("shows HTML as text, never as markup", () => {
    const html = releaseNotesHtml(template("- <img src=x onerror=alert(1)>"));
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img");
  });

  it("takes a plain body without the template as it is", () => {
    expect(releaseChangelog("- One fix")).toBe("- One fix");
  });
});
