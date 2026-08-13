import jwt from "jsonwebtoken";

const {ACCESS_TOKEN_SECRET} = await import("../../secrets/jwt.js");

export function authenticateToken(req , res , next){
    const authHeader = req.headers['authorization'];
    if(!authHeader)return res.status(401).json({success: false, message : "No token provided"});

    // Bearer token — split defensively so "Bearer" with no token, or a
    // missing/garbled scheme, doesn't crash and consistently returns 401.
    const [scheme, token] = authHeader.split(" ");
    if(!token || scheme?.toLowerCase() !== "bearer"){
        return res.status(401).json({success: false, message : "Invalid token format"});
    }

    jwt.verify(token , ACCESS_TOKEN_SECRET , (err , user) => {
        if (err) {
            if (err.name === "TokenExpiredError") {
                return res.status(401).json({ success: false, message: "Token expired" });
            }
            // Any other verification failure (bad signature, malformed token,
            // wrong token type, etc.) is treated as 403: the request is
            // authenticated-but-forbidden rather than "please log in again".
            return res.status(403).json({ success: false, message: "Invalid token" });
        }

        if (user.type !== "access") {
            return res.status(403).json({ success: false, message: "Invalid token type" });
        }

        req.user = user;
        next();
    });
}