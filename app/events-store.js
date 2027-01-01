import {pool} from './profiles';
import {validId,nextAnswer} from './events-rules.mjs';
export const fail=(message,status=400)=>{throw Object.assign(Error(message),{status})};
export const json=(value,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
export function errorResponse(e){return json({error:e.status?e.message:'Événements indisponibles'},e.status||500)}
export async function transaction(fn){const db=await pool.connect();try{await db.query('BEGIN');const value=await fn(db);await db.query('COMMIT');return value}catch(e){await db.query('ROLLBACK').catch(()=>{});throw e}finally{db.release()}}
const eventSelect=`SELECT e.id,e.owner_id,e.request_id,e.title,e.category,e.description,e.starts_at,e.ends_at,e.capacity,e.status,e.version,e.synced_version,e.discord_message_id,e.discord_channel_id,e.created_at,e.image_version,e.series_id,e.series_index,e.series_count,e.recurrence,e.publish_at,COALESCE(s.active,false) AS permanent_active,s.auto_join AS series_auto_join,(e.image IS NOT NULL) AS has_image,COALESCE(u.nickname,u.discord_name) AS organizer
 FROM guild_events e JOIN users u ON u.discord_id=e.owner_id LEFT JOIN guild_event_series s ON s.id=e.series_id`;
export async function listEvents(db,condition,args=[]){
 const events=(await db.query(eventSelect+' '+condition,args)).rows;
 if(!events.length)return [];
 const ids=events.map(e=>e.id);
 const replies=(await db.query(`SELECT r.event_id,r.user_id,r.answer,COALESCE(u.nickname,u.discord_name) AS name,
  c.name AS character,c.class AS class FROM guild_event_rsvps r JOIN users u ON u.discord_id=r.user_id
  LEFT JOIN LATERAL (SELECT name,class FROM characters WHERE owner_id=r.user_id ORDER BY principal DESC,id LIMIT 1) c ON true
  WHERE r.event_id=ANY($1::bigint[]) ORDER BY r.joined_at,r.user_id`,[ids])).rows;
 return events.map(e=>({...e,replies:replies.filter(r=>r.event_id===e.id).map(({event_id,...r})=>r)}));
}
export async function lockEvent(db,id){
 if(!validId(id))fail('Événement invalide.');
 const e=(await db.query('SELECT id,owner_id,capacity,status,starts_at,discord_message_id,discord_channel_id,series_id,series_index,recurrence,publish_at FROM guild_events WHERE id=$1 FOR UPDATE',[id])).rows[0];
 if(!e)fail('Événement introuvable.',404);return e;
}
export function ensureOpen(e){if(e.status!=='open'||new Date(e.starts_at).getTime()<=Date.now())fail('Les inscriptions sont fermées.',409)}
export async function promote(db,e){
 if(e.capacity===null){await db.query("UPDATE guild_event_rsvps SET answer='yes' WHERE event_id=$1 AND answer='wait'",[e.id]);return}
 const yes=Number((await db.query("SELECT count(*) FROM guild_event_rsvps WHERE event_id=$1 AND answer='yes'",[e.id])).rows[0].count);
 if(yes<e.capacity)await db.query(`UPDATE guild_event_rsvps SET answer='yes' WHERE (event_id,user_id) IN
 (SELECT event_id,user_id FROM guild_event_rsvps WHERE event_id=$1 AND answer='wait' ORDER BY joined_at,user_id LIMIT $2)`,[e.id,e.capacity-yes]);
}
export async function reply(db,e,user,requested){
 ensureOpen(e);
 if(!['yes','no','maybe','remove'].includes(requested))fail('Réponse invalide.');
 const registered=await db.query('SELECT 1 FROM users WHERE discord_id=$1',[user]);
 if(!registered.rowCount)fail('Connecte-toi une première fois sur Olympus Manager.',403);
 const previous=(await db.query('SELECT answer FROM guild_event_rsvps WHERE event_id=$1 AND user_id=$2',[e.id,user])).rows[0]?.answer;
 const yes=Number((await db.query("SELECT count(*) FROM guild_event_rsvps WHERE event_id=$1 AND answer='yes'",[e.id])).rows[0].count);
 const answer=nextAnswer(requested,e.capacity,yes,previous);
 if(answer==='remove')await db.query('DELETE FROM guild_event_rsvps WHERE event_id=$1 AND user_id=$2',[e.id,user]);
 else if(previous!==answer)await db.query(`INSERT INTO guild_event_rsvps(event_id,user_id,answer) VALUES($1,$2,$3)
 ON CONFLICT(event_id,user_id) DO UPDATE SET answer=excluded.answer,joined_at=now()`,[e.id,user,answer]);
 await promote(db,e);
 if(previous!==answer)await db.query('UPDATE guild_events SET version=version+1 WHERE id=$1',[e.id]);
 return (await db.query('SELECT answer FROM guild_event_rsvps WHERE event_id=$1 AND user_id=$2',[e.id,user])).rows[0]?.answer||'remove';
}
