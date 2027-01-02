import pg from 'pg';
export const pool=new pg.Pool({connectionString:process.env.DATABASE_URL});
export async function register(s,avatar=null){await pool.query(`INSERT INTO users(discord_id,discord_name,role,avatar,first_login_at) VALUES($1,$2,$3,$4,now()) ON CONFLICT(discord_id) DO UPDATE SET discord_name=excluded.discord_name,role=excluded.role,avatar=COALESCE(excluded.avatar,users.avatar),first_login_at=COALESCE(users.first_login_at,excluded.first_login_at)`,[s.id,s.name,s.role,avatar]);}
export async function displaySession(s){const r=await pool.query('SELECT COALESCE(nickname,discord_name) AS name, avatar FROM users WHERE discord_id=$1',[s.id]);return {...s,name:r.rows[0]?.name||s.name,avatar:r.rows[0]?.avatar||null};}

