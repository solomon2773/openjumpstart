import { NotAllowedError } from "@/lib/actor";
import { adminActor, getCurrentUser } from "@/lib/auth/session";
import { ContentError } from "@/lib/content/types";
import { getEnv } from "@/lib/env";
import { MAX_UPLOAD_BYTES } from "@/lib/media/rules";
import { addPicture, listMedia } from "@/lib/media/service";

function problem(message: string, status: number) {
  return Response.json({ error: message }, { status });
}

/** The newest pictures in the library, for the picture chooser. */
export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return problem("Sign in first.", 401);
  const search = new URL(request.url).searchParams.get("search") ?? undefined;
  const items = await listMedia({ search, limit: 60 });
  return Response.json({
    items: items.map(({ id, src, alt, filename }) => ({ id, src, alt, filename })),
  });
}

/** Uploads one picture. Signed-in people who may write drafts only. */
export async function POST(request: Request) {
  // A form on another website must not be able to upload as the visitor.
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(getEnv().SITE_URL).origin) {
    return problem("This request did not come from the admin screen.", 403);
  }
  const user = await getCurrentUser();
  if (!user) return problem("Sign in first.", 401);

  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_UPLOAD_BYTES + 64 * 1024) {
    return problem(`The file is too large. The limit is ${MAX_UPLOAD_BYTES / 1024 / 1024} MB.`, 413);
  }
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return problem("The upload could not be read.", 400);
  }
  const file = form.get("file");
  if (!(file instanceof File)) return problem("Choose a picture to upload.", 400);
  if (file.size > MAX_UPLOAD_BYTES) {
    return problem(`The file is too large. The limit is ${MAX_UPLOAD_BYTES / 1024 / 1024} MB.`, 413);
  }
  const alt = form.get("alt");
  try {
    const item = await addPicture(adminActor(user), {
      bytes: Buffer.from(await file.arrayBuffer()),
      filename: file.name,
      alt: typeof alt === "string" ? alt : "",
    });
    return Response.json({ item: { id: item.id, src: item.src, alt: item.alt, filename: item.filename } });
  } catch (error) {
    if (error instanceof ContentError) return problem(error.message, 400);
    if (error instanceof NotAllowedError) return problem(error.message, 403);
    throw error;
  }
}
