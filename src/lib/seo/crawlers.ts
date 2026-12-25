/**
 * The automated visitors that AI companies send, in two groups a site
 * owner can allow or block separately.
 *
 * "AI search and assistants" fetch a page to answer someone's question,
 * usually with a link back to the site. "AI training" crawlers collect
 * text to train future models. The names are the ones each company
 * publishes. New ones appear over time; add them here.
 */
export const AI_SEARCH_CRAWLERS = [
  "OAI-SearchBot",
  "ChatGPT-User",
  "Claude-SearchBot",
  "Claude-User",
  "PerplexityBot",
  "Perplexity-User",
  "DuckAssistBot",
  "MistralAI-User",
] as const;

export const AI_TRAINING_CRAWLERS = [
  "GPTBot",
  "ClaudeBot",
  "Google-Extended",
  "Applebot-Extended",
  "CCBot",
  "Bytespider",
  "meta-externalagent",
  "Amazonbot",
  "cohere-ai",
] as const;

/** Parts of the site that are never for crawlers. */
export const PRIVATE_PATHS = ["/admin", "/api/", "/preview/", "/sign-in", "/setup", "/invite/", "/consent", "/unsubscribe/", "/donate/thanks"];

export type CrawlerChoices = { visible: boolean; aiSearch: "allow" | "block"; aiTraining: "allow" | "block" };

/** The robots.txt file for the site's choices. */
export function robotsTxt(choices: CrawlerChoices, siteUrl: string): string {
  const site = siteUrl.replace(/\/$/, "");
  if (!choices.visible) {
    return ["# This site has asked not to be listed by search engines.", "User-agent: *", "Disallow: /", ""].join("\n");
  }
  const lines = ["User-agent: *", "Allow: /", ...PRIVATE_PATHS.map((path) => `Disallow: ${path}`), ""];
  const group = (title: string, names: readonly string[], choice: "allow" | "block") => {
    lines.push(`# ${title}: ${choice === "allow" ? "allowed" : "blocked"}`);
    for (const name of names) lines.push(`User-agent: ${name}`);
    if (choice === "allow") lines.push("Allow: /", ...PRIVATE_PATHS.map((path) => `Disallow: ${path}`));
    else lines.push("Disallow: /");
    lines.push("");
  };
  group("AI search and assistants", AI_SEARCH_CRAWLERS, choices.aiSearch);
  group("AI training", AI_TRAINING_CRAWLERS, choices.aiTraining);
  lines.push(`Sitemap: ${site}/sitemap.xml`, "");
  return lines.join("\n");
}
