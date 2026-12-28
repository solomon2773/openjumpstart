/**
 * Reads how the main part of a page is laid out, so a copy can keep the
 * arrangement and not only the words: text beside a picture, a row of
 * cards, quotes from people, a sign-up box, a block that ends in a button.
 *
 * Only the HTML is read. Styles are not, so the arrangement is worked out
 * from how the page nests its parts. Anything that does not clearly match
 * a known arrangement stays plain text, as before.
 */
import { type AnyNode, type Element, isTag, isText } from "domhandler";

export type Picture = { src: string; alt: string };
export type Button = { label: string; href: string };
export type Card = { title: string; text: string; picture: Picture | null; link: Button | null };
export type Quote = { quote: string; name: string; role: string; picture: Picture | null };

export type Block =
  | { kind: "text"; markdown: string }
  /** Text beside one picture. "opening" is true when it holds the page's main heading. */
  | { kind: "split"; opening: boolean; heading: string; markdown: string; plain: string; picture: Picture; side: "left" | "right"; buttons: Button[] }
  /** A heading, a few words and one or two buttons. */
  | { kind: "callout"; opening: boolean; heading: string; text: string; buttons: Button[] }
  | { kind: "cards"; heading: string; intro: string; items: Card[] }
  | { kind: "quotes"; heading: string; items: Quote[] }
  | { kind: "signup"; heading: string; text: string };

/** What the layout reader needs from the page reader. */
export type Reader = {
  /** Nodes as Markdown, leaving out the elements "omit" names. */
  markdown: (nodes: AnyNode[], omit?: (element: Element) => boolean) => string;
  picture: (img: Element) => Picture | null;
  /** The full address a link leads to, or null when it leads nowhere usable. */
  link: (anchor: Element) => string | null;
  /** Parts that are not content, such as menus. */
  skip: (element: Element) => boolean;
  /** The element holding the page's main heading, if the page has one. */
  mainHeading: Element | null;
};

const MAX_BLOCKS = 60;
const MAX_DEPTH = 24;
const NEVER = new Set(["script", "style", "noscript", "template", "svg", "canvas", "iframe", "object", "embed", "video", "audio", "dialog"]);
const CONTROLS = new Set(["input", "textarea", "select", "button", "form", "label"]);
const WRAPPERS = new Set(["div", "section", "article", "main", "header", "figure", "ul", "ol", "li", "a", "span", "form"]);
const BLOCK_TAGS = new Set(["div", "section", "article", "p", "h1", "h2", "h3", "h4", "h5", "h6", "ul", "ol", "li", "table", "blockquote", "figure", "form", "pre", "hr", "header"]);
const QUOTE_WORDS = /testimonial|review|what (people|they|our \w+|others) (say|said)|kind words|in their words/i;

const squash = (value: string) => value.replace(/\s+/g, " ").trim();
const isHeading = (element: Element) => /^h[1-6]$/.test(element.name);

/** The words inside a node, without scripts, drawings and form controls. */
function words(node: AnyNode): string {
  if (isText(node)) return node.data;
  if (!isTag(node) || NEVER.has(node.name) || CONTROLS.has(node.name)) return "";
  return node.children.map(words).join(" ");
}
const plain = (node: AnyNode) => squash(words(node));

function find(element: Element, test: (found: Element) => boolean, out: Element[] = []): Element[] {
  for (const child of element.children) {
    if (!isTag(child) || NEVER.has(child.name)) continue;
    if (test(child)) out.push(child);
    find(child, test, out);
  }
  return out;
}

type Leaf =
  | { kind: "heading" | "text" | "other"; element: Element }
  | { kind: "button"; element: Element; anchor: Element }
  | { kind: "picture"; element: Element }
  | { kind: "control"; element: Element };

