import express from "express";
import jwt from "jsonwebtoken";
import { REFRESH_TOKEN_SECRET } from "../../secrets/jwt.js";
import {
  getIp,
  hashPassword,
  verifyPassword,
  generateAccessToken,
  generateRefreshToken,
  storeRefreshToken,
  findValidRefreshToken,
  deleteRefreshToken,
  isValidUserName,
  isValidPhone,
} from "../helper.js";
import { getPool } from "../db.js";

const router = express.Router();
const pool = getPool();

router.post("/register", async (req, res) => {
  const { userName, password, phoneNumber, role } = req.body;
  const ip = getIp(req);

  // Validate inputs before touching the database / acquiring a connection.
  if (!userName) return res.status(400).json({ success: false, message: "userName is required" });
  if (!password) return res.status(400).json({ success: false, message: "password is required" });
  if (!phoneNumber) return res.status(400).json({ success: false, message: "phoneNumber is required" });
  if (!isValidUserName(userName)) {
    return res.status(400).json({ success: false, message: "Invalid userName format." });
  }
  if (!isValidPhone(phoneNumber)) {
    return res.status(400).json({ success: false, message: "Invalid phoneNumber format." });
  }

  let connection;
  let inTransaction = false;
  try {
    connection = await pool.getConnection();

    // Check for duplicate username before opening a transaction.
    const duplicateQuery = `SELECT user_name FROM users WHERE user_name = ?`;
    const [rows] = await connection.execute(duplicateQuery, [userName]);
    if (rows.length) {
      return res.status(409).json({ success: false, message: "Duplicated userName." });
    }

    const hashedPassword = await hashPassword(password);

    await connection.beginTransaction();
    inTransaction = true;

    const query = `INSERT INTO users (user_name, password_hash, phone_number, created_at, registered_ip, role)
        VALUES (?, ?, ?, UTC_TIMESTAMP(), ?, ?)`;
    await connection.execute(query, [userName, hashedPassword, phoneNumber, ip, role]);

    await connection.commit();
    inTransaction = false;

    return res.status(201).json({ success: true, message: "User created." });
  } catch (err) {
    if (inTransaction) await connection.rollback();
    console.log(err);
    return res.status(500).json({ success: false, message: "Unexpected error during registration." });
  } finally {
    if (connection) connection.release();
  }
});

router.post("/login", async (req, res) => {
  const { userName, password } = req.body;
  const ip = getIp(req);

  if (!userName) return res.status(400).json({ success: false, message: "userName is required" });
  if (!password) return res.status(400).json({ success: false, message: "password is required" });

  let connection;
  let inTransaction = false;
  try {
    connection = await pool.getConnection();

    const query = `SELECT password_hash, id FROM users WHERE user_name = ?`;
    const [rows] = await connection.execute(query, [userName]);
    if (!rows.length) {
      return res.status(401).json({ success: false, message: "Invalid username or password." });
    }

    const userId = rows[0].id;
    const passwordHashed = rows[0].password_hash;
    const valid = await verifyPassword(password, passwordHashed);
    // Same error message/status as "user not found" above so login can't be used
    // to enumerate which usernames exist.
    if (!valid) {
      return res.status(401).json({ success: false, message: "Invalid username or password." });
    }

    const user = { id: userId, userName };
    const accessToken = generateAccessToken(user);
    const refreshToken = generateRefreshToken(user);

    await connection.beginTransaction();
    inTransaction = true;

    // This insert was previously fired without `await`, so the code could
    // commit (or even respond) before the row was actually written, and any
    // insert error would be silently swallowed instead of rolling back.
    await storeRefreshToken(connection, userId, refreshToken, ip);

    await connection.commit();
    inTransaction = false;

    return res.status(200).json({
      success: true,
      accessToken,
      refreshToken,
    });
  } catch (err) {
    if (inTransaction) await connection.rollback();
    console.log(err);
    return res.status(500).json({
      success: false,
      message: "Login failed due to an unexpected error.",
    });
  } finally {
    if (connection) connection.release();
  }
});

router.post("/refresh", async (req, res) => {
  const { token } = req.body;
  if (!token) return res.status(401).json({ success: false, message: "No refresh token" });

  let payload;
  try {
    // Step 1: verify the JWT signature/expiry.
    payload = jwt.verify(token, REFRESH_TOKEN_SECRET);
  } catch (err) {
    return res.status(403).json({ success: false, message: "Invalid or expired refresh token" });
  }

  if (payload.type !== "refresh" || !payload.userId) {
    return res.status(403).json({ success: false, message: "Invalid refresh token payload" });
  }

  try {
    // Step 2: the JWT signature alone is not enough — a token that was
    // explicitly revoked (logout) or rotated away still verifies fine until
    // it expires. The database row is the actual source of truth for
    // "is this refresh token currently valid", so we look it up and also
    // re-check expiry server-side rather than trusting the JWT's `exp` alone.
    const dbToken = await findValidRefreshToken(token);
    if (!dbToken) {
      return res.status(403).json({ success: false, message: "Refresh token revoked or expired" });
    }

    const userName = payload.userName;
    const newAccessToken = generateAccessToken({ id: payload.userId, userName });

    // Step 3: rotate the refresh token. Issuing a brand new refresh token
    // and deleting the old one limits the damage if a refresh token is ever
    // stolen (a replayed old token will no longer match any DB row, so
    // reuse is detectable and the old token can't grant access again).
    const newRefreshToken = generateRefreshToken({ id: payload.userId, userName });

    const connection = await pool.getConnection();
    let inTransaction = false;
    try {
      await connection.beginTransaction();
      inTransaction = true;
      await connection.execute(`DELETE FROM refresh_tokens WHERE token = ?`, [token]);
      await storeRefreshToken(connection, payload.userId, newRefreshToken, getIp(req));
      await connection.commit();
      inTransaction = false;
    } catch (err) {
      if (inTransaction) await connection.rollback();
      throw err;
    } finally {
      connection.release();
    }

    return res.status(200).json({
      success: true,
      accessToken: newAccessToken,
      refreshToken: newRefreshToken,
    });
  } catch (err) {
    console.log(err);
    return res.status(500).json({ success: false, message: "Refresh failed due to an unexpected error." });
  }
});

router.post("/logout", async (req, res) => {
  const { token } = req.body;
  if (!token) {
    // Nothing to revoke; logging out without a refresh token is still a
    // successful no-op from the client's point of view.
    return res.status(200).json({ success: true, message: "Logged out." });
  }

  try {
    // Delete unconditionally (no need to verify the JWT first) — if the
    // token is already invalid/expired/missing from the table, deleting it
    // is a harmless no-op. This also means an already-expired refresh token
    // can still be explicitly revoked.
    await deleteRefreshToken(token);
    return res.status(200).json({ success: true, message: "Logged out." });
  } catch (err) {
    console.log(err);
    return res.status(500).json({ success: false, message: "Logout failed due to an unexpected error." });
  }
});

export default router;
