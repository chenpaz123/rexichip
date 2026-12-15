import { GET } from "./route";

describe("/scripts/firebaseconfig.json", () => {
  afterEach(() => {
    delete process.env.FIREBASE_WEB_API_KEY;
  });

  test("no key configured: 503, and no placeholder key leaks to the browser", async () => {
    const res = GET();
    expect(res.status).toBe(503);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(JSON.stringify(await res.json())).not.toContain("YOUR_FIREBASE_API_KEY");
  });

  test("whitespace-only key counts as unset", () => {
    process.env.FIREBASE_WEB_API_KEY = "   ";
    expect(GET().status).toBe(503);
  });

  test("key from the environment replaces the placeholder; the rest of the config stays", async () => {
    process.env.FIREBASE_WEB_API_KEY = "  test-key \n";
    const res = GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toMatchObject({ apiKey: "test-key", projectId: "dog-search-17ece" });
  });
});
