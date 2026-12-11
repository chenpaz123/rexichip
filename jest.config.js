const nextJest = require("next/jest");
// Next's SWC transform lets tests be TS; the legacy JS tests run as before.
// moduleNameMapper: the route files import "@/src/..." (tsconfig paths), which Jest doesn't read.
module.exports = nextJest({ dir: "./" })({ testEnvironment: "node", moduleNameMapper: { "^@/(.*)$": "<rootDir>/$1" } });
