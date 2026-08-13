import jwt from "jsonwebtoken";
import { ACCESS_TOKEN_SECRET } from "../../secrets/jwt.js";

export const socketAuthMiddleware = (socket , next) => {
    try{
        const token = socket.handshake.auth?.token;
        if(!token){
            return next(new Error("Unauthorized : No token"));
        }
        const deconded = jwt.verify(token , ACCESS_TOKEN_SECRET);

        socket.user = deconded;
        next();

    }catch(err){
        next(new Error("Unauthorized: Invalid token"));
    }
}
