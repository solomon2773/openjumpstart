import { describe, expect, it } from "vitest";
import { AI_SEARCH_CRAWLERS, AI_TRAINING_CRAWLERS, robotsTxt } from "@/lib/seo/crawlers";
import { atomFeed, itemData, itemMarkdown, llmsTxt, organizationData, safeJson, sitemapXml } from "@/lib/seo/documents";

const site = "https://example.org";

/** The rules that apply to one crawler in a robots.txt file. */
function rulesFor(robots: string, agent: string): string[] {
  const blocks = robots.split(/\n\s*\n/);
  const block = blocks.find((entry) => entry.split("\n").some((line) => line === `User-agent: ${agent}`));
  return (block ?? "").split("\n").filter((line) => /^(Allow|Disallow):/.test(line));
}

describe("robots.txt", () => {
  it("lets everyone in by default, except to the private parts", () => {
    const robots = robotsTxt({ visible: true, aiSearch: "allow", aiTraining: "allow" }, `${site}/`);
    expect(rulesFor(robots, "*")).toContain("Allow: /");
    expect(rulesFor(robots, "*")).toContain("Disallow: /admin");
    expect(rulesFor(robots, "GPTBot")).toContain("Allow: /");
    expect(robots).toContain("Sitemap: https://example.org/sitemap.xml");
  });

  it("blocks each AI group separately", () => {
    const robots = robotsTxt({ visible: true, aiSearch: "allow", aiTraining: "block" }, site);
    for (const name of AI_TRAINING_CRAWLERS) expect(rulesFor(robots, name), name).toEqual(["Disallow: /"]);
    for (const name of AI_SEARCH_CRAWLERS) expect(rulesFor(robots, name), name).toContain("Allow: /");
    expect(rulesFor(robots, "*")).toContain("Allow: /");
  });

  it("closes the whole site when it is not to be listed", () => {
    const robots = robotsTxt({ visible: false, aiSearch: "allow", aiTraining: "allow" }, site);
    expect(rulesFor(robots, "*")).toEqual(["Disallow: /"]);
    expect(robots).not.toContain("Sitemap:");
  });
});

