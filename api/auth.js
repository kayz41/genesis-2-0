const crypto = require("node:crypto");
const {
  getSql, requiredSecret, pinFingerprint, hashPin, verifyPin,
  cookieHeader, tokenHash, createSession, readCookie, validPin,
  jsonError, SESSION_COOKIE, requireEmployee
} = require("./_lib/security");

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  if (!["POST", "GET"].includes(req.method)) {
    res.setHeader("Allow", "GET, POST");
    return jsonError(res, 405, "Method not allowed");
  }
  try {
    const sql = getSql();
    const action = req.method === "GET" ? "me" : req.body?.action;


    if (action === "request-owner-otp" && req.method === "POST") {
      const { email } = req.body || {};
      const expectedEmail = (process.env.GENESIS_OWNER_EMAIL || "").trim().toLowerCase();
      if (!expectedEmail) return jsonError(res, 503, "First-owner email is not configured");
      if (typeof email !== "string" || email.trim().toLowerCase() !== expectedEmail)
        return jsonError(res, 403, "Use the registered first-owner email address");
      if (!process.env.RESEND_API_KEY || !process.env.RESEND_FROM_EMAIL)
        return jsonError(res, 503, "Owner email delivery is not configured yet");
      const count = await sql`SELECT count(*)::int AS total FROM employees`;
      if (count[0].total !== 0) return jsonError(res, 409, "Owner setup is already closed");
      const code = String(crypto.randomInt(10000000, 99999999));
      const codeHash = crypto.createHmac("sha256", requiredSecret("GENESIS_OWNER_SETUP_KEY"))
        .update(email.trim().toLowerCase() + ":" + code).digest("hex");
      await sql`INSERT INTO owner_setup_challenges (email, code_hash, expires_at)
        VALUES (${email.trim().toLowerCase()}, ${codeHash}, now() + interval '10 minutes')`;
      const sent = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: "Bearer " + process.env.RESEND_API_KEY, "Content-Type": "application/json" },
        body: JSON.stringify({ from: process.env.RESEND_FROM_EMAIL, to: [email.trim()],
          subject: "Your Project Genesis owner setup code",
          text: "Your owner setup verification code is " + code + ". It expires in 10 minutes. Ignore this email if you did not request it." })
      });
      if (!sent.ok) {
        console.error("Owner OTP email delivery failed:", sent.status);
        return jsonError(res, 503, "Email delivery failed. Check the sender domain and provider settings.");
      }
      return res.status(200).json({ ok: true, message: "Verification code sent. It expires in 10 minutes." });
    }

    if (action === "verify-owner-otp" && req.method === "POST") {
      const { email, otp } = req.body || {};
      const expectedEmail = (process.env.GENESIS_OWNER_EMAIL || "").trim().toLowerCase();
      if (!expectedEmail || typeof email !== "string" || email.trim().toLowerCase() !== expectedEmail)
        return jsonError(res, 403, "Owner email does not match the registered address");
      if (typeof otp !== "string" || !/^[0-9]{8}$/.test(otp))
        return jsonError(res, 400, "Enter the 8-digit email code");
      const otpHash = crypto.createHmac("sha256", requiredSecret("GENESIS_OWNER_SETUP_KEY"))
        .update(expectedEmail + ":" + otp).digest("hex");
      const consumed = await sql`UPDATE owner_setup_challenges SET consumed_at = now()
        WHERE id = (SELECT id FROM owner_setup_challenges
          WHERE lower(email) = ${expectedEmail} AND code_hash = ${otpHash}
            AND consumed_at IS NULL AND expires_at > now()
          ORDER BY created_at DESC LIMIT 1 FOR UPDATE)
        RETURNING id`;
      if (!consumed.length) return jsonError(res, 403, "Email code is invalid, expired, or already used. Request a new one.");
      const payload = Buffer.from(JSON.stringify({ email: expectedEmail, exp: Date.now() + 10 * 60 * 1000, nonce: crypto.randomBytes(16).toString("hex") })).toString("base64url");
      const sig = crypto.createHmac("sha256", requiredSecret("GENESIS_OWNER_SETUP_KEY")).update(payload).digest("base64url");
      return res.status(200).json({ ok: true, setupToken: payload + "." + sig, message: "Email verified. Create your private owner credentials now." });
    }

    if (action === "bootstrap-owner" && req.method === "POST") {
      const { firstName, lastName, pin, ownerKey, setupToken } = req.body || {};
      const expectedEmail = (process.env.GENESIS_OWNER_EMAIL || "").trim().toLowerCase();
      if (typeof setupToken !== "string" || !setupToken.includes("."))
        return jsonError(res, 403, "Verify your email code before creating owner credentials");
      const [payload, signature] = setupToken.split(".");
      const expectedSignature = crypto.createHmac("sha256", requiredSecret("GENESIS_OWNER_SETUP_KEY")).update(payload).digest("base64url");
      const sigA = Buffer.from(signature || ""), sigB = Buffer.from(expectedSignature);
      if (sigA.length !== sigB.length || !crypto.timingSafeEqual(sigA, sigB))
        return jsonError(res, 403, "Owner setup verification expired. Request a new email code.");
      let proof;
      try { proof = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")); } catch {}
      if (!proof || proof.email !== expectedEmail || !Number.isFinite(proof.exp) || proof.exp < Date.now())
        return jsonError(res, 403, "Owner setup verification expired. Request a new email code.");
      if (!firstName?.trim() || !lastName?.trim() || !/^[0-9]{4,32}$/.test(pin) ||
          typeof ownerKey !== "string" || ownerKey.length < 8 || ownerKey.length > 128 || !/\S/.test(ownerKey)) {
        return jsonError(res, 400, "Enter your name, an owner PIN of 4–32 digits, and a private owner key of 8–128 characters");
      }
      const count = await sql`SELECT count(*)::int AS total FROM employees`;
      if (count[0].total !== 0) return jsonError(res, 409, "Owner setup is already closed");
      const pinHash = await hashPin(pin), fingerprint = pinFingerprint(pin), ownerKeyHash = await hashPin(ownerKey);
      const result = await sql`WITH created AS (
          INSERT INTO employees
            (first_name, last_name, email, role, is_owner, pin_hash, pin_fingerprint, owner_key_hash, active, permissions)
          SELECT ${firstName.trim()}, ${lastName.trim()}, ${expectedEmail}, 'admin', true,
            ${pinHash}, ${fingerprint}, ${ownerKeyHash}, true, '{"*":true}'::jsonb
          WHERE NOT EXISTS (SELECT 1 FROM employees)
          RETURNING id, first_name, last_name, email, role, is_owner
        ), audited AS (
          INSERT INTO audit_events (actor_name_snapshot, action, entity_type, details)
          SELECT ${firstName.trim() + " " + lastName.trim()}, 'OWNER_BOOTSTRAPPED', 'employee',
            '{"source":"verified first-run setup"}'::jsonb FROM created
          RETURNING id
        )
        SELECT created.* FROM created JOIN audited ON true`;
      if (!result.length) return jsonError(res, 409, "Owner setup has already been completed");
      const owner = result[0];
      const token = await createSession(sql, owner.id);
      res.setHeader("Set-Cookie", cookieHeader(token, 43200));
      return res.status(201).json({ ok: true, employee: owner });
    }

    if (action === "login" && req.method === "POST") {
      const { pin } = req.body || {};
      if (typeof pin !== "string" || !/^[0-9]{4,32}$/.test(pin)) return jsonError(res, 400, "Enter your 4–32 digit PIN");
      // Deliberately no attempt rate limiting or automatic lockout, as directed by the owner.
      const fingerprint = pinFingerprint(pin);
      const rows = await sql`SELECT id, first_name, last_name, role, is_owner, active, pin_hash
        FROM employees WHERE pin_fingerprint = ${fingerprint} LIMIT 1`;
      const employee = rows[0];
      if (!employee || !employee.active || !employee.pin_hash || !(await verifyPin(pin, employee.pin_hash)) ||\n          (employee.is_owner && (typeof ownerKey !== "string" || !employee.owner_key_hash || !(await verifyPin(ownerKey, employee.owner_key_hash))))) {
        return jsonError(res, 401, "PIN not recognized");
      }
      const token = await createSession(sql, employee.id);
      await sql`INSERT INTO audit_events (actor_employee_id, actor_name_snapshot, action, entity_type, entity_id)
        VALUES (${employee.id}, ${employee.first_name + " " + employee.last_name}, 'STAFF_LOGIN', 'employee', ${employee.id})`;
      res.setHeader("Set-Cookie", cookieHeader(token, 43200));
      return res.status(200).json({ ok: true, employee: {
        id: employee.id, firstName: employee.first_name, lastName: employee.last_name,
        role: employee.role, isOwner: employee.is_owner
      }});
    }

    if (action === "logout" && req.method === "POST") {
      const token = readCookie(req, SESSION_COOKIE);
      if (token) await sql`UPDATE auth_sessions SET revoked_at = now()
        WHERE token_hash = ${tokenHash(token)} AND revoked_at IS NULL`;
      res.setHeader("Set-Cookie", cookieHeader("", 0));
      return res.status(200).json({ ok: true });
    }

    if (action === "me" && req.method === "GET") {
      const employee = await requireEmployee(req, sql);
      if (!employee) return jsonError(res, 401, "Sign-in required");
      return res.status(200).json({ ok: true, employee: {
        id: employee.id, firstName: employee.first_name, lastName: employee.last_name,
        role: employee.role, isOwner: employee.is_owner
      }});
    }
    return jsonError(res, 400, "Unsupported authentication action");
  } catch (error) {
    console.error("Genesis authentication error:", error?.message || "unknown error");
    return jsonError(res, 503, "Authentication service unavailable");
  }
};
