
import { getPool } from "../db.js";
export const registerSocketHandlers = (io) => {
      io.on("connection", (socket) => {
  console.log("User connected:", socket.user.userId);

  // ✅ PUT IT HERE
  socket.on("join-chat", async (chatId) => {
    //Prevent multiple joins (duplicate rooms)
    if (socket.rooms.has(chatId)) return;

    const userId = socket.user.userId;

    let connection;
    try {
      connection = await getPool().getConnection();

      const [rows] = await connection.execute(
        `SELECT * FROM chat_participants
         WHERE chat_id = ? AND (user1_id = ? OR user2_id = ?)`,
        [chatId, userId, userId]
      );

      if (!rows.length) {
        return socket.emit("error", "Unauthorized chat access");
      }

      socket.join(chatId);
      console.log(`User ${userId} joined chat ${chatId}`);

    } catch (err) {
      console.log(err);
      socket.emit("error", "Join chat failed");
    } finally {
      if (connection) connection.release();
    }
  });

  socket.on("leave-chat", (chatId) => {
    if (typeof chatId === "string") {
      socket.leave(chatId);
    }
  });

  socket.on("disconnect", () => {
    console.log("User disconnected:", socket.user.userId);
  });
});

}
