import type { NextConfig } from "next";

// tesseract.js reads these at runtime (fs + a worker_threads Worker), paths the tracer can't follow.
const OCR_FILES = [
  "./eng.traineddata", "./heb.traineddata", "./osd.traineddata",
  "./node_modules/tesseract.js/src/**/*.js",
  "./node_modules/tesseract.js-core/package.json",
  "./node_modules/tesseract.js-core/tesseract-core.js",
  "./node_modules/tesseract.js-core/tesseract-core.wasm",
  "./node_modules/tesseract.js-core/tesseract-core-simd.js",
  "./node_modules/tesseract.js-core/tesseract-core-simd.wasm",
  // the worker thread's own dependencies
  ...["regenerator-runtime", "file-type", "bmp-js", "wasm-feature-detect", "zlibjs", "is-electron",
      "is-url", "node-fetch", "whatwg-url", "tr46", "webidl-conversions"].map((p) => `./node_modules/${p}/**/*`),
];

const nextConfig: NextConfig = {
  // tesseract.js starts its worker from a path inside its own package; bundling breaks that path.
  serverExternalPackages: ["tesseract.js"],
  outputFileTracingIncludes: { "/visitordata": OCR_FILES },
  // Never ship the local service-account key, even if a local build traced it.
  outputFileTracingExcludes: { "/*": ["./src/firebase/key.json"] },
  // The old static site stays the home page until the new pages reach parity.
  redirects: async () => [{ source: "/", destination: "/pages/index.html", permanent: false }],
};
export default nextConfig;