export function readLayout(root: AnyNode[], reader: Reader): Block[] {
  const visible = (element: Element) => !NEVER.has(element.name) && !reader.skip(element);
  const kids = (element: Element) =>
    element.children.filter(
      (child): child is Element =>
        isTag(child) && visible(child) && (plain(child) !== "" || find(child, (found) => found.name === "img" || found.name === "input").length > 0 || child.name === "img" || child.name === "input"),
    );
  const hasOwnWords = (element: Element) => element.children.some((child) => isText(child) && child.data.trim() !== "");
  const holdsBlocks = (element: Element) => element.children.some((child) => isTag(child) && visible(child) && BLOCK_TAGS.has(child.name));

  /** A link that stands by itself, as a button does, and not inside a sentence. */
  const asButton = (element: Element): Element | null => {
    const anchor = element.name === "a" ? element : null;
    if (!anchor || !("href" in anchor.attribs)) return null;
    const label = plain(anchor);
    if (!label || label.length > 40 || find(anchor, (found) => found.name === "img" || BLOCK_TAGS.has(found.name)).length > 0) return null;
    return anchor;
  };

  /** The parts of a container in reading order, looking through boxes that only group other parts. */
  const leaves = (element: Element, depth = 0, out: Leaf[] = []): Leaf[] => {
    if (depth > MAX_DEPTH) return out;
    for (const child of kids(element)) {
      if (child.name === "img") out.push({ kind: "picture", element: child });
      else if (CONTROLS.has(child.name)) out.push({ kind: "control", element: child });
      else if (isHeading(child)) out.push({ kind: "heading", element: child });
      else if (asButton(child) && !hasOwnWords(element)) out.push({ kind: "button", element: child, anchor: child });
      else if (child.name === "blockquote") out.push({ kind: "text", element: child });
      else if (["table", "pre", "hr"].includes(child.name)) out.push({ kind: "other", element: child });
      else if (child.name === "p" || hasOwnWords(child) || !WRAPPERS.has(child.name) || (!holdsBlocks(child) && kids(child).length === 0)) {
        // A paragraph that holds nothing but one link is that link.
        const only = kids(child);
        const anchor = only.length === 1 && !hasOwnWords(child) ? asButton(only[0]) : null;
        if (anchor) out.push({ kind: "button", element: child, anchor });
        else if (plain(child) === "" && find(child, (found) => found.name === "img").length > 0) {
          for (const img of find(child, (found) => found.name === "img")) out.push({ kind: "picture", element: img });
        } else out.push({ kind: "text", element: child });
      } else leaves(child, depth + 1, out);
    }
    return out;
  };

  const buttonsOf = (parts: Leaf[]): Button[] =>
    parts
      .flatMap((leaf) => (leaf.kind === "button" ? [{ label: plain(leaf.anchor).slice(0, 60), href: reader.link(leaf.anchor) ?? "" }] : []))
      .filter((button) => button.href);
  const holdsMainHeading = (element: Element) => {
    for (let node: AnyNode | null = reader.mainHeading; node; node = node.parent as AnyNode | null) if (node === element) return true;
    return false;
  };

  // --- The arrangements ---------------------------------------------------

  /** A box where a visitor types an email address to join a list. */
  const signup = (element: Element): Block | null => {
    const inputs = find(element, (found) => found.name === "input" && !["hidden", "submit", "button", "checkbox", "radio"].includes(found.attribs.type ?? "text"));
    const email = inputs.filter((input) => input.attribs.type === "email" || /e-?mail/i.test(`${input.attribs.name ?? ""} ${input.attribs.placeholder ?? ""} ${input.attribs.id ?? ""}`));
    if (email.length !== 1 || inputs.length > 3) return null;
    if (find(element, (found) => found.name === "textarea" || found.attribs.type === "password").length > 0) return null;
    if (plain(element).length > 600) return null;
    const parts = leaves(element);
    if (parts.some((leaf) => leaf.kind === "picture" || leaf.kind === "other")) return null;
    const heading = parts.find((leaf) => leaf.kind === "heading");
    const text = parts.find((leaf) => leaf.kind === "text");
    return { kind: "signup", heading: heading ? plain(heading.element).slice(0, 160) : "", text: text ? plain(text.element).slice(0, 400) : "" };
  };

  /** Two parts side by side: words in one, a single picture in the other. */
  const split = (element: Element): Block | null => {
    let box = element;
    for (let depth = 0; depth < 4 && kids(box).length === 1 && WRAPPERS.has(kids(box)[0].name) && !hasOwnWords(box); depth += 1) box = kids(box)[0];
    const sides = kids(box);
    if (sides.length !== 2 || hasOwnWords(box)) return null;
    const parts = sides.map((side) => (side.name === "img" ? [{ kind: "picture" as const, element: side }] : leaves(side)));
    const at = parts.findIndex((side) => side.length === 1 && side[0].kind === "picture");
    if (at < 0) return null;
    const wordsSide = parts[1 - at];
    if (wordsSide.length === 0 || wordsSide.some((leaf) => leaf.kind === "picture" || leaf.kind === "control")) return null;
    const picture = reader.picture(parts[at][0].element);
    if (!picture || plain(sides[1 - at]).length < 20) return null;
    const heading = wordsSide[0].kind === "heading" ? wordsSide[0].element : null;
    // Buttons count only at the end, after the words.
    let end = wordsSide.length;
    while (end > 0 && wordsSide[end - 1].kind === "button") end -= 1;
    const trailing = wordsSide.slice(end);
    const left = new Set<Element>([...(heading ? [heading] : []), ...trailing.map((leaf) => leaf.element)]);
    const body = wordsSide.slice(heading ? 1 : 0, end);
    return {
      kind: "split",
      opening: holdsMainHeading(element),
      heading: heading ? plain(heading).slice(0, 160) : "",
      markdown: reader.markdown([sides[1 - at]], (found) => left.has(found)),
      plain: squash(body.map((leaf) => plain(leaf.element)).join(" ")),
      picture,
      side: at === 0 ? "left" : "right",
      buttons: buttonsOf(trailing).slice(0, 2),
    };
  };

  /** A heading, at most a few short lines, and one or two buttons. */
  const callout = (element: Element): Block | null => {
    if (hasOwnWords(element)) return null;
    const parts = leaves(element);
    if (parts.length < 2 || parts[0].kind !== "heading") return null;
    let end = parts.length;
    while (end > 0 && parts[end - 1].kind === "button") end -= 1;
    const buttons = buttonsOf(parts.slice(end));
    const middle = parts.slice(1, end);
    if (buttons.length < 1 || buttons.length > 2 || middle.length > 2 || middle.some((leaf) => leaf.kind !== "text")) return null;
    // Words with links or lists in them are text to read, not a line above a button.
    if (middle.some((leaf) => find(leaf.element, (found) => ["a", "ul", "ol"].includes(found.name)).length > 0)) return null;
    const text = squash(middle.map((leaf) => plain(leaf.element)).join(" "));
    if (text.length > 400) return null;
    return { kind: "callout", opening: holdsMainHeading(element), heading: plain(parts[0].element).slice(0, 160), text, buttons };
  };

  /** Several boxes of the same make side by side: cards, or quotes from people. */
  const group = (element: Element, heading: string): Extract<Block, { kind: "cards" | "quotes" }> | null => {
    const items = kids(element);
    if (items.length < 2 || items.length > 24 || hasOwnWords(element)) return null;
    const tag = items[0].name;
    if (!["div", "li", "article", "a"].includes(tag) || items.some((item) => item.name !== tag)) return null;
    const make = squash(items[0].attribs.class ?? "");
    const sameMake = make !== "" && items.every((item) => squash(item.attribs.class ?? "") === make);
    if (!sameMake && tag !== "li" && tag !== "article") return null;
    const parts = items.map((item) => leaves(item));
    if (items.some((item) => plain(item).length > 900 || plain(item).length < 10)) return null;
    if (parts.some((leafs) => leafs.some((leaf) => leaf.kind === "control" || leaf.kind === "other"))) return null;

    const pictureOf = (leafs: Leaf[]) => {
      const leaf = leafs.find((found) => found.kind === "picture");
      return leaf ? reader.picture(leaf.element) : null;
    };
    const marked =
      QUOTE_WORDS.test(heading) ||
      QUOTE_WORDS.test(`${element.attribs.class ?? ""} ${element.attribs.id ?? ""} ${make}`) ||
      items.every((item) => find(item, (found) => found.name === "blockquote" || found.name === "q").length > 0);
    if (marked) {
      const quotes = parts.map((leafs): Quote | null => {
        const lines = leafs.filter((leaf) => leaf.kind === "text" || leaf.kind === "heading").map((leaf) => plain(leaf.element)).filter(Boolean);
        const quote = lines.reduce((longest, line) => (line.length > longest.length ? line : longest), "");
        if (quote.length < 20) return null;
        const credit = lines.filter((line) => line !== quote && line.length <= 160).at(-1) ?? "";
        const [name, ...rest] = credit.split(/\s*[,|–—]\s+/);
        return { quote: quote.replace(/^["“”'‘]+|["“”'’]+$/g, "").slice(0, 800), name: squash(name).slice(0, 120), role: squash(rest.join(", ")).slice(0, 120), picture: pictureOf(leafs) };
      });
      if (quotes.every((quote): quote is Quote => quote !== null)) return { kind: "quotes", heading, items: quotes };
      return null;
    }

    const cards = parts.map((leafs, index): Card | null => {
      const titles = leafs.filter((leaf) => leaf.kind === "heading");
      if (titles.length !== 1) return null;
      const text = squash(leafs.filter((leaf) => leaf.kind === "text").map((leaf) => plain(leaf.element)).join(" "));
      const button = buttonsOf(leafs)[0] ?? null;
      // A card that is one link as a whole, or holds links to one place only, leads there.
      const anchors = [items[index], ...find(items[index], () => true)].filter((found) => found.name === "a" && "href" in found.attribs);
      const places = [...new Set(anchors.map((anchor) => reader.link(anchor)).filter((href): href is string => href !== null))];
      const whole = places.length === 1 ? places[0] : null;
      return {
        title: plain(titles[0].element).slice(0, 120),
        text: text.slice(0, 600),
        picture: pictureOf(leafs),
        link: button ?? (whole ? { label: "", href: whole } : null),
      };
    });
    if (!cards.every((card): card is Card => card !== null && card.title !== "")) return null;
    return { kind: "cards", heading, intro: "", items: cards };
  };

  // --- The walk -----------------------------------------------------------

  const blocks: Block[] = [];
  let run: AnyNode[] = [];
  const flush = () => {
    const markdown = run.length > 0 ? reader.markdown(run) : "";
    run = [];
    if (markdown) blocks.push({ kind: "text", markdown });
  };
  /**
   * A row of cards often has its heading just above it. That heading, and
   * one line of words under it, are taken from the text gathered so far.
   */
  const takeHeading = (take: boolean): { heading: string; intro: string } => {
    const at = run.length - 1;
    const last = run[at];
    const before = run[at - 1];
    if (last && isTag(last) && isHeading(last)) {
      if (take) run.length = at;
      return { heading: plain(last).slice(0, 160), intro: "" };
    }
    const line = last && isTag(last) && plain(last).length <= 600 && find(last, (found) => found.name === "img").length === 0 && last.name !== "img";
    if (line && before && isTag(before) && isHeading(before)) {
      if (take) run.length = at - 1;
      return { heading: plain(before).slice(0, 160), intro: plain(last) };
    }
    return { heading: "", intro: "" };
  };

  const walk = (nodes: AnyNode[], depth: number) => {
    for (const node of nodes) {
      if (blocks.length >= MAX_BLOCKS || depth > MAX_DEPTH) {
        run.push(node);
        continue;
      }
      if (!isTag(node)) {
        if (isText(node) && node.data.trim() !== "") run.push(node);
        continue;
      }
      if (!visible(node)) continue;
      if (WRAPPERS.has(node.name) && node.name !== "a" && node.name !== "span") {
        const joined = signup(node);
        if (joined) {
          flush();
          blocks.push(joined);
          continue;
        }
        const many = group(node, takeHeading(false).heading);
        if (many) {
          const { heading, intro } = takeHeading(true);
          flush();
          blocks.push(many.kind === "cards" ? { ...many, heading, intro } : { ...many, heading });
          continue;
        }
        const found = split(node) ?? callout(node);
        if (found) {
          flush();
          blocks.push(found);
          continue;
        }
        if (!hasOwnWords(node) && holdsBlocks(node) && !["ul", "ol", "li", "figure"].includes(node.name)) {
          walk(node.children, depth + 1);
          continue;
        }
      }
      run.push(node);
    }
  };
  walk(root, 0);
  flush();
  return blocks;
}
