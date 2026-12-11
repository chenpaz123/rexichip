const { auth } = require("../firebase/firebase");

/**
 * Lets the request through only for a signed-in manager.
 *
 * The client sends its Firebase ID token as "Authorization: Bearer <token>".
 * A valid token alone isn't enough: anyone can create a Firebase Auth account
 * with the public web config, so the token's email must also be on the
 * MANAGER_EMAILS allowlist (comma-separated env var).
 *
 * @param {Request} request
 * @returns {Promise<Response | null>} null to let the request through, else the 401 response.
 */
const requireManager = async (request) => {
  const token = (request.headers.get("authorization") || "").match(/^Bearer (.+)$/)?.[1];
  const managers = (process.env.MANAGER_EMAILS || "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
  try {
    if (!token) throw new Error("missing token");
    const { email } = await auth.verifyIdToken(token);
    if (!email || !managers.includes(email.toLowerCase())) throw new Error("not a manager");
    return null;
  } catch (error) {
    return Response.json({ status: 401, message: "unauthorized" }, { status: 401 });
  }
};

module.exports = { requireManager };
