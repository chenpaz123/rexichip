jest.mock("./ocr", () => ({ ocr: jest.fn() }));
jest.mock("./brucella", () => ({ brucellafiresotre: jest.fn() }));
const { ocr } = require("./ocr");
const { brucellafiresotre } = require("./brucella");
const { getvisitordata } = require("./visitor");

const CHIP = "939000007508553";
const SHOW = "תערוכה בין לאומית - 26.05.2023";
const base = {
  showdate: "26.05.2023",
  image: "data:image/jpeg;base64,/9j/4AAQ",
  chipnum: CHIP,
  show: SHOW,
  brucelladate: "10/04/2023",
};

describe("getvisitordata", () => {
  beforeEach(() => {
    ocr.mockReset();
    brucellafiresotre.mockReset().mockResolvedValue({ status: 201 });
  });

  test("valid certificate: server saves the date once and returns 201", async () => {
    ocr.mockResolvedValue({ date: "10.04.2023", chip: CHIP, result: true });
    const res = await getvisitordata(base);
    expect(res.status).toBe(201);
    expect(res.date).toBe("10/04/2023");
    expect(brucellafiresotre).toHaveBeenCalledTimes(1);
    expect(brucellafiresotre).toHaveBeenCalledWith(SHOW, CHIP, "10/04/2023");
  });

  test("image rejected by ocr (not an image data URL): 405 passed through, nothing saved", async () => {
    ocr.mockResolvedValue({ status: 405, message: "אין תמונה" });
    const res = await getvisitordata({ ...base, image: "https://evil.com/x.jpg" });
    expect(res).toEqual({ status: 405, message: "אין תמונה" });
    expect(brucellafiresotre).not.toHaveBeenCalled();
  });

  test("typed date differs from the certificate: 408 and nothing saved", async () => {
    ocr.mockResolvedValue({ date: "10.04.2023", chip: CHIP, result: true });
    const res = await getvisitordata({ ...base, brucelladate: "11/04/2023" });
    expect(res.status).toBe(408);
    expect(brucellafiresotre).not.toHaveBeenCalled();
  });

  test("not negative: 407 with the date, even on a fresh process (date2 bug)", async () => {
    ocr.mockResolvedValue({ date: "10.04.2023", chip: CHIP, result: false });
    const res = await getvisitordata(base);
    expect(res.status).toBe(407);
    expect(res.date).toBe("10/04/2023");
    expect(brucellafiresotre).not.toHaveBeenCalled();
  });

  test("chip mismatch: 406 and nothing saved", async () => {
    ocr.mockResolvedValue({ date: "10.04.2023", chip: "111111111111111", result: true });
    const res = await getvisitordata(base);
    expect(res.status).toBe(406);
    expect(brucellafiresotre).not.toHaveBeenCalled();
  });

  test("certificate older than a year before the show: 402 and nothing saved", async () => {
    ocr.mockResolvedValue({ date: "10.04.2021", chip: CHIP, result: true });
    const res = await getvisitordata({ ...base, brucelladate: "10/04/2021" });
    expect(res.status).toBe(402);
    expect(brucellafiresotre).not.toHaveBeenCalled();
  });

  test("no image: 405", async () => {
    const res = await getvisitordata({ ...base, image: undefined });
    expect(res.status).toBe(405);
    expect(ocr).not.toHaveBeenCalled();
  });

  test("Firestore write fails: 400, not a false success", async () => {
    ocr.mockResolvedValue({ date: "10.04.2023", chip: CHIP, result: true });
    brucellafiresotre.mockResolvedValue({ status: 400 });
    const res = await getvisitordata(base);
    expect(res.status).toBe(400);
  });
});
