// Same path, method and JSON as the old Express route: the pages in public/ still call it.
export async function POST(request: Request) {
  // Imported per request so `next build` never loads Firebase (no credentials at build time).
  const { addDogToShow } = await import("@/src/controllers/dogs");
  const body = (await request.json().catch(() => null)) ?? {}; // Express gave {} for an empty body
  const result = await addDogToShow({ data: body.data, Show: body.Show });
  return Response.json(result);
}
