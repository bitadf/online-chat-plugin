import express from "express";

import { authenticateToken } from "../middleware/auth.js";
import { getPool } from "../db.js";
import {
  generateChatId,
  fileValidation,
  encryptMessage,
  decryptMessage,
  createFileUrl,
  hashPassword,
  isValidMessage,
  isValidChatId,
  isValidUserName,
  isValidId,
  isValidPhone,
} from "../helper.js";
import fs from "fs/promises";
import multer from "multer";
import path, { resolve } from "path";
import mime from "mime-types";
import crypto from "crypto";
import { send } from "process";

const router = express.Router();

const UPLOAD_ROOT = path.resolve(process.cwd(), "uploads");
const USER_CHAT_DIR = path.join(UPLOAD_ROOT, "user_chat");

await fs.mkdir(UPLOAD_ROOT, { recursive: true });
await fs.mkdir(USER_CHAT_DIR, { recursive: true });

const USER_MAX_FILE_SIZE = 100 * 1024 * 1024; //100m
const USER_MAX_FILE_PER_REQUEST = 5;

const pool = getPool();

router.post("/chats", authenticateToken, async (req, res) => {
  const senderId = req.user.userId;
  const { receiverUsername } = req.body;

  if (!senderId) {
    return res.status(403).json({
      success: false,
      message: "Unauthorized",
    });
  }

  if (!receiverUsername || !isValidUserName(receiverUsername)) {
    return res.status(400).json({
      success: false,
      message: "Missing or invalid receiverUsername",
    });
  }

  let connection;

  try {
    connection = await pool.getConnection();

    await connection.beginTransaction();

    // Get receiver user
    const [userRows] = await connection.execute(
      `
      SELECT id, user_name
      FROM users
      WHERE user_name = ?
      `,
      [receiverUsername],
    );

    if (!userRows.length) {
      await connection.rollback();

      return res.status(404).json({
        success: false,
        message: "Receiver not found",
      });
    }

    const receiverId = userRows[0].id;

    // Prevent chatting with self
    if (receiverId === senderId) {
      await connection.rollback();

      return res.status(400).json({
        success: false,
        message: "You cannot create chat with yourself",
      });
    }

    // Always store smaller id first
    const user1 = Math.min(senderId, receiverId);
    const user2 = Math.max(senderId, receiverId);

    // Check existing chat
    const [chatRows] = await connection.execute(
      `
      SELECT chat_id
      FROM chat_participants
      WHERE user1_id = ? AND user2_id = ?
      FOR UPDATE
      `,
      [user1, user2],
    );

    let chatId;

    // Chat already exists
    if (chatRows.length) {
      chatId = chatRows[0].chat_id;

      await connection.commit();

      return res.status(200).json({
        success: true,
        data: {
          chatId,
        },
      });
    }

    // Create new chat
    chatId = await generateChatId();

    // Insert into chats FIRST
    await connection.execute(
      `
      INSERT INTO chats (chat_id, created_at)
      VALUES (?, UTC_TIMESTAMP())
      `,
      [chatId],
    );

    // Then participants
    await connection.execute(
      `
      INSERT INTO chat_participants (
        chat_id,
        user1_id,
        user2_id
      )
      VALUES (?, ?, ?)
      `,
      [chatId, user1, user2],
    );

    await connection.commit();

    return res.status(201).json({
      success: true,
      data: {
        chatId,
      },
    });
  } catch (err) {
    if (connection) {
      await connection.rollback();
    }

    console.log(err);

    return res.status(500).json({
      success: false,
      message: "Failed to get or create chat",
    });
  } finally {
    if (connection) {
      connection.release();
    }
  }
});
router.get("/chats" , authenticateToken , async(req , res) => {

    const senderId = req.user.userId;
 
  if (!senderId) {
    return res.status(403).json({
      success: false,
      message: "UnAuthorized",
    });
  }
  let connection ; 

  try{
    connection = await pool.getConnection();
    const getUsersQuery = `SELECT cp.chat_id, CASE 
    WHEN cp.user1_id = ? THEN cp.user2_id 
    ELSE cp.user1_id END AS other_user_id,
    u.user_name , u.role 
    FROM chat_participants cp 
    JOIN users u 
    ON u.id = CASE WHEN cp.user1_id = ? THEN cp.user2_id ELSE cp.user1_id END
    WHERE cp.user1_id = ? OR cp.user2_id = ?`;

    const [rows] = await connection.execute(getUsersQuery , [senderId , senderId , senderId , senderId]);
    let chats = [];
    if(rows.length === 0){
      return res.status(200).json({success : true , data : chats})
    }

    chats = await Promise.all(
      rows.map((chat) => {
        return {
          chatId : chat.chat_id , 
          userId : chat.other_user_id,
          userName : chat.user_name , 
          role : chat.role
        }
      } )
    )
    return res.status(200).json({
      success: true,
      data: chats,
    });


  }catch(err){
    console.log(err);

    return res.status(500).json({
      success: false,
      message: "Unexpected error during fetching user chats",
    });

  }finally{
    
    if (connection) {
      connection.release();
    }
  }
});



///////////file handling
const fileDisk = multer.diskStorage({
  destination: (req, file, cb) => cb(null, USER_CHAT_DIR),
  filename: (req, file, cb) => {
    const random = crypto.randomBytes(8).toString("hex");
    const safeOriginal = file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_");
    cb(null, `userMessage_${random}_${safeOriginal}`);
  },
});
const fileUplad = multer({
  storage: fileDisk,
  limits: { fileSize: USER_MAX_FILE_SIZE, files: USER_MAX_FILE_PER_REQUEST },
}).array("files", USER_MAX_FILE_PER_REQUEST);

router.post(
  "/send-message",
  authenticateToken,
  fileUplad,
  fileValidation,
  async (req, res) => {
    const senderId = req.user.userId;
    let { chatId, message } = req.body;
    const files = req.files || [];

    if (!senderId) return res.status(403).json({ success: false, message: "UnAuthorized" });
    if (!chatId || !isValidChatId(chatId)) {
      return res.status(400).json({ success: false, message: "Missing or invalid chatId" });
    }
    if (!message && !files.length) {
      return res.status(400).json({ success: false, message: "Message or files required" });
    }

    let connection;
    let insertedIds = [];

    try {
      connection = await pool.getConnection();
      await connection.beginTransaction();

      // Text message
      if (message) {
        if (!isValidMessage(message)) {
          return res.status(400).json({ success: false, message: "Invalid message" });
        }
        message = message.replace(/[\x00-\x1F\x7F]/g, "");
        const encrypted = await encryptMessage(message);

        const [result] = await connection.execute(
          `INSERT INTO messages (chat_id, sender_id, text, created_at)
           VALUES (?, ?, ?, UTC_TIMESTAMP())`,
          [chatId, senderId, encrypted]
        );
        insertedIds.push((result).insertId);
      }

      // File messages
      for (const f of files) {
        const [result] = await connection.execute(
          `INSERT INTO messages (chat_id, sender_id, file_url, created_at)
           VALUES (?, ?, ?, UTC_TIMESTAMP())`,
          [chatId, senderId, f.filename]
        );
        insertedIds.push((result).insertId);
      }

      await connection.commit();

      // Socket emit
      const io = req.app.get("io");
      io.to(chatId).emit("new-message", { chatId, senderId, message, files });

      return res.json({
        success: true,
        message: "message and files saved",
        filesSaved: files.length,
        ids: insertedIds,           // ← Return all new IDs
      });
    } catch (err) {
      if (connection) await connection.rollback();
      console.error(err);
      return res.status(500).json({ success: false, message: "Failed to send message" });
    } finally {
      if (connection) await connection.release();
    }
  }
);
router.get("/messages/:chatId", authenticateToken, async (req, res) => {
  const { chatId } = req.params;
  const userId = req.user.userId;
  //console.log(userId);
  if (!userId) {
    return res.status(403).json({
      success: false,
      message: "UnAuthorized",
    });
  }
  if (!chatId || !isValidChatId(chatId)) {
    return res.status(400).json({
      success: false,
      message: "Missing or invalid chatId",
    });
  }
  let connection;
  try {
    connection = await pool.getConnection();
    const getMessagesQuery = `SELECT * FROM messages WHERE chat_id = ? ORDER BY created_at ASC`;
    const [rows] = await connection.execute(getMessagesQuery, [chatId]);
    //console.log(rows);
    if (rows.length === 0) {
      return res.status(400).json({
        success: false,
        messages: "chatId not found",
      });
    }

    const messages = await Promise.all(
      rows.map(async (message) => {
        let text = message.text ? await decryptMessage(message.text) : null;
        let fileName = null;
        let fileUrl = null;
        let mimeType = null;
        if (message.file_url) {
          // file_url contains the actual name written by multer, including
          // the collision-resistant prefix. Keep that name in the URL; the
          // shorter name is only for display/download naming in the client.
          const storedFileName = path.basename(String(message.file_url));
          fileName = storedFileName.replace(/^userMessage_[^_]+_/, "");
          fileUrl = await createFileUrl(storedFileName, userId);
          mimeType = mime.lookup(fileName);
        }

        return {
          id: message.id,
          time: message.created_at,
          senderId: message.sender_id,
          text: text,
          fileName,
          fileUrl,
          mimeType,
          isDelete: message.is_delete,
          isRead: message.is_read,
        };
      }),
    );

    return res.status(200).json({ success: true, data: messages });
  } catch (err) {
    console.log(err);
    return res
      .status(500)
      .json({ success: false, message: "Failed to get messages" });
  } finally {
    if (connection) await connection.release();
  }
});
router.get("/download-file", authenticateToken, async (req, res) => {
  let { file, userId } = req.query;
  if (!userId) {
    return res.status(403).json({
      success: false,
      message: "Unauthorized",
    });
  }
  if (!file || !userId) {
    return res.status(400).json({
      success: false,
      message: "Missing parameters",
    });
  }

  try {
    const decryptedUserId = await decryptMessage(userId);
    // console.log(userId);
    // console.log(decryptedUserId);
    // console.log(req.user.userId);

    if (decryptedUserId != req.user.userId) {
      return res.status(403).json({
        success: false,
        message: "Unauthorized access",
      });
    }
    const safeFileName = path.basename(file);
    const filePath = path.join(USER_CHAT_DIR, safeFileName);
    try {
      await fs.access(filePath);
    } catch {
      return res.status(404).json({
        success: false,
        message: "File not found",
      });
    }

    return res.download(filePath, safeFileName, (err) => {
      if (err) {
        console.error(err);
        return res.status(500).json({
          success: false,
          message: "Download failed",
        });
      }
    });
  } catch (err) {
    console.log(err);
    return res.status(500).json({ success: false, message: "Download failed" });
  } finally {
  }
});

