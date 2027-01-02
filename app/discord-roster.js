import {pool} from './profiles';
import {roleFor} from './auth';
import {discordId} from './membership-sync';
import {transaction,fail} from './events-store';
const clean=v=>typeof v==='string'&&v.trim().length>0&&v.length<=100&&!v.includes('\0')?v.trim():null;
export function validateDiscordMember(d){
 if(!d||!discordId(d.id)||!Array.isArray(d.roles)||d.roles.length>2||!d.roles.every(discordId))fail('Compte Discord invalide.');
 const role=roleFor(d),name=clean(d.name),username=clean(d.username),guild_name=clean(d.guild_name);
 if(!role||!name||!username||!guild_name)fail('Compte Discord non éligible.',403);
 return {id:d.id,name,username,guild_name,role};
}
export async function rosterBatch(items){
 if(!Array.isArray(items)||!items.length||items.length>8)fail('Lot Discord invalide.');
 const rows=items.map(validateDiscordMember);
 await transaction(async db=>{
  for(const u of rows)await db.query(`INSERT INTO discord_roster(discord_id,discord_name,username,guild_name,role,seen_at)
   VALUES($1,$2,$3,$4,$5,now()) ON CONFLICT(discord_id) DO UPDATE SET discord_name=excluded.discord_name,username=excluded.username,guild_name=excluded.guild_name,role=excluded.role,seen_at=now()`,[u.id,u.name,u.username,u.guild_name,u.role]);
  await db.query("DELETE FROM discord_roster WHERE seen_at<now()-interval '1 day'");
 });
 return {ok:true};
}
export async function rosterRows(){
 return (await pool.query(`SELECT r.discord_id AS id,r.discord_name AS name,r.discord_name,r.username,r.guild_name,r.role,r.seen_at
 FROM discord_roster r WHERE r.seen_at>now()-interval '15 minutes' ORDER BY lower(r.guild_name),r.discord_id`)).rows;
}
export async function ensureRosterProfile(db,id){
 const existing=(await db.query('SELECT discord_left_at FROM users WHERE discord_id=$1 FOR SHARE',[id])).rows[0];
 if(existing){if(existing.discord_left_at)fail('Ce compte est absent ou introuvable.',409);return}
 const r=(await db.query("SELECT discord_id,discord_name,role FROM discord_roster WHERE discord_id=$1 AND seen_at>now()-interval '15 minutes'",[id])).rows[0];
 if(!r)fail('Compte non trouvé dans la liste Discord récente. Attends sa synchronisation.',409);
 await db.query('INSERT INTO users(discord_id,discord_name,role) VALUES($1,$2,$3) ON CONFLICT(discord_id) DO NOTHING',[id,r.discord_name,r.role]);
 const u=(await db.query('SELECT discord_left_at FROM users WHERE discord_id=$1 FOR SHARE',[id])).rows[0];
 if(!u||u.discord_left_at)fail('Ce compte est absent ou introuvable.',409);
}
export async function ensureInteractionProfile(db,id,member){
 if(member===undefined)return; // Existing clients and profiles keep working.
 const u=validateDiscordMember(member);
 if(u.id!==id)fail('Compte Discord différent.',403);
 // Only a verified interaction handled by the trusted bot can create this shell.
 // Never change a nickname, role of an existing profile, or the real login timestamp here.
 await db.query('INSERT INTO users(discord_id,discord_name,role) VALUES($1,$2,$3) ON CONFLICT(discord_id) DO NOTHING',[id,u.name,u.role]);
}