describe("files for search engines", () => {
  it("writes a valid sitemap, even with odd characters", () => {
    const xml = sitemapXml([{ url: `${site}/a?b=1&c=<2>`, lastModified: "2026-01-02T00:00:00.000Z" }, { url: `${site}/blog` }]);
    expect(xml).toContain("<loc>https://example.org/a?b=1&amp;c=&lt;2&gt;</loc>");
    expect(xml).toContain("<lastmod>2026-01-02T00:00:00.000Z</lastmod>");
    expect(xml.match(/<url>/g)).toHaveLength(2);
  });

  it("writes a feed with text safely escaped", () => {
    const feed = atomFeed({ name: "Org & Co", url: site, tagline: "" }, [
      { url: `${site}/blog/a`, title: "<b>Hi</b>", summary: "Tom & Jerry", published: "2026-01-01T00:00:00.000Z", updated: "2026-01-03T00:00:00.000Z" },
    ]);
    expect(feed).toContain("<title>Org &amp; Co</title>");
    expect(feed).toContain("<title>&lt;b&gt;Hi&lt;/b&gt;</title>");
    expect(feed).toContain("<updated>2026-01-03T00:00:00.000Z</updated>");
  });

  it("keeps structured data from breaking out of its script tag", () => {
    const json = safeJson({ name: "</script><script>alert(1)</script>" });
    expect(json).not.toContain("</script>");
    expect(JSON.parse(json).name).toBe("</script><script>alert(1)</script>");
  });

  it("describes the organization", () => {
    const data = organizationData({
      name: "Org", url: site, kind: "NGO", tagline: "We help", logo: "/media/0123456789abcdef/original.png",
      email: "hi@example.org", phone: "", address: "1 Main St\nPlano, TX", social: ["https://www.linkedin.com/company/org"],
    });
    expect(data["@type"]).toBe("NGO");
    expect(data.logo).toBe("https://example.org/media/0123456789abcdef/original.png");
    expect(data.address).toBe("1 Main St, Plano, TX");
    expect(data).not.toHaveProperty("telephone");
  });

  it("describes posts, events and questions", () => {
    const base = { site, siteName: "Org", publishedAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-02T00:00:00.000Z" };
    const post = itemData({ ...base, type: "post", url: `${site}/blog/hello`, data: { title: "Hello", authorName: "Ana" } });
    expect(post.map((entry) => entry["@type"])).toEqual(["BlogPosting", "BreadcrumbList"]);
    expect((post[0].author as { name: string }).name).toBe("Ana");

    const event = itemData({ ...base, type: "event", url: `${site}/events/gala`, data: { title: "Gala", startsAt: "2027-03-01T18:00", location: "Town hall" } });
    expect(event[0]).toMatchObject({ "@type": "Event", startDate: "2027-03-01T18:00" });

    const page = itemData({
      ...base, type: "page", url: `${site}/faq`,
      data: { title: "FAQ", sections: [{ id: "a", type: "faq", props: { items: [{ question: "Why?", answer: "Because." }, { question: "", answer: "x" }] } }] },
    });
    expect(page).toHaveLength(1);
    expect((page[0].mainEntity as unknown[]).length).toBe(1);
  });
});

describe("Markdown versions for AI assistants", () => {
  it("turns text from the visual editor back into Markdown", () => {
    const markdown = itemMarkdown({
      site, type: "page", url: `${site}/work`,
      data: {
        title: "Our work",
        sections: [
          { id: "a", type: "text", props: { body: '<h2 style="text-align: center">What we do</h2><p>We <strong>teach</strong> and <a href="/donate">raise money</a>.</p><ul><li><p>Coding</p></li><li><p>Mentoring</p></li></ul>' } },
        ],
      },
    });
    expect(markdown).toContain("## What we do");
    expect(markdown).toContain("We **teach** and [raise money](https://example.org/donate).");
    expect(markdown).toContain("- Coding\n- Mentoring");
    expect(markdown).not.toContain("<p>");
  });

  it("turns a page into plain Markdown, with full links", () => {
    const markdown = itemMarkdown({
      site, type: "page", url: `${site}/about`,
      data: {
        title: "About us",
        description: "Who we are.",
        sections: [
          { id: "a", type: "hero", props: { heading: "We help students", text: "Since 2020.", primaryLabel: "Donate", primaryHref: "/donate", image: { src: "/media/0123456789abcdef/original.jpg", alt: "Students" } } },
          { id: "b", type: "text", props: { body: "Some **bold** text." } },
          { id: "c", type: "faq", props: { heading: "Questions", items: [{ question: "Is it free?", answer: "Yes." }] } },
          { id: "d", type: "made-up", props: { heading: "Ignored" } },
        ],
      },
    });
    expect(markdown.startsWith("# About us\n\n> Who we are.")).toBe(true);
    expect(markdown).toContain("## We help students");
    expect(markdown).toContain("[Donate](https://example.org/donate)");
    expect(markdown).toContain("![Students](https://example.org/media/0123456789abcdef/original.jpg)");
    expect(markdown).toContain("Some **bold** text.");
    expect(markdown).toContain("### Is it free?");
    expect(markdown).not.toContain("Ignored");
    expect(markdown).not.toContain("/donate)\n\n/donate");
    expect(markdown.trimEnd().endsWith("Source: https://example.org/about")).toBe(true);
  });

  it("lists the site for assistants in llms.txt", () => {
    const text = llmsTxt({ name: "Org", tagline: "We help" }, [
      { heading: "Pages", entries: [{ title: "About", url: `${site}/about.md`, description: "Who we are." }] },
      { heading: "Events", entries: [] },
    ]);
    expect(text).toBe("# Org\n\n> We help\n\n## Pages\n\n- [About](https://example.org/about.md): Who we are.\n");
  });
});
