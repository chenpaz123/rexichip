// Same path, method and JSON as the old Express route: the pages in public/ still call it.
export async function POST(request: Request) {
  // Imported per request so `next build` never loads Firebase (no credentials at build time).
  const { requireManager } = await import("@/src/middleware/requireManager");
  const denied = await requireManager(request);
  if (denied) return denied;
  const { createShow } = await import("@/src/controllers/manger");
  const body = (await request.json().catch(() => null)) ?? {}; // Express gave {} for an empty body
  const result = await createShow(body.showName, body.date, body.desc);
  return Response.json(result);
}
