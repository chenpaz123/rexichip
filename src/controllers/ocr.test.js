jest.mock("../utils/ocr.js", () => ({ ...jest.requireActual("../utils/ocr.js"), ReadText: jest.fn() }));
const { ReadText } = require("../utils/ocr.js");
const { ocr } = require("./ocr");

const REJECTED = { status: 405, message: "אין תמונה" };
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(32, 1)]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.alloc(32, 1)]);
const WEBP = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBP"), Buffer.alloc(16)]);
const dataUrl = (bytes, type = "image/jpeg") => `data:${type};base64,${bytes.toString("base64")}`;

describe("ocr input", () => {
  beforeEach(() => ReadText.mockReset().mockResolvedValue("939000011003017 26/04/2022 Negative"));

  test("anything but an inline JPEG data URL never reaches OCR", async () => {
    for (const image of [
      "https://i.imgur.com/x.jpg", // the server must never fetch a URL
      "http://example.com/x.jpg",
      "https://169.254.169.254/", // cloud metadata
      "/etc/passwd",
      "src/test.jpg",
      "file:///etc/passwd",
      `data:text/plain;base64,${JPEG.toString("base64")}`, // wrong type
      `data:image/gif;base64,${JPEG.toString("base64")}`, // image type we don't accept
      dataUrl(PNG, "image/png"), // the page only sends JPEG
      dataUrl(WEBP, "image/webp"),
      dataUrl(JPEG, "image/png"), // JPEG bytes under another label
      `data:image/svg+xml;base64,${JPEG.toString("base64")}`,
      `data:image/jpeg,${JPEG.toString("hex")}`, // not base64
      "data:image/jpeg;base64,", // empty
      "data:image/jpeg;base64,@@@not-base64@@@", // invalid base64
      ` ${dataUrl(JPEG)}`, // leading space
      dataUrl(Buffer.from("this is not an image at all"), "image/jpeg"), // label says jpeg, bytes say text
      dataUrl(Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WAVE"), Buffer.alloc(16)])), // RIFF but not WEBP
      dataUrl(Buffer.from([0xff, 0xd8])), // truncated JPEG magic
      dataUrl(Buffer.concat([JPEG, Buffer.alloc(4 * 1024 * 1024)])), // over 4 MB decoded
      "",
      undefined,
      null,
      42,
      { image: dataUrl(JPEG) },
      [dataUrl(JPEG)],
    ]) {
      expect(await ocr(image)).toEqual(REJECTED);
    }
    expect(ReadText).not.toHaveBeenCalled();
  });

  test("a valid data URL is decoded and OCR gets the bytes as a Buffer", async () => {
    for (const [bytes, type] of [[JPEG, "image/jpeg"]]) {
      ReadText.mockClear();
      const res = await ocr(dataUrl(bytes, type));
      const arg = ReadText.mock.calls[0][0];
      expect(Buffer.isBuffer(arg)).toBe(true);
      expect(arg.equals(bytes)).toBe(true);
      expect(res).toMatchObject({ status: 200, chip: "939000011003017", date: "26/04/2022", result: true });
    }
  });

  test("exactly 4 MB decoded is still accepted", async () => {
    const bytes = Buffer.concat([JPEG, Buffer.alloc(4 * 1024 * 1024 - JPEG.length)]);
    await ocr(dataUrl(bytes));
    expect(ReadText).toHaveBeenCalledTimes(1);
  });
});