router.delete("/messages/:id", authenticateToken, async (req, res) => {
  const userId = req.user.userId;
  const { id } = req.params;
  const { scope, senderId } = req.query;
  if (!userId) {
    return res.status(403).json({
      success: false,
      message: "UnAuthorized",
    });
  }
  if (!id || !isValidId(id)) {
    return res.status(400).json({
      success: false,
      message: "Missing or invalid id",
    });
  }

  if (!scope || !["one", "both"].includes(scope) || typeof scope !== "string") {
    return res.status(400).json({
      success: false,
      message: "Missing or invalid scope",
    });
  }
  if (!senderId || !isValidId(senderId)) {
    return res.status(400).json({
      success: false,
      message: "Missing or invalid senderId ",
    });
  }
  let connection;
  try {
    if (userId != senderId) {
      return res.status(403).json({
        success: false,
        message: "UnAuthorized",
      });
    }
    connection = await pool.getConnection();
    await connection.beginTransaction();
   
    switch (scope.toString()) {
      case "one": {
        const updateQuery = `UPDATE messages SET is_delete = TRUE 
        WHERE id = ? And sender_id = ?`;
        const [result] = await connection.execute(updateQuery, [id, senderId]);
        if (result.affectedRows === 0) {
          return res.status(404).json({
            success: false,
            message: "Message not found",
          });
        }
        break;
      }
      case "both": {
        const findFileQuery = `SELECT file_url FROM messages WHERE id = ? AND sender_id = ?`;
        const [file] = await connection.execute(findFileQuery, [id, senderId]);
        if (!file.length) {
          return res.status(404).json({
            success: false,
            message: "Message not found",
          });
        }

        if (file[0].file_url) {
          try {
            const safeFileName = path.basename(file[0].file_url);
            const filePath = path.join(USER_CHAT_DIR, safeFileName);

            await fs.unlink(filePath);
          } catch (err) {
            console.log(err);
            return res.status(500).json({
              success: false,
              message: "Failed durring deleting file",
            });
          }
        }
        const deleteQuery = `DELETE FROM messages WHERE id = ? AND sender_id = ?`;
        const [result] = await connection.execute(deleteQuery, [id, senderId]);

        if (result.affectedRows === 0) {
          return res.status(404).json({
            success: false,
            message: "Message not found",
          });
        }
        break;
        //get the full message
        //add to table deleted messages for backup
      }
      default: {
        return res.status(400).json({
          success: false,
          message: "Invalid scope",
        });
      }
    }
    await connection.commit();
    return res.status(200).json({ success: true, message: "Messege deleted" });
  } catch (err) {
    console.log(err);
    await connection.rollback();
    return res
      .status(500)
      .json({ success: false, message: "Delete message failed" });
  } finally {
    if (connection) await connection.release();
  }
});

router.patch("/messages/:id", authenticateToken, async (req, res) => {
  const userId = req.user.userId;
  const { id } = req.params;
  const { text } = req.body;
  if (!text || !isValidMessage(text)) {
    return res.status(400).json({
      success: false,
      message: "Missing or invalid text",
    });
  }
  if (!id || !isValidId(id)) {
    return res.status(400).json({
      success: false,
      message: "Missing or invalid id",
    });
  }
  let connection;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const getMessageQuery = `SELECT text FROM messages WHERE id = ? AND sender_id = ? AND is_delete = FALSE`;

    const [messageRows] = await connection.execute(getMessageQuery, [
      id,
      userId,
    ]);

    if (messageRows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Message not found",
      });
    }
    if (!messageRows[0].text) {
      return res.status(400).json({
        success: false,
        message: "Message cannot be updated",
      });
    }
    const encryptedText = await encryptMessage(text);
    const updateQuery = `UPDATE messages SET text = ?, version = version + 1 WHERE id = ? AND sender_id = ?  AND is_delete = FALSE`;
    const [updateRows] = await connection.execute(updateQuery, [
      encryptedText,
      id,
      userId,
    ]);
    if (updateRows.affectedRows === 0) {
      return res.status(403).json({
        success: false,
        message: "Message cannot be updated",
      });
    }
    await connection.commit();

    return res.status(200).json({
      success: true,
      message: "Message updated",
    });
  } catch (err) {
    console.log(err);
    if (connection) await connection.rollback();
    return res.status(500).json({
      success: false,
      message: "Update failed",
    });
  } finally {
    if (connection) connection.release();
  }
});
router.delete("/chat/:id", authenticateToken, async (req, res) => {
  const userId = req.user.userId;
  const { id } = req.params;

  // chat ids are UUIDs generated by generateChatId(), not numeric database ids.
  if (!id || !isValidChatId(id)) {
    return res.status(400).json({
      success: false,
      message: "Missing or invalid id",
    });
  }

  let connection;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const getUsersQuery = `SELECT user1_id, user2_id FROM chat_participants WHERE chat_id = ? `;
    const [rows] = await connection.execute(getUsersQuery, [id]);

    if (rows.length === 0) {
      await connection.rollback();
      return res.status(404).json({
        success: false,
        message: "Chat not found",
      });
    }
    const { user1_id, user2_id } = rows[0];
    let updateQuery;
    let updateParams;
    let chatDeleted = false;
    const deleteQuery = `DELETE FROM chats WHERE chat_id = ?`;
    switch (userId) {
      case user1_id: {
        if (user2_id === null) {
          const [deleteRows] = await connection.execute(deleteQuery, [id]);
          if (deleteRows.affectedRows === 0) {
            await connection.rollback();
            return res.status(404).json({
              success: false,
              message: "Chat not found",
            });
          }
          chatDeleted = true;
          break;
        }

        updateQuery = `UPDATE chat_participants SET user1_id = NULL WHERE chat_id = ?`;
        updateParams = [id];
        break;
      }
      case user2_id: {
        if (user1_id === null) {
          const [deleteRows] = await connection.execute(deleteQuery, [id]);
          if (deleteRows.affectedRows === 0) {
            await connection.rollback();
            return res.status(404).json({
              success: false,
              message: "Chat not found",
            });
          }
          chatDeleted = true;

          break;
        }
        updateQuery = `UPDATE chat_participants SET user2_id = NULL WHERE chat_id = ?`;
        updateParams = [id];
        break;
      }
      default: {
        await connection.rollback();
        return res.status(403).json({
          success: false,
          message: "Unauthorized",
        });
      }
    }
    if (!chatDeleted) {
      await connection.execute(updateQuery, updateParams);
    }

    await connection.commit();

    return res.status(200).json({
      success: true,
      message: "Chat deleted",
    });
  } catch (err) {
    console.log(err);
    if (connection) await connection.rollback();
    return res.status(500).json({
      success: false,
      message: "Delete failed",
    });
  } finally {
    if (connection) connection.release();
  }
});
router.patch("/user", authenticateToken, async (req, res) => {
  const userId = req.user.userId;
  const { id } = req.query;
  const { userName, password, phoneNumber, role } = req.body;
  if (!userName && !password && !phoneNumber && !role) {
    return res.status(400).json({
      success: false,
      message:
        "At least one field (userName, password, phoneNumber, role) is required",
    });
  }
  if (userName && !isValidUserName(userName)) {
    return res.status(400).json({
      success: false,
      message: "Invalid userName",
    });
  }
  if (phoneNumber && !isValidPhone(phoneNumber)) {
        return res.status(400).json({
      success: false,
      message: "Invalid phoneNumber",
    });
  }
  if (!id || !isValidId(id)) {
        return res.status(400).json({
      success: false,
      message: "Missing or invalid id",
    });
  }

  let connection;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const updates = [];
    const params = [];

    if (userName) {
      updates.push("user_name = ?");
      params.push(userName);
    }
    if (password) {
      const hashedPass = await hashPassword(password);
      updates.push("password_hash = ?");
      params.push(hashedPass);
    }
    if (phoneNumber) {
      updates.push("phone_number = ?");
      params.push(phoneNumber);
    }
    if (role) {
      updates.push("role = ?");
      params.push(role);
    }

    params.push(userId);

    const updateQuery = `UPDATE users SET ${updates.join(", ")} WHERE id = ?`;
    const [result] = await connection.execute(updateQuery, params);

    if (result.affectedRows === 0) {
      await connection.rollback();
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    await connection.commit();
    return res.status(200).json({
      success: true,
      message: "User updated",
    });
  } catch (err) {
    console.log(err);
    if (connection) await connection.rollback();

    return res.status(500).json({
      success: false,
      message: "Update failed",
    });
  } finally {
    if (connection) connection.release();
  }
});
export default router;
