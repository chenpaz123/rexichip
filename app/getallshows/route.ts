// Same path, method and JSON as the old Express route: the pages in public/ still call it.
export const dynamic = "force-dynamic";

export async function GET() {
  // Imported per request so `next build` never loads Firebase (no credentials at build time).
  const { getallshows } = await import("@/src/controllers/manger");
  const result = await getallshows();
  return Response.json(result);
}
