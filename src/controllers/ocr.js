const {
  extractDates,
  extractChip,
  extractResult,
  ReadText,
} = require("../utils/ocr.js");

const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const IMAGE_DATA_URL = /^data:image\/(?:jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/;

// Returns the decoded image bytes, or null. why: only inline image bytes are accepted, so OCR never fetches a URL or reads a path (SSRF, local files).
const decodeImage = (image) => {
  if (typeof image !== "string") return null;
  const match = IMAGE_DATA_URL.exec(image);
  if (!match) return null;
  const bytes = Buffer.from(match[1], "base64");
  if (bytes.length === 0 || bytes.length > MAX_IMAGE_BYTES) return null;
  const head = (start, end) => bytes.subarray(start, end).toString("latin1");
  const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff; // the label alone is client-controlled, so check the real bytes
  const isPng = head(0, 4) === "\x89PNG";
  const isWebp = head(0, 4) === "RIFF" && head(8, 12) === "WEBP";
  return isJpeg || isPng || isWebp ? bytes : null;
};

/**
 * The ocr function takes an image and uses OCR (Optical Character Recognition)
 * to extract information such as dates, chip number, and test result.
 *
 * @param {string} image - The input image as a data URL (data:image/jpeg|png|webp;base64,...).
 * @returns {Object} An object containing the following properties:
 *  - status: {number} A status code indicating the success or failure of the operation.
 *  - message: {string} A description of the status.
 *  - date: {string} The extracted date, if any.
 *  - chip: {string} The extracted chip number, if any.
 *  - result: {boolean} A boolean value representing whether the test result is negative (true) or not (false).
 *
 * Possible status codes and messages:
 *  - 200: OCR done
 *  - 400: no chip number or date
 *  - 401: no chip found
 *  - 403: no date found
 *  - 407: הבדיקה לא שלילית (The test is not negative)
 */
// The ocr function takes an image and uses OCR (Optical Character Recognition)
// to extract information such as dates, chip number, and test result.
const ocr = async (image) => {
  console.log("ocr started");
  const bytes = decodeImage(image);
  if (!bytes) {
    return {
      status: 405,
      message: "אין תמונה",
    };
  }
  let date;
  let chip1;

  // Read text from the image using OCR
  const text = await ReadText(bytes);

  // Extract dates, chip number, and test result from the OCR text
  const dates = extractDates(text);
  const chip = extractChip(text);
  const result = extractResult(text);

  console.log("result: ", result);

  // If both chip number and dates are not found, return an error status
  if (chip == null && dates == null) {
    return {
      status: 400,
      message: "no chip number or date",
    };
  }

  console.log("dates: ", dates);

  // If dates are found, set the date variable
  if (dates !== null) {
    date = dates[0];
    console.log("date: ", date);
  } else {
    // If no dates are found, return an error status with the extracted chip number
    console.log("no date found");
    return {
      message: "no date found",
      status: 403,
      chip: chip[0],
    };
  }

  // If a chip number is found, set the chip1 variable
  if (chip !== null) {
    chip1 = chip[0];
    console.log("chip: ", chip1);
  } else {
    // If no chip number is found, return an error status with the extracted date
    console.log("no chip found");
    return {
      message: "no chip found",
      status: 401,
      date: date,
    };
  }

  // If the test result is not negative, return an error status with the extracted data
  if (result !== "negative") {
    console.log("הבדיקה לא שלילית");
    return {
      message: "הבדיקה לא שלילית",
      status: 407,
      date: date,
      chip: chip1,
      result: false,
    };
  }

  console.log("ocr ended");

  // If all the data is successfully extracted, return a success status with the extracted data
  return {
    message: "OCR done",
    status: 200,
    date: date,
    chip: chip1,
    result: true,
  };
};
// export the ocr function
module.exports = { ocr };
//ocr(image);
//const image =
//"C:\\Users\\chenp\\OneDrive\\Documents\\Project\\projecto\\test.jpg";
