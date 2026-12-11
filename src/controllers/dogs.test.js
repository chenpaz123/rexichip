jest.mock("../firebase/firebase", () => ({ db: { collection: jest.fn() } }));
const { addDogToShow } = require("./dogs");

describe("addDogToShow errors", () => {
  test("no data: a JSON error with a status, never undefined", async () => {
    expect(await addDogToShow({ Show: "x" })).toEqual({ message: "שגיאת שרת", status: 500 });
  });

  test("chip not in the registry (empty AnimalDetails): 404", async () => {
    const res = await addDogToShow({ Show: "x", data: {} });
    expect(res.status).toBe(404);
  });
});
