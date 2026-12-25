// Regenerates src/lib/db/schema-oauth.ts after upgrading the sign-in plugins:
//   node scripts/generate-oauth-schema.mjs src/lib/db/schema-oauth.ts
// Then run `npm run db:generate` to create the migration.
import { writeFileSync } from "node:fs";
import { getAuthTables } from "better-auth/db";
import { jwt } from "better-auth/plugins";
import { mcp } from "@better-auth/mcp";
import { cimd } from "@better-auth/cimd";
import { fetchClientMetadataResource } from "@better-auth/cimd/node";
const tables = getAuthTables({
  plugins: [
    jwt(),
    mcp({ loginPage: "/sign-in", consentPage: "/consent", resource: "https://example.org/api/mcp" }),
    cimd({ fetchClientMetadataResource, metadataProfile: "mcp-2026-07-28" }),
  ],
});
const snake = (s) => s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
const exportName = (m) => `${m}s`;
const tableName = (m) => (m === "jwks" ? "jwks" : `${snake(m)}s`);
const refTable = { user: "users", session: "sessions" };
let out = `/**
 * Tables for the chat connection's sign-in (OAuth 2.1), used when a coworker
 * connects Claude, ChatGPT or another assistant to the site.
 *
 * Their shape is set by the Better Auth MCP, OAuth provider and JWT plugins.
 * This file is generated from those plugins: see scripts/generate-oauth-schema.mjs.
 */
import { boolean, index, integer, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { sessions, users } from "./schema";
`;
const col = (name, d) => {
  const c = snake(name);
  let s;
  switch (d.type) {
    case "string": s = `text("${c}")`; break;
    case "string[]": s = `text("${c}").array()`; break;
    case "boolean": s = `boolean("${c}")`; break;
    case "number": s = `integer("${c}")`; break;
    case "date": s = `timestamp("${c}", { withTimezone: true })`; break;
    case "json": s = `jsonb("${c}")`; break;
    default: throw new Error(`type ${d.type}`);
  }
  if (d.required !== false) s += ".notNull()";
  if (d.unique) s += ".unique()";
  if (d.references) {
    const target = refTable[d.references.model] ?? exportName(d.references.model);
    const on = d.references.onDelete ? `, { onDelete: "${d.references.onDelete}" }` : `, { onDelete: "cascade" }`;
    s += `\n      .references(() => ${target}.${d.references.field}${on})`;
  }
  return `    ${name}: ${s},`;
};
for (const [model, t] of Object.entries(tables)) {
  if (["user", "session", "account", "verification", "rateLimit"].includes(model)) continue;
  const indexes = Object.entries(t.fields).filter(([, d]) => d.index).map(([f]) => f);
  out += `\nexport const ${exportName(model)} = pgTable(\n  "${tableName(model)}",\n  {\n    id: text("id").primaryKey(),\n`;
  out += Object.entries(t.fields).map(([f, d]) => col(f, d)).join("\n");
  out += `\n  },`;
  if (indexes.length) {
    out += `\n  (table) => [\n${indexes.map((f) => `    index("${tableName(model)}_${snake(f)}_idx").on(table.${f}),`).join("\n")}\n  ],`;
  }
  out += `\n);\n`;
}
writeFileSync(process.argv[2], out);
