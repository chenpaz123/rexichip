jest.mock("../utils/ocr.js", () => ({ ...jest.requireActual("../utils/ocr.js"), ReadText: jest.fn() }));
const { ReadText } = require("../utils/ocr.js");
const { ocr } = require("./ocr");

describe("ocr input", () => {
  beforeEach(() => ReadText.mockReset().mockResolvedValue("939000011003017 26/04/2022 Negative"));

  test("local paths and non-strings never reach OCR", async () => {
    for (const image of ["/etc/passwd", "src/test.jpg", "file:///etc/passwd", undefined, { url: "x" }]) {
      expect(await ocr(image)).toEqual({ status: 405, message: "אין תמונה" });
    }
    expect(ReadText).not.toHaveBeenCalled();
  });

  test("an https image URL is processed", async () => {
    const res = await ocr("https://i.imgur.com/abc.jpg");
    expect(ReadText).toHaveBeenCalledWith("https://i.imgur.com/abc.jpg");
    expect(res).toMatchObject({ status: 200, chip: "939000011003017", date: "26/04/2022", result: true });
  });
});
