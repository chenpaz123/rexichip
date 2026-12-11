jest.mock("../firebase/firebase", () => ({ auth: { verifyIdToken: jest.fn() } }));
const { auth } = require("../firebase/firebase");
const { requireManager } = require("./requireManager");

const run = (authorization) =>
  requireManager(new Request("http://localhost/createshow", { headers: authorization ? { authorization } : {} }));

describe("requireManager", () => {
  beforeEach(() => {
    process.env.MANAGER_EMAILS = "boss@example.com, Second@Example.com";
    auth.verifyIdToken.mockReset();
  });

  test("allowlisted manager passes (email match is case-insensitive)", async () => {
    auth.verifyIdToken.mockResolvedValue({ email: "second@example.com" });
    const res = await run("Bearer good-token");
    expect(auth.verifyIdToken).toHaveBeenCalledWith("good-token");
    expect(res).toBeNull();
  });

  test("valid Firebase user who is not on the allowlist is rejected", async () => {
    auth.verifyIdToken.mockResolvedValue({ email: "stranger@example.com" });
    const res = await run("Bearer some-token");
    expect(res.status).toBe(401);
  });

  test("missing or malformed header is rejected without calling Firebase", async () => {
    for (const header of [undefined, "", "Basic abc", "Bearer"]) {
      const res = await run(header);
      expect(res.status).toBe(401);
    }
    expect(auth.verifyIdToken).not.toHaveBeenCalled();
  });

  test("invalid or expired token is rejected", async () => {
    auth.verifyIdToken.mockRejectedValue(new Error("auth/id-token-expired"));
    const res = await run("Bearer expired");
    expect(res.status).toBe(401);
  });

  test("empty MANAGER_EMAILS lets nobody in", async () => {
    process.env.MANAGER_EMAILS = "";
    auth.verifyIdToken.mockResolvedValue({ email: "" });
    const res = await run("Bearer token");
    expect(res.status).toBe(401);
  });

  test("rejection body is the same JSON the old Express middleware sent", async () => {
    const res = await run(undefined);
    expect(await res.json()).toEqual({ status: 401, message: "unauthorized" });
  });
});
