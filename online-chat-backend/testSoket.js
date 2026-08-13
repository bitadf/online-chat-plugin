import { io } from "socket.io-client";

const socket = io("http://localhost:5000", {
  auth: {
    token: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VySWQiOjcsInR5cGUiOiJhY2Nlc3MiLCJpYXQiOjE3NzcwNDY0MDIsImV4cCI6MTc3NzA0NzMwMn0.gWnRgXAYCWSPWvfA0N2FGNMeLUbsfeMIdVXHPfKQ-hc",
  },
});

socket.on("connect", () => {
  console.log("Connected:", socket.id);

  socket.emit("join-chat", "01de0c8f-0b66-4145-9799-62067e795842");
});

socket.on("connect_error", (err) => {
  console.log("Connection failed:", err.message);
});

socket.on("new-message", (data) => {
  console.log("Received:", data);
});