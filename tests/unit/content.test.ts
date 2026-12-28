import { describe, expect, it, vi } from "vitest";
import { clockToken, isClockToken } from "@/lib/clock";
import { isSafeHref, isSafeImageSrc } from "@/lib/content/fields";
import { publicPath, slugProblem, slugify, tidySlug } from "@/lib/content/paths";
import { searchCheck } from "@/lib/content/search-check";
import { SECTIONS, needsLightText } from "@/lib/content/sections";
import { CONTENT_TYPES, ContentError, checkContent, describeContentType, describeSections } from "@/lib/content/types";
import { isHtml, markdownToText, renderMarkdown } from "@/lib/markdown";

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

describe("text from the visual editor", () => {
  it("keeps the formatting the editor offers", () => {
    const html = renderMarkdown(
      '<h2 style="text-align: center">Our work</h2><p>We <u>teach</u>, <mark style="background-color: #fff3a3">mentor</mark> and <span style="color: #c8254b">fund</span>.</p><table><tbody><tr><th colspan="2"><p>Year</p></th></tr><tr><td><p>2025</p></td><td><p>40</p></td></tr></tbody></table><img src="/media/0123456789abcdef/original.jpg" alt="Students">',
    );
    expect(html).toContain('<h2 style="text-align:center">Our work</h2>');
    expect(html).toContain("<u>teach</u>");
    expect(html).toContain('<mark style="background-color:#fff3a3">mentor</mark>');
    expect(html).toContain('<span style="color:#c8254b">fund</span>');
    expect(html).toContain('<th colspan="2">');
    expect(html).toContain('<img src="/media/0123456789abcdef/original.jpg" alt="Students"');
  });

  it("removes what could harm a visitor or break the page", () => {
    const html = renderMarkdown(
      '<p style="position: fixed; font-size: 90px; text-align: right" onclick="steal()">Hi<script>steal()</script></p><p><a href="javascript:steal()">link</a><img src="x" onerror="steal()"><iframe src="https://example.com"></iframe><span style="color: url(https://example.com/x)">text</span></p><h1>Second title</h1>',
    );
    expect(html).not.toMatch(/script|steal|onclick|onerror|iframe|javascript|position|font-size|url\(/);
    expect(html).toContain('<p style="text-align:right">Hi</p>');
    expect(html).toContain("text");
    // A page has one title, so a typed first-level heading becomes a second-level one.
    expect(html).toContain("<h2>Second title</h2>");
  });

  it("gives the same result every time, so pages can be built ahead of visits", () => {
    // Next.js refuses to pre-build a page whose rendering asks for a random number.
    const random = vi.spyOn(Math, "random");
    renderMarkdown('<p style="text-align: center">Hi <span style="color: #c8254b">there</span></p>');
    expect(random).not.toHaveBeenCalled();
    random.mockRestore();
  });

  it("still reads text written as Markdown", () => {
    expect(renderMarkdown("Some **bold** text.")).toContain("<strong>bold</strong>");
    expect(isHtml("<p>Hello</p>")).toBe(true);
    expect(isHtml("  <h2 style=\"text-align: center\">Hello</h2>")).toBe(true);
    expect(isHtml("Hello <b>there</b>")).toBe(false);
    expect(isHtml("1 < 2 and 3 > 2")).toBe(false);
  });

  it("gives its plain text for summaries", () => {
    expect(markdownToText("<h2>Our work</h2><p>We <strong>teach</strong> &amp; mentor.</p>", 80)).toBe("Our work We teach & mentor.");
  });
});

describe("the design of a section", () => {
  const page = (design: unknown) =>
    checkContent("page", { title: "Home", sections: [{ id: "a", type: "text", props: { body: "Hello" }, design }] }).sections![0];

  it("keeps the choices that were made and nothing else", () => {
    expect(page({ background: "dark", align: "center", width: "", space: "large", anchor: "Our Team!" }).design).toEqual({
      background: "dark",
      align: "center",
      space: "large",
      anchor: "our-team",
    });
    expect(page({ background: "", align: "", width: "", space: "", anchor: "" }).design).toBeUndefined();
    expect(page(undefined).design).toBeUndefined();
  });

  it("keeps an own color only with the own-color background", () => {
    expect(page({ background: "custom", color: "#102030" }).design).toEqual({ background: "custom", color: "#102030" });
    expect(page({ background: "tint", color: "#102030" }).design).toEqual({ background: "tint" });
  });

  it("refuses a choice that does not exist", () => {
    expect(() => page({ background: "rainbow" })).toThrow(ContentError);
    expect(() => page({ background: "custom", color: "red; position: fixed" })).toThrow(ContentError);
  });

  it("picks light text for dark backgrounds", () => {
    expect(needsLightText("#14151c")).toBe(true);
    expect(needsLightText("#c8254b")).toBe(true);
    expect(needsLightText("#f3f4fc")).toBe(false);
    expect(needsLightText("#ffd400")).toBe(false);
    expect(needsLightText("not a color")).toBe(false);
  });

  it("is described to chat assistants", () => {
    expect(describeSections()).toContain("## design (optional, on any section)");
    expect(describeSections()).toContain('- background (one of "", "plain", "tint", "dark", "accent", "custom")');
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
