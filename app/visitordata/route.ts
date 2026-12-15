// Same path, method and JSON as the old Express route: the pages in public/ still call it.
export async function POST(request: Request) {
  // Imported per request so `next build` never loads Firebase (no credentials at build time).
  const { getvisitordata } = await import("@/src/controllers/visitor");
  const body = (await request.json().catch(() => null)) ?? {}; // Express gave {} for an empty body
  const result = await getvisitordata({
    showdate: body.showdate,
    image: body.image,
    chipnum: body.chipnum,
    show: body.show,
    brucelladate: body.brucelladate,
  });
  return Response.json(result);
}
