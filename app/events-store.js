import {pool} from './profiles';
import {registrationPending} from './event-signups.mjs';
import {validId,nextAnswer} from './events-rules.mjs';
import {classLabels,participating} from './event-characters.mjs';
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
  r.character_id,r.character_name AS character,r.character_class AS class FROM guild_event_rsvps r JOIN users u ON u.discord_id=r.user_id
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
 if(e.capacity===null){await db.query("UPDATE guild_event_rsvps SET answer='yes' WHERE event_id=$1 AND answer='wait' AND EXISTS(SELECT 1 FROM users u WHERE u.discord_id=guild_event_rsvps.user_id AND u.discord_left_at IS NULL)",[e.id]);return}
 const yes=Number((await db.query("SELECT count(*) FROM guild_event_rsvps WHERE event_id=$1 AND answer='yes'",[e.id])).rows[0].count);
 if(yes<e.capacity)await db.query(`UPDATE guild_event_rsvps SET answer='yes' WHERE (event_id,user_id) IN
 (SELECT r.event_id,r.user_id FROM guild_event_rsvps r JOIN users u ON u.discord_id=r.user_id WHERE r.event_id=$1 AND r.answer='wait' AND u.discord_left_at IS NULL ORDER BY r.joined_at,r.user_id LIMIT $2)`,[e.id,e.capacity-yes]);
}
export function ensureRegistrationOpen(e){
 ensureOpen(e);
 if(registrationPending(e))fail('Les inscriptions ouvriront lors de la publication sur Discord.',409);
}
async function ensureRegistered(db,user){
 if(!(await db.query('SELECT 1 FROM users WHERE discord_id=$1 AND discord_left_at IS NULL FOR SHARE',[user])).rowCount)fail('Profil indisponible : contacte le Staff.',403);
}
export async function charactersFor(db,user){
 const rows=(await db.query('SELECT id,name,class,sex FROM characters WHERE owner_id=$1 ORDER BY principal DESC,name,id',[user])).rows;
 return rows.filter(r=>Object.hasOwn(classLabels,r.class));
}
export async function chosenCharacter(db,user,id){
 if(id===null)return [null,null,null];
 if(!Number.isInteger(id)||id<1||id>2147483647)fail('Personnage invalide.');
 const c=(await db.query('SELECT id,name,class FROM characters WHERE id=$1 AND owner_id=$2',[id,user])).rows[0];
 if(!c||!Object.hasOwn(classLabels,c.class))fail('Ce personnage ne figure plus dans ton profil.',409);
 return [c.id,c.name,c.class];
}
async function currentReply(db,e,user){
 return (await db.query('SELECT answer,character_id,character_name,character_class FROM guild_event_rsvps WHERE event_id=$1 AND user_id=$2',[e.id,user])).rows[0];
}
function sameChoice(old,choice){
 return (old?.character_id??null)===choice[0]&&(old?.character_name??null)===choice[1]&&(old?.character_class??null)===choice[2];
}
export async function characterOptions(db,e,user,mode){
 ensureRegistrationOpen(e);await ensureRegistered(db,user);
 if(!['join','change'].includes(mode))fail('Action invalide.');
 const previous=await currentReply(db,e,user);
 if(mode==='change'&&!participating(previous?.answer))fail('Inscris-toi d’abord à cette sortie.',409);
 return {characters:await charactersFor(db,user),character_id:previous?.character_id??null,answer:previous?.answer??null};
}
export async function changeCharacter(db,e,user,id){
 ensureRegistrationOpen(e);await ensureRegistered(db,user);
 const previous=await currentReply(db,e,user);
 if(!participating(previous?.answer))fail('Inscris-toi d’abord à cette sortie.',409);
 const choice=await chosenCharacter(db,user,id);
 if(!sameChoice(previous,choice)){
  await db.query('UPDATE guild_event_rsvps SET character_id=$3,character_name=$4,character_class=$5 WHERE event_id=$1 AND user_id=$2',[e.id,user,...choice]);
  await db.query('UPDATE guild_events SET version=version+1 WHERE id=$1',[e.id]);
 }
 return {answer:previous.answer,character_changed:true};
}
export async function reply(db,e,user,requested,characterId){
 ensureRegistrationOpen(e);
 if(!['yes','no','maybe','remove'].includes(requested))fail('Réponse invalide.');
 await ensureRegistered(db,user);
 const previous=await currentReply(db,e,user);
 const yes=Number((await db.query("SELECT count(*) FROM guild_event_rsvps WHERE event_id=$1 AND answer='yes'",[e.id])).rows[0].count);
 const answer=nextAnswer(requested,e.capacity,yes,previous?.answer);
 // Old clients without a character argument retain an existing explicit choice.
 const choice=participating(answer)?characterId===undefined?[previous?.character_id??null,previous?.character_name??null,previous?.character_class??null]:await chosenCharacter(db,user,characterId):[null,null,null];
 const changed=answer==='remove'?!!previous:previous?.answer!==answer||!sameChoice(previous,choice);
 if(answer==='remove')await db.query('DELETE FROM guild_event_rsvps WHERE event_id=$1 AND user_id=$2',[e.id,user]);
 else if(changed)await db.query(`INSERT INTO guild_event_rsvps(event_id,user_id,answer,character_id,character_name,character_class) VALUES($1,$2,$3,$4,$5,$6)
 ON CONFLICT(event_id,user_id) DO UPDATE SET answer=excluded.answer,character_id=excluded.character_id,character_name=excluded.character_name,character_class=excluded.character_class,joined_at=CASE WHEN guild_event_rsvps.answer=excluded.answer THEN guild_event_rsvps.joined_at ELSE now() END`,[e.id,user,answer,...choice]);
 await promote(db,e);
 if(changed)await db.query('UPDATE guild_events SET version=version+1 WHERE id=$1',[e.id]);
 return (await currentReply(db,e,user))?.answer||'remove';
}
