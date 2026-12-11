// Same path, method and JSON as the old Express route: the pages in public/ still call it.
export async function PATCH(request: Request) {
  // Imported per request so `next build` never loads Firebase (no credentials at build time).
  const { requireManager } = await import("@/src/middleware/requireManager");
  const denied = await requireManager(request);
  if (denied) return denied;
  const { updateshow } = await import("@/src/controllers/manger");
  const body = (await request.json().catch(() => null)) ?? {}; // Express gave {} for an empty body
  const result = await updateshow(body.oldshow, body.updatedshow);
  return Response.json(result);
}
