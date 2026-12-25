import { isMediaId, parseMediaName } from "@/lib/media/rules";
import { readMediaFile } from "@/lib/media/service";

type Params = { params: Promise<{ id: string; name: string }> };

/**
 * Serves pictures from the library. Every file has its own address that
 * never changes, so browsers may keep it for a year. Files are served
 * locked down: even if someone opens an SVG directly, nothing in it runs.
 */
export async function GET(_request: Request, { params }: Params) {
  const { id, name } = await params;
  const wanted = isMediaId(id) ? parseMediaName(name) : null;
  if (!wanted) return new Response("Not found", { status: 404 });
  const file = await readMediaFile(id, wanted);
  if (!file) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(file.body), {
    headers: {
      "content-type": file.contentType,
      "content-length": String(file.body.length),
      "cache-control": "public, max-age=31536000, immutable",
      "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      "x-content-type-options": "nosniff",
      "cross-origin-resource-policy": "cross-origin",
    },
  });
}
