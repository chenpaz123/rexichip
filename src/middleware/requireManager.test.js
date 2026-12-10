jest.mock("../firebase/firebase", () => ({ auth: { verifyIdToken: jest.fn() } }));
const { auth } = require("../firebase/firebase");
const { requireManager } = require("./requireManager");

const run = async (authorization) => {
  const req = { headers: authorization ? { authorization } : {} };
  const res = { status: jest.fn().mockReturnThis(), send: jest.fn() };
  const next = jest.fn();
  await requireManager(req, res, next);
  return { res, next };
};

describe("requireManager", () => {
  beforeEach(() => {
    process.env.MANAGER_EMAILS = "boss@example.com, Second@Example.com";
    auth.verifyIdToken.mockReset();
  });

  test("allowlisted manager passes (email match is case-insensitive)", async () => {
    auth.verifyIdToken.mockResolvedValue({ email: "second@example.com" });
    const { res, next } = await run("Bearer good-token");
    expect(auth.verifyIdToken).toHaveBeenCalledWith("good-token");
    expect(next).toHaveBeenCalled();
    expect(res.status).not.toHaveBeenCalled();
  });

  test("valid Firebase user who is not on the allowlist is rejected", async () => {
    auth.verifyIdToken.mockResolvedValue({ email: "stranger@example.com" });
    const { res, next } = await run("Bearer some-token");
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(401);
  });

  test("missing or malformed header is rejected without calling Firebase", async () => {
    for (const header of [undefined, "", "Basic abc", "Bearer"]) {
      const { res, next } = await run(header);
      expect(next).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(401);
    }
    expect(auth.verifyIdToken).not.toHaveBeenCalled();
  });

  test("invalid or expired token is rejected", async () => {
    auth.verifyIdToken.mockRejectedValue(new Error("auth/id-token-expired"));
    const { res, next } = await run("Bearer expired");
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(401);
  });

  test("empty MANAGER_EMAILS lets nobody in", async () => {
    process.env.MANAGER_EMAILS = "";
    auth.verifyIdToken.mockResolvedValue({ email: "" });
    const { res, next } = await run("Bearer token");
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(401);
  });
});
