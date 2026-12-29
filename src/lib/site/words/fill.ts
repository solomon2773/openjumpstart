/** Puts values into a sentence: fill("Learn more about {title}", { title: "Coding" }). */
export function fill(sentence: string, values: Record<string, string>): string {
  return sentence.replace(/\{(\w+)\}/g, (whole, name: string) => values[name] ?? whole);
}
