const { execFileSync } = require("child_process");
const crypto = require("crypto");
const path = require("path");

// Vercel's Node loader can't require() ES modules (a firebase-admin dependency,
// jose@6, is ESM-only; package.json pins it to jose@5 for that reason). Plain
// Node allows it, so load the server code here with that ability switched off.
test("the server code loads without require() of ES modules, like on Vercel", () => {
  const { privateKey } = crypto.generateKeyPairSync("rsa", {
    modulusLength: 2048,
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
    publicKeyEncoding: { type: "spki", format: "pem" },
  });
  const serviceAccount = {
    type: "service_account",
    project_id: "load-test",
    private_key: privateKey,
    client_email: "load-test@load-test.iam.gserviceaccount.com",
  };
  const out = execFileSync(
    process.execPath,
    ["--no-experimental-require-module", "-e", "['./src/middleware/requireManager','./src/controllers/manger','./src/controllers/visitor','./src/controllers/dogs'].forEach(require); console.log('loaded')"],
    {
      cwd: path.join(__dirname, ".."),
      env: { ...process.env, FIREBASE_SERVICE_ACCOUNT: JSON.stringify(serviceAccount) },
      encoding: "utf8",
    }
  );
  expect(out.trim()).toBe("loaded");

  // `next dev` re-evaluates firebase.js on edit; a second initializeApp() would throw.
  const twice = execFileSync(
    process.execPath,
    ["-e", "const p=require.resolve('./src/firebase/firebase');require(p);delete require.cache[p];require(p);console.log('twice')"],
    {
      cwd: path.join(__dirname, ".."),
      env: { ...process.env, FIREBASE_SERVICE_ACCOUNT: JSON.stringify(serviceAccount) },
      encoding: "utf8",
    }
  );
  expect(twice.trim()).toBe("twice");
});
