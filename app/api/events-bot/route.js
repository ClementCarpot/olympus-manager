import {timingSafeEqual} from 'node:crypto';
import {pool} from '../../profiles';
import {materializeSeries} from '../../events-series';
import {dueMemberships,recordMembership} from '../../membership-sync';
import {pendingStaffNotifications,ackStaffNotification} from '../../staff-notifications-store';
import {rosterBatch,ensureInteractionProfile} from '../../discord-roster';
import {validId,validDiscordId} from '../../events-rules.mjs';
import {json,fail,errorResponse,transaction,listEvents,lockEvent,reply,characterOptions,changeCharacter} from '../../events-store';
export const dynamic='force-dynamic';
const CHANNEL='1544664725940478006',OLD_CHANNEL='1549219214730993674';
function authorized(req){const key=process.env.EVENTS_BOT_KEY||'';const value=req.headers.get('authorization')||'';if(!/^[a-f0-9]{64}$/.test(key)||!/^Bearer [a-f0-9]{64}$/.test(value))return false;return timingSafeEqual(Buffer.from(key),Buffer.from(value.slice(7)))}
export async function POST(req){
 if(!authorized(req))return json({error:'Accès refusé'},403);
 try{
 const raw=await req.text();if(Buffer.byteLength(raw)>4000)fail('Requête trop volumineuse.',413);
 let d;try{d=JSON.parse(raw)}catch{fail('Requête invalide.')}if(!d||typeof d!=='object')fail('Requête invalide.');
 if(d.action==='roster-batch')return json(await rosterBatch(d.members));
 if(d.action==='membership-due')return json({members:await dueMemberships()});
 if(d.action==='membership-record'){if(typeof d.version!=='string'||!/^\d{1,19}$/.test(d.version))fail('Version invalide.');return json(await recordMembership(d.user_id,d.status,d.version))}
 if(d.action==='staff-notifications-pending')return json(await pendingStaffNotifications());
 if(d.action==='staff-notifications-ack')return json(await ackStaffNotification(d));
 if(d.action==='pending'){try{await materializeSeries()}catch(e){console.error('Generation de series differee:',e.code||e.name)}return json({events:await listEvents(pool,"WHERE e.version>e.synced_version AND (e.discord_message_id IS NOT NULL OR (e.status='open' AND e.starts_at>now() AND e.publish_at<=now())) ORDER BY e.id LIMIT 20")});}
 if(d.action==='image'){
  if(!validId(d.id)||!validId(d.image_version))fail('Image invalide.');
  const r=(await pool.query('SELECT image FROM guild_events WHERE id=$1 AND image_version=$2 AND image IS NOT NULL',[d.id,d.image_version])).rows[0];
  if(!r)fail('Image introuvable ou modifiée.',404);
  return json({image:r.image.toString('base64')});
 }
 if(d.action==='ack'){
  if(!validId(d.id)||!validId(d.version)||!validDiscordId(d.message_id)||![CHANNEL,OLD_CHANNEL].includes(d.channel_id))fail('Accusé de réception invalide.');
  const r=await pool.query(`UPDATE guild_events SET discord_message_id=$2,synced_version=GREATEST(synced_version,$3::bigint),discord_channel_id=$4
    WHERE id=$1 AND version>=$3::bigint AND (discord_message_id IS NULL OR (discord_message_id=$2 AND discord_channel_id=$4)) AND (discord_channel_id IS NULL OR discord_channel_id=$4)`,[d.id,d.message_id,d.version,d.channel_id]);
  if(!r.rowCount)fail('Accusé de réception refusé.',409);return json({ok:true});
 }
 if(['reply','characters','character'].includes(d.action))return json(await transaction(async db=>{
  if(!validDiscordId(d.user_id)||!validDiscordId(d.message_id))fail('Réponse invalide.');
  const e=await lockEvent(db,d.id);
  if(e.discord_message_id!==d.message_id||e.discord_channel_id!==d.channel_id)fail('Message inconnu.',403);
  await ensureInteractionProfile(db,d.user_id,d.discord_member);
  if(d.action==='characters')return characterOptions(db,e,d.user_id,d.mode);
  if(d.action==='character')return changeCharacter(db,e,d.user_id,d.character_id);
  return {answer:await reply(db,e,d.user_id,d.answer,d.character_id)};
 }));
 fail('Action invalide.');
 }catch(e){return errorResponse(e)}
}
