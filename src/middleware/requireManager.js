const { auth } = require("../firebase/firebase");

/**
 * Lets the request through only for a signed-in manager.
 *
 * The client sends its Firebase ID token as "Authorization: Bearer <token>".
 * A valid token alone isn't enough: anyone can create a Firebase Auth account
 * with the public web config, so the token's email must also be on the
 * MANAGER_EMAILS allowlist (comma-separated env var).
 */
const requireManager = async (req, res, next) => {
  const token = (req.headers.authorization || "").match(/^Bearer (.+)$/)?.[1];
  const managers = (process.env.MANAGER_EMAILS || "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
  try {
    if (!token) throw new Error("missing token");
    const { email } = await auth.verifyIdToken(token);
    if (!email || !managers.includes(email.toLowerCase())) throw new Error("not a manager");
    next();
  } catch (error) {
    res.status(401).send({ status: 401, message: "unauthorized" });
  }
};

module.exports = { requireManager };
