import { POST as createshow } from "./createshow/route";
import { PATCH as updateshow } from "./updateshow/route";
import { DELETE as deleteshow } from "./deleteshow/route";
import { auth } from "@/src/firebase/firebase";
import * as manger from "@/src/controllers/manger";

jest.mock("@/src/firebase/firebase", () => ({ auth: { verifyIdToken: jest.fn() } }));
jest.mock("@/src/controllers/manger", () => ({
  createShow: jest.fn().mockResolvedValue({ status: 201 }),
  updateshow: jest.fn().mockResolvedValue({ status: 201 }),
  deleteShow: jest.fn().mockResolvedValue({ status: 201 }),
}));

const verifyIdToken = jest.mocked(auth.verifyIdToken);

// Real requireManager runs here; only Firebase and the controller are mocked.
const routes = [
  ["createshow", "POST", createshow, "createShow"],
  ["updateshow", "PATCH", updateshow, "updateshow"],
  ["deleteshow", "DELETE", deleteshow, "deleteShow"],
] as const;

describe.each(routes)("/%s", (path, method, handler, controllerFn) => {
  const call = (authorization?: string) =>
    handler(
      new Request(`http://localhost/${path}`, {
        method,
        body: "{}",
        headers: authorization ? { authorization } : {},
      }),
    );

  beforeEach(() => {
    process.env.MANAGER_EMAILS = "boss@example.com";
    verifyIdToken.mockReset();
    jest.mocked(manger[controllerFn]).mockClear();
  });

  test("no Authorization header: 401 and the controller is not called", async () => {
    const res = await call();
    expect(res.status).toBe(401);
    expect(manger[controllerFn]).not.toHaveBeenCalled();
  });

  test("invalid token: 401 and the controller is not called", async () => {
    verifyIdToken.mockRejectedValue(new Error("bad token"));
    const res = await call("Bearer nope");
    expect(res.status).toBe(401);
    expect(manger[controllerFn]).not.toHaveBeenCalled();
  });

  test("allowlisted manager: the controller runs (so the checks above are not vacuous)", async () => {
    verifyIdToken.mockResolvedValue({ email: "boss@example.com" } as never);
    const res = await call("Bearer good");
    expect(res.status).toBe(200);
    expect(manger[controllerFn]).toHaveBeenCalledTimes(1);
  });
});
