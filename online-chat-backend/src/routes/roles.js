import express from "express";

import { authenticateToken } from "../middleware/auth.js";
import { getPool } from "../db.js";
import { getIp, isValidId } from "../helper.js";

const router = express.Router();

const pool = getPool();

router.post("/role", authenticateToken, async (req, res) => {
  //add new role
  const userId = req.user.userId;
  const { roleName , priority} = req.body;
  const ip = getIp(req);
  if (!userId) {
    return res.status(403).json({
      success: false,
      message: "UnAuthorized",
    });
  }
  
  if (!roleName) {
    return res.status(400).json({
      success: false,
      message: "roleName is required",
    });
  }
  let connection;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    
    const addQuery = `INSERT INTO user_roles (role_name , created_at , registered_ip , priority)
        VALUES (? , UTC_TIMESTAMP() , ? , ?)`;
    const [rows] = await connection.execute(addQuery, [roleName, ip , (priority? priority : 1)]);

    await connection.commit();

    return res.status(200).json({ success: true, message: "New role added" });
  } catch (err) {
    if (connection) await connection.rollback();
    console.log(err);
    return res.status(500).json({
      success: false,
      message: "Failed to add role",
    });
  } finally {
    if (connection) await connection.release();
  }
});
router.get("/roles", async (req, res) => {

  let connection;
  try{
    connection = await pool.getConnection();
    const getRoleQuery = `SELECT id , role_name , priority FROM user_roles ORDER BY created_at ASC`;
    const [rows] = await connection.execute(getRoleQuery );

    let roles = [];
    if(rows.length === 0){
        return res.status(200).json({success : true , data : roles});
    }
    roles = await Promise.all(
        rows.map( (role) => {
            return {
                id : role.id , 
                name : role.role_name , 
                priority : role.priority
            };
        })
    );
    return res.status(200).json({success : true , data : roles});

  }catch(err){
    console.log(err);
    return res.status(500).json({success : false , message: "Failed to get roles"});
  }finally{
    if(connection) await connection.release();
  }

});
router.delete("/role/:id", authenticateToken, async (req, res) => {
  ///delete role
    const userId = req.user.userId;
    const {id} = req.params;
  if (!userId) {
    return res.status(403).json({
      success: false,
      message: "UnAuthorized",
    });
  }
  if(!id || !isValidId(id)){
      return res.status(403).json({
      success: false,
      message: "Missing or invalid id",
    });
  }
  let connection;
  try{
    connection = await pool.getConnection();
    await connection.beginTransaction();

    const deleteQuery = `DELETE FROM user_roles WHERE id = ?`;
    const [resault] = await connection.execute(deleteQuery , [id]);
            if (resault.affectedRows === 0) {
          return res.status(404).json({
            success: false,
            message: "Role not found",
          });
        }
        await connection.commit();
        return res.status(200).json({ success: true, message: "Role deleted" });


  }catch(err){
    console.log(err);
   if(connection) await connection.rollback();
    return res
      .status(500)
      .json({ success: false, message: "Delete role failed" });

  }finally{
 if (connection) await connection.release();
  }

});
router.get("/roles/:id", authenticateToken, async (req, res) => {
  const senderId = req.user.userId;
  const { id } = req.params;

  if (!senderId) {
    return res.status(403).json({
      success: false,
      message: "Unauthorized",
    });
  }

  let connection;

  try {
    connection = await pool.getConnection();

    const getUsersQuery = `
      SELECT user_name 
      FROM users 
      WHERE role = ?
    `;

    const [rows] = await connection.execute(getUsersQuery, [id]);

    const users = rows.map((row) => ({
      userName: row.user_name,
    }));

    return res.status(200).json({
      success: true,
      count: users.length,
      data: users,
    });

  } catch (err) {
    console.log(err);

    return res.status(500).json({
      success: false,
      message: "Unexpected error",
    });

  } finally {
    if (connection) connection.release();
  }
});
router.get("/users" , authenticateToken , async(req,res) => {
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

    const getUsersQuery = `SELECT user_name , role FROM users`;
     const [rows] = await connection.execute(getUsersQuery);

    const groupedUsers = rows.reduce((acc , user) => {
      if(!acc[user.role]){
        acc[user.role] = [];
      }
      acc[user.role].push(user.user_name);

      return acc;
    } , {})

   return res.status(200).json({
      success: true,
      data: groupedUsers,
    });

  } catch (err) {

    console.log(err);

    return res.status(500).json({
      success: false,
      message: "Unexpected error",
    });

  } finally {

    if (connection) {
      connection.release();
    }
  }
})

export default router;
