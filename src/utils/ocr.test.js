const { withOcrSlot, MAX_CONCURRENT_OCR, MAX_WAITING_OCR, ReadText } = require("./ocr");

test("no more than MAX_CONCURRENT_OCR jobs run at once, and every job finishes", async () => {
  let active = 0;
  let peak = 0;
  const job = (i) =>
    withOcrSlot(async () => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 5 + (i % 3) * 5));
      active--;
      if (i === 4) throw new Error("job failed"); // a failing job must still free its slot
      return i;
    });
  const results = await Promise.allSettled(Array.from({ length: 10 }, (_, i) => job(i)));
  expect(peak).toBe(MAX_CONCURRENT_OCR);
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(9);
  // after the burst a new job starts right away (no slot leaked)
  await expect(withOcrSlot(async () => "done")).resolves.toBe("done");
});

jest.mock("tesseract.js", () => ({ createWorker: jest.fn() }));
const { createWorker } = require("tesseract.js");

test("ReadText passes tesseract an errorHandler and returns the error text instead of throwing uncaught", async () => {
  const worker = { load: jest.fn().mockRejectedValue("boom"), terminate: jest.fn() };
  createWorker.mockReturnValue(worker);
  const spy = jest.spyOn(console, "error").mockImplementation(() => {});
  await expect(ReadText(Buffer.from("x"))).resolves.toBe("An error occurred: boom");
  const { errorHandler } = createWorker.mock.calls[0][0];
  expect(errorHandler).toEqual(expect.any(Function));
  expect(() => errorHandler("late worker error")).not.toThrow(); // tesseract calls it after rejecting the job
  expect(worker.terminate).toHaveBeenCalled();
  spy.mockRestore();
});

test("a full queue answers busy at once instead of holding more images in memory", async () => {
  let release;
  const gate = new Promise((r) => (release = r));
  const held = Array.from({ length: MAX_CONCURRENT_OCR + MAX_WAITING_OCR }, () => withOcrSlot(() => gate));
  const extra = jest.fn(async () => "ran");
  await expect(withOcrSlot(extra)).resolves.toBe("An error occurred: OCR busy, try again");
  expect(extra).not.toHaveBeenCalled();
  release("ok");
  await Promise.all(held);
  await expect(withOcrSlot(extra)).resolves.toBe("ran"); // queue drained, slots free again
});
