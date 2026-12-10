const { withOcrSlot, MAX_CONCURRENT_OCR } = require("./ocr");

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
