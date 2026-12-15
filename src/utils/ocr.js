/**
 * Extracts dates from a given text string.
 *
 * @function extractDates
 * @param {string} text - The input text.
 * @returns {Array<string>} An array of date strings.
 */
const extractDates = (text) => {
  //regex to match dates in the format dd/mm/yyyy or dd.mm.yyyy
  const regex = /(\d{1,2}\/\d{1,2}\/\d{4})|(\d{1,2}\.\d{1,2}\.\d{4})/g;
  const dates = text.match(regex);
  return dates;
};

/**
 * Extracts a 15-digit chip number from a given text string.
 *
 * @function extractChip
 * @param {string} text - The input text.
 * @returns {Array<string>} An array of chip numbers.
 */
const extractChip = (text) => {
  // chip number 15 digits long
  const regex = /(\d{15})/g;
  const chip = text.match(regex);
  return chip;
};
/**
 * Extracts negative results in different languages from a given text string.
 *
 * @function extractResult
 * @param {string} text - The input text.
 * @returns {Array<string>} An array of strings containing negative results.
 */
const extractResult = (text) => {
  const negregex = /(Negative|NEGATIVE|negative|שלילי)/gi;
  const posregex = /(Positive|POSITIVE|positive|חיובי)/gi;
  if (text.match(negregex) != null) {
    return "negative";
  } else if (text.match(posregex) != null) {
    return "positive";
  } else {
    return "unknown";
  }
};

const fs = require("fs");
const path = require("path");
const { createWorker } = require("tesseract.js");

// The *.traineddata files sit in the repo root. readOnly: the deploy's disk is
// read-only on Vercel, so never try to write a cache back.
const LANG_DIR = process.cwd();
// Literal paths on purpose: the function files are bundled via outputFileTracingIncludes
// in next.config.ts (the tracer can't see the .wasm tesseract.js-core loads, nor
// the language data). Without the language files tesseract would silently
// download a different model from its CDN instead of failing.
const ocrFilesMissing = () =>
  !fs.existsSync(path.join(process.cwd(), "node_modules/tesseract.js-core/tesseract-core.wasm")) ||
  !fs.existsSync(path.join(process.cwd(), "node_modules/tesseract.js-core/tesseract-core-simd.wasm")) ||
  !fs.existsSync(path.join(process.cwd(), "eng.traineddata")) ||
  !fs.existsSync(path.join(process.cwd(), "heb.traineddata")) ||
  !fs.existsSync(path.join(process.cwd(), "osd.traineddata"));
/**
 * Reads the text from an image file using Tesseract.js.
 *
 * @async
 * @function ReadText
 * @param {Buffer} imgfile - The input image file.
 * @param {number} [oem=2] - The OCR Engine mode.
 * @param {number} [psm=3] - The page segmentation mode.
 * @returns {Promise<string>} A promise that resolves to the extracted text.
 */
// shortcut: per-instance cap. Each OCR worker takes ~320MB and a Vercel function
// gets 2GB, so ~6 parallel uploads would crash the instance and fail them all.
// Raise if the function's memory is raised.
const MAX_CONCURRENT_OCR = 3;
let running = 0;
const waiting = [];
const MAX_WAITING_OCR = 10; // each queued upload holds its image (MBs) in memory
const withOcrSlot = async (fn) => {
  if (running >= MAX_CONCURRENT_OCR) {
    if (waiting.length >= MAX_WAITING_OCR) return "An error occurred: OCR busy, try again";
    await new Promise((resolve) => waiting.push(resolve)); // the finishing call hands us its slot
  } else {
    running++;
  }
  try {
    return await fn();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else running--;
  }
};

const ReadText = (imgfile, oem, psm) => withOcrSlot(() => readTextNow(imgfile, oem, psm));

const readTextNow = async (imgfile, oem, psm) => {
  const oem_var = oem || 2;
  const psm_var = psm || 3;
  if (ocrFilesMissing()) {
    console.error(`OCR files missing (*.traineddata in ${LANG_DIR} or tesseract .wasm)`);
    return "An error occurred: OCR files missing";
  }
  // A fresh worker per call: a terminated worker can't be reused, which is
  // what the old hand-patched node_modules/tesseract.js/src/createWorker.js hid.
  // errorHandler: without it tesseract throws inside its worker message handler (uncaught, can kill the instance); with it the failure rejects the awaited call below.
  const worker = createWorker({
    cachePath: LANG_DIR,
    cacheMethod: "readOnly",
    errorHandler: (e) => console.error("tesseract worker error:", e),
  });

  try {
    await worker.load();
    console.log("worker loaded");
    await worker.loadLanguage("eng+osd+heb");
    console.log("language loaded");
    await worker.initialize("eng+osd+heb");
    console.log("worker initialized");
    await worker.setParameters({
      tessedit_ocr_engine_mode: oem_var,
      tessedit_pageseg_mode: psm_var,
    });
    console.log("worker parameters set");
    const {
      data: { text },
    } = await worker.recognize(imgfile);
    console.log(text);
    console.log("worker recognized");
    return text;
  } catch (e) {
    return `An error occurred: ${e}`;
  } finally {
    await worker.terminate();
    console.log("worker terminated");
  }
};

module.exports = { extractDates, extractChip, extractResult, ReadText, withOcrSlot, MAX_CONCURRENT_OCR, MAX_WAITING_OCR };
