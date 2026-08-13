import jwt from "jsonwebtoken";
const { ACCESS_TOKEN_SECRET , REFRESH_TOKEN_SECRET } = await import('../secrets/jwt.js')
import bcrypt from "bcrypt";
import crypto from "crypto";

import { fileTypeFromFile } from "file-type";

import fs from "fs/promises";
import path from "path";
import { getPool } from "./db.js";

////////////////////////token handling
// Payload field names are deliberately consistent across both tokens:
// userId is always the numeric user id, userName is always the username string.
export function generateAccessToken(user){
    return jwt.sign(
        {userId : user.id ,
        userName : user.userName ,
        type: "access"},
        ACCESS_TOKEN_SECRET, 
        {expiresIn : "15m"}
    );
}

export function generateRefreshToken(user){
    return jwt.sign(
        {userId : user.id ,
        jti : crypto.randomUUID() ,
        type : 'refresh'
        },
        REFRESH_TOKEN_SECRET , 
        {expiresIn : "7d"}
    );
}

/////////////////////////refresh token storage (DB)
// These helpers centralize all refresh_tokens table access so that the
// refresh/login/logout routes stay consistent and so token revocation
// (rotation + logout) is always backed by the database, not just the JWT
// signature. The DB row is the source of truth for "is this token still valid";
// the JWT signature only proves the token wasn't tampered with.

export async function storeRefreshToken(connection, userId, token, ip) {
  const query = `INSERT INTO refresh_tokens (user_id, token, expire_at, created_at, ip_address)
        VALUES (?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 7 DAY), UTC_TIMESTAMP(), ?)`;
  await connection.execute(query, [userId, token, ip]);
}

// Returns the row for this token if it exists and has not expired, else null.
export async function findValidRefreshToken(token) {
  const pool = getPool();
  const query = `SELECT id, user_id, expire_at FROM refresh_tokens
        WHERE token = ? AND expire_at > UTC_TIMESTAMP()`;
  const [rows] = await pool.execute(query, [token]);
  return rows.length ? rows[0] : null;
}

// Deletes a single refresh token (used on logout, and on rotation to invalidate the old token).
export async function deleteRefreshToken(token) {
  const pool = getPool();
  await pool.execute(`DELETE FROM refresh_tokens WHERE token = ?`, [token]);
}

// Deletes every refresh token belonging to a user (used for "logout everywhere" / forced revocation).
export async function deleteAllRefreshTokensForUser(userId) {
  const pool = getPool();
  await pool.execute(`DELETE FROM refresh_tokens WHERE user_id = ?`, [userId]);
}

// Removes expired rows. Safe to call opportunistically (e.g. on login) since it's a simple bounded DELETE.
export async function cleanupExpiredRefreshTokens() {
  const pool = getPool();
  await pool.execute(`DELETE FROM refresh_tokens WHERE expire_at <= UTC_TIMESTAMP()`);
}
export function getIp(req){
    const forwarded = req.headers["x-forwarded-for"];
    if(forwarded) return forwarded.split(",")[0].trim();

    const realIp = req.headers["x-real-ip"];
    if(realIp)return realIp;
    const remoteAddress = req.connection?.remoteAddress || req.socket?.remoteAddress || req.ip;

      if (remoteAddress) {
    if (remoteAddress === "::1" || remoteAddress === "::ffff:127.0.0.1") {
      return "127.0.0.1";
    }
    if (remoteAddress.startsWith("::ffff:")) {
      return remoteAddress.substring(7);
    }
    return remoteAddress;
  }
  return "unknown";

}
//////////////////////////////pasword handling
export async function hashPassword(password){
  const key = process.env.PASSWORD_KEY ;
  if(!key)throw new Error("PASSWORD_KEY is not set");
  const hashed_password = await bcrypt.hash(password + key , 10);
  return hashed_password;
}
export async function verifyPassword(password , hashed_pass) {
  const key = process.env.PASSWORD_KEY ; 
  
  if(!key)throw new Error("PASSWORD_KEY is not set"); 
  return bcrypt.compare(password + key , hashed_pass) ;
}
/////////////////////////////////////////message handling 
export async function generateChatId(){
  return crypto.randomUUID();
}
const encryptionAlgorithm = "aes-256-gcm";
//const messageSecretKey = process.env.MESSAGE_KEY;
const messageSecretKey = Buffer.from(process.env.MESSAGE_KEY, "hex");

