import { describe, expect, it } from "vitest";
import { clockToken, isClockToken } from "@/lib/clock";
import { isSafeHref, isSafeImageSrc } from "@/lib/content/fields";
import { publicPath, slugProblem, slugify, tidySlug } from "@/lib/content/paths";
import { searchCheck } from "@/lib/content/search-check";
import { SECTIONS } from "@/lib/content/sections";
import { CONTENT_TYPES, ContentError, checkContent, describeContentType } from "@/lib/content/types";
import { markdownToText, renderMarkdown } from "@/lib/markdown";

describe("addresses", () => {
  it("turns titles into tidy addresses", () => {
    expect(slugify("Our Team!")).toBe("our-team");
    expect(slugify("  Café & Crème  ")).toBe("cafe-creme");
    expect(slugify("x".repeat(200)).length).toBeLessThanOrEqual(80);
  });

  it("keeps nested addresses for pages only", () => {
    expect(tidySlug("page", "/About/Our Team/")).toBe("about/our-team");
    expect(tidySlug("post", "/blog/Hello World")).toBe("hello-world");
  });

  it("refuses addresses the site uses itself", () => {
    expect(slugProblem("page", "admin")).toContain("cannot start with");
    expect(slugProblem("page", "api/secret")).toContain("cannot start with");
    expect(slugProblem("page", "about/team")).toBeNull();
    expect(slugProblem("page", "")).toBeNull();
    expect(slugProblem("page", "a/b/c/d/e/f")).toContain("five parts");
    expect(slugProblem("post", "category")).not.toBeNull();
    expect(slugProblem("post", "Bad Slug")).not.toBeNull();
  });

  it("knows where each kind of content lives", () => {
    expect(publicPath("page", "")).toBe("/");
    expect(publicPath("post", "hello")).toBe("/blog/hello");
    expect(publicPath("event", "gala")).toBe("/events/gala");
    expect(publicPath("testimonial", "x")).toBeNull();
  });
});

describe("links and images", () => {
  it("accepts ordinary links and refuses script links", () => {
    for (const good of ["/about", "https://example.org/x", "mailto:hi@example.org", "tel:+15550100", "#top"]) {
      expect(isSafeHref(good), good).toBe(true);
    }
    for (const bad of ["javascript:alert(1)", " JaVaScRiPt:alert(1)", "data:text/html,x", "//evil.example", "vbscript:x"]) {
      expect(isSafeHref(bad), bad).toBe(false);
    }
  });

  it("accepts images from the site or https only", () => {
    expect(isSafeImageSrc("/media/a.jpg")).toBe(true);
    expect(isSafeImageSrc("https://example.org/a.png")).toBe(true);
    expect(isSafeImageSrc("http://example.org/a.png")).toBe(false);
    expect(isSafeImageSrc("javascript:alert(1)")).toBe(false);
    expect(isSafeImageSrc("data:image/svg+xml,<svg onload=alert(1)>")).toBe(false);
  });
});

describe("checking content", () => {
  const ids = () => {
    let next = 0;
    return () => `s${++next}`;
  };

  it("lets a draft be unfinished but not a published item", () => {
    expect(() => checkContent("page", { title: "" })).not.toThrow();
    expect(() => checkContent("page", { title: "" }, { strict: true })).toThrow(ContentError);
  });

  it("drops fields it does not know", () => {
    const data = checkContent("post", { title: "Hi", body: "Text", is_admin: true }) as Record<string, unknown>;
    expect(data.is_admin).toBeUndefined();
  });

  it("gives every section an id and keeps the ones it has", () => {
    const data = checkContent(
      "page",
      { title: "Home", sections: [{ type: "hero", props: { heading: "Hi" } }, { id: "keep", type: "text", props: { body: "x" } }] },
      { newId: ids() },
    );
    expect(data.sections?.map((section) => section.id)).toEqual(["s1", "keep"]);
  });

  it("names every problem, in plain words", () => {
    try {
      checkContent("page", {
        title: "Home",
        sections: [{ type: "hero", props: { primaryHref: "javascript:alert(1)" } }, { type: "nope", props: {} }],
      });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(ContentError);
      const problems = (error as ContentError).problems.join(" ");
      expect(problems).toContain("must start with");
      expect(problems).toContain('unknown type "nope"');
    }
  });

  it("refuses content that is not an object", () => {
    expect(() => checkContent("page", "hello")).toThrow(ContentError);
    expect(() => checkContent("page", [])).toThrow(ContentError);
  });

  it("describes every content type and section for assistants", () => {
    for (const type of CONTENT_TYPES) expect(describeContentType(type)).toContain("title");
    expect(new Set(SECTIONS.map((section) => section.type)).size).toBe(SECTIONS.length);
  });
});

describe("the search check", () => {
  const description = "A clear description of the page that is long enough for a search result.";
  it("is ready with a title and a good description", () => {
    expect(searchCheck("page", { title: "About us", description }).label).toBe("Ready");
  });
  it("asks for a description first", () => {
    expect(searchCheck("page", { title: "About us" }).label).toBe("Needs description");
  });
  it("says when a page is hidden from search", () => {
    expect(searchCheck("page", { title: "About us", description, noindex: true }).label).toBe("Hidden");
  });
});

describe("formatted text", () => {
  it("removes scripts, event handlers and unsafe links", () => {
    const html = renderMarkdown(
      'Hello <script>alert(1)</script> <img src=x onerror="alert(1)"> [x](javascript:alert(1)) <iframe src="https://evil.example"></iframe>',
    );
    expect(html).not.toMatch(/<script|onerror|javascript:|<iframe/i);
  });

  it("keeps ordinary formatting and makes outside links safe", () => {
    const html = renderMarkdown("# Title\n\n**Bold** and [a link](https://example.org).");
    expect(html).toContain("<h2");
    expect(html).toContain("<strong>Bold</strong>");
    expect(html).toMatch(/rel="[^"]*noopener/);
  });

  it("makes a short plain summary", () => {
    expect(markdownToText("**Hello** [world](https://example.org)", 50)).toBe("Hello world");
    expect(markdownToText("word ".repeat(100), 40).length).toBeLessThanOrEqual(41);
  });
});

describe("the app's own clock", () => {
  const secret = "a".repeat(40);
  it("accepts only its own token", async () => {
    expect(await isClockToken(secret, await clockToken(secret))).toBe(true);
    expect(await isClockToken(secret, await clockToken("b".repeat(40)))).toBe(false);
    expect(await isClockToken(secret, "")).toBe(false);
    expect(await isClockToken(secret, null)).toBe(false);
  });
});
