import mysql from "mysql2/promise";
let pool;

export async function initDB({host , user , pass , dbName}){
    try{
        pool = mysql.createPool({
        host ,
        user ,
        password: pass,
        database: dbName,
        waitForConnections : true , 
        connectionLimit : 10 , 
        queueLimit : 0 ,
        timezone : "Z" ,
    });
    await pool.query('SELECT 1');
       
    console.log(`DB connected to ${dbName}`);
    }catch(err){
        console.log(`DB connection failed error : ${err}`);
        throw err;

    }
    
}

export function getPool(){
  
    if(!pool) throw new Error('DB pool is not initialized. Call initDB()');
    return pool;
}