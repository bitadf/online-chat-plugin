import express from "express";
import dotenv from "dotenv";

import { getPool, initDB } from "./db.js";
import {createServer} from "http";
import {Server} from "socket.io";
import {socketAuthMiddleware} from "./middleware/socketAuth.js";
import { registerSocketHandlers } from "./socket/socket.js";
import cors from "cors";
import cookieParser from "cookie-parser";
dotenv.config({ path: "./secrets/secrets.env" });

const PORT = process.env.PORT || 5000;
const app = express();
app.use(cors({
  origin: "http://localhost:5173",
  credentials: true
}));
app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use(cookieParser());

const dbConfig = {
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  pass: process.env.DB_PASS,
  dbName: process.env.DB_NAME,
};
async function startServer() {
  try {
    console.log("Initializing Database...");
    await initDB(dbConfig);

    console.log("Database initialized successfully.");

  const httpServer = createServer(app);
  const io = new Server(httpServer , {
    cors : {
      origin : "*" , 
    },
  });
   const { default: authRoutes } = await import('./routes/authRoutes.js');
   const {default : client} = await import("./routes/client.js");
   const {default : roles} = await import("./routes/roles.js");
   app.use("/api/auth", authRoutes);
   app.use("/api" , client);
   app.use("/api" , roles);
   app.set("io" , io);
   io.use(socketAuthMiddleware);

    // app.listen(PORT, () => {
    //   console.log(`Server running on port ${PORT}`);
    // });

    registerSocketHandlers(io);
     
    httpServer.listen(PORT , () => {
      console.log(`Server running on port ${PORT}`);
    })
  } catch (err) {
    console.error("Failed to start server:", err.message);
    process.exit(1);
  }
}
startServer();
