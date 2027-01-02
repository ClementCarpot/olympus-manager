import {pool} from './profiles';
import {promote,transaction,fail} from './events-store';
export const discordId=v=>typeof v==='string'&&/^\d{17,20}$/.test(v);
export async function dueMemberships(){
 return (await pool.query("SELECT discord_id,discord_check_version FROM users WHERE discord_checked_at IS NULL OR discord_checked_at<now()-interval '15 minutes' ORDER BY discord_checked_at NULLS FIRST,discord_id LIMIT 25")).rows.map(x=>({id:x.discord_id,version:String(x.discord_check_version)}));
}
// The caller must have a successful Discord response or explicit Unknown Member.
export async function recordMembership(id,status,expected){
 if(!discordId(id)||!['present','left','unqualified'].includes(status))fail('Vérification invalide.');
 const change=await transaction(async db=>{
  const u=(await db.query('SELECT discord_left_at,discord_check_version FROM users WHERE discord_id=$1 FOR NO KEY UPDATE',[id])).rows[0];
  if(!u)return {unknown:true};
  if(expected!==undefined&&String(u.discord_check_version)!==expected)return {stale:true};
  if(status==='left'){
   await db.query('UPDATE users SET discord_left_at=COALESCE(discord_left_at,now()),discord_checked_at=now(),discord_check_version=discord_check_version+1 WHERE discord_id=$1',[id]);
   const archived=await db.query('UPDATE members SET active=false,discord_archived=true WHERE discord_id=$1 AND active',[id]);
   return {left:!u.discord_left_at,archived:archived.rowCount};
  }
  if(status==='present'){
   await db.query('UPDATE users SET discord_left_at=NULL,discord_checked_at=now(),discord_check_version=discord_check_version+1 WHERE discord_id=$1',[id]);
   const restored=await db.query('UPDATE members SET active=true,discord_archived=false WHERE discord_id=$1 AND discord_archived AND NOT active',[id]);
   return {returned:!!u.discord_left_at,restored:restored.rowCount};
  }
  await db.query('UPDATE users SET discord_checked_at=now(),discord_check_version=discord_check_version+1 WHERE discord_id=$1',[id]);
  return {};
 });
 if(change.unknown||change.stale)return change;
 if(status==='left'){
  // Commit user state before touching sessions/events: their normal lock
  // order is session/event then user. No inverted locks.
  await pool.query('DELETE FROM login_sessions WHERE discord_id=$1 AND EXISTS(SELECT 1 FROM users WHERE discord_id=$1 AND discord_left_at IS NOT NULL)',[id]);
  const removed=await transaction(async db=>{
   const events=(await db.query("SELECT e.id,e.capacity FROM guild_events e WHERE e.status='open' AND e.starts_at>now() AND EXISTS(SELECT 1 FROM guild_event_rsvps r JOIN users u ON u.discord_id=r.user_id WHERE r.event_id=e.id AND u.discord_left_at IS NOT NULL) ORDER BY e.id FOR UPDATE OF e")).rows;
   let count=0;
   for(const e of events){
    const deleted=await db.query('DELETE FROM guild_event_rsvps r USING users u WHERE r.event_id=$1 AND r.user_id=u.discord_id AND u.discord_left_at IS NOT NULL',[e.id]);
    if(deleted.rowCount){count+=deleted.rowCount;await promote(db,e);await db.query('UPDATE guild_events SET version=version+1 WHERE id=$1',[e.id]);}
   }
   return count;
  });
  change.removed=removed;
 }
 return change;
}
