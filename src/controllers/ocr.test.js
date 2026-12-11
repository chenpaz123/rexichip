jest.mock("../utils/ocr.js", () => ({ ...jest.requireActual("../utils/ocr.js"), ReadText: jest.fn() }));
const { ReadText } = require("../utils/ocr.js");
const { ocr } = require("./ocr");

describe("ocr input", () => {
  beforeEach(() => ReadText.mockReset().mockResolvedValue("939000011003017 26/04/2022 Negative"));

  test("anything but an https i.imgur.com URL never reaches OCR", async () => {
    for (const image of [
      "http://i.imgur.com/x.jpg", // plain http
      "https://i.imgur.com.evil.com/x.jpg", // look-alike host
      "https://evil.com/i.imgur.com/x.jpg", // imgur only in the path
      "https://evil.com\\@i.imgur.com/x.jpg", // backslash: real host is evil.com
      "https://169.254.169.254/", // cloud metadata
      "https://imgur.com/x.jpg", // other imgur host
      "https://i.imgur.com:8443/x.jpg", // non-default port
      "https://u:p@i.imgur.com/x.jpg", // userinfo
      "/etc/passwd",
      "src/test.jpg",
      "file:///etc/passwd",
      "",
      undefined,
      null,
      { url: "https://i.imgur.com/x.jpg" },
      ["https://i.imgur.com/x.jpg"],
    ]) {
      expect(await ocr(image)).toEqual({ status: 405, message: "אין תמונה" });
    }
    expect(ReadText).not.toHaveBeenCalled();
  });

  test("an https i.imgur.com URL is processed", async () => {
    const res = await ocr("https://i.imgur.com/abc.jpg");
    expect(ReadText).toHaveBeenCalledWith("https://i.imgur.com/abc.jpg");
    expect(res).toMatchObject({ status: 200, chip: "939000011003017", date: "26/04/2022", result: true });
  });

  test("OCR gets the normalized URL, not the raw string", async () => {
    // A leading space would make tesseract treat the raw string as a file path.
    await ocr(" https://I.IMGUR.COM/a.jpg");
    expect(ReadText).toHaveBeenCalledWith("https://i.imgur.com/a.jpg");
  });
});