export function encryptMessage(text) {
  const iv = crypto.randomBytes(12);

  const cipher = crypto.createCipheriv(
    encryptionAlgorithm,
    messageSecretKey,
    iv
  );

  const encrypted = Buffer.concat([
    cipher.update(text, "utf8"),
    cipher.final(),
  ]);

  const tag = cipher.getAuthTag(); // ⚠️ MUST be after final()

  return Buffer.concat([iv, tag, encrypted]).toString("base64");
}

export async function decryptMessage(encrypted_text){
  const data = Buffer.from(encrypted_text , "base64"); //convert string to byte

  const iv = data.subarray(0 , 12); // 12bit
  const tag = data.subarray(12 , 28); //16bit
  const text = data.subarray(28);

    const decipher = crypto.createDecipheriv(encryptionAlgorithm, messageSecretKey, iv);
    decipher.setAuthTag(tag);


  const decrypted = Buffer.concat([decipher.update(text) , decipher.final()]);

  return decrypted.toString("utf8");//byte to text

}
///////////////check file type
const ALLOWED_MIME_MAP = new Map([
  ["image/jpeg", ".jpg"],
  ["image/png", ".png"],
  ["application/pdf", ".pdf"],
  ["text/plain", ".txt"],
]);

export async function fileValidation(req, res, next) {
  try {
    const files = req.files || [];

    if (!files.length) return next();

    const validFiles = [];

    for (const f of files) {
      try {
        const detected = await fileTypeFromFile(f.path);

        const realMime =
          detected?.mime ||
          (f.mimetype?.startsWith("text/") ? "text/plain" : null);

        if (!realMime || !ALLOWED_MIME_MAP.has(realMime)) {
          await fs.unlink(f.path);
          continue;
        }

       
        const enforcedExt = ALLOWED_MIME_MAP.get(realMime);
        const currentExt = path.extname(f.filename);

        if (enforcedExt !== currentExt) {
          const newName =
            f.filename.replace(currentExt, "") + enforcedExt;

          const newPath = path.join(path.dirname(f.path), newName);

          await fs.rename(f.path, newPath);

          f.filename = newName;
          f.path = newPath;
        }

        f.detectedMime = realMime;
        validFiles.push(f);

      } catch {
        await fs.unlink(f.path).catch(() => {});
      }
    }


    req.files = validFiles;

    return next();

  } catch (err) {
    return res.status(500).json({
      success: false,
      message: "File validation failed",
    });
  }
}

////////////////////////file url
export async function createFileUrl(fileName , userId) {
  let downloadUrl ; 
  const encUserId = await encryptMessage(String(userId));
  const qs = new URLSearchParams({
    userId : encUserId , 
    file : fileName
  }).toString();
  downloadUrl = `/download-file?${qs}`;
  return downloadUrl ;
} 

///////////////////////regex
const usernameRegex = /^[\p{L}0-9_]{3,30}$/u;
const chatIdRegex = /^[a-f0-9-]{16,64}$/;
const phoneRegex = /^\+?[0-9]{11,12}$/;
//message id , user id
const idRegex = /^[0-9]+$/;

export function isValidMessage(message){
  if(typeof message !== "string" || message.length > 5000)return false;
  return true;

}
export function isValidPhone(phone){
  if(phoneRegex.test(phone))return true;
  return false;
  
}
export function isValidUserName(username){
  if(usernameRegex.test(username))return true;
  return false;

}
export function isValidChatId(chatId){
  if(chatIdRegex.test(chatId))return true;
  return false;

}
export function isValidId(id){
  if(idRegex.test(id))return true ; 
  return false;
}