import webConfig from "@/public/scripts/firebaseconfig.example.json";

// The pages in public/scripts import this URL as JSON. The browser key is public by design
// (Firebase rules guard the data) but stays out of git, so it comes from the environment.
export const dynamic = "force-dynamic";

export function GET() {
  const apiKey = process.env.FIREBASE_WEB_API_KEY?.trim();
  const headers = { "Cache-Control": "no-store" };
  if (!apiKey) {
    return Response.json({ error: "Firebase web configuration is unavailable" }, { status: 503, headers });
  }
  return Response.json({ ...webConfig, apiKey }, { headers });
}
