import {session,base} from '../../auth';
import {pool} from '../../profiles';
import {randomUUID} from 'node:crypto';
import {schedule,publicationTime} from '../../event-recurrence.mjs';
import {lockSeries,updateFutureSeries} from '../../events-series';
import {fields,validUuid,validId} from '../../events-rules.mjs';
import {decodeImage} from '../../event-image';
import {json,fail,errorResponse,transaction,listEvents,lockEvent,ensureOpen,promote,reply,charactersFor,chosenCharacter,changeCharacter} from '../../events-store';
export const dynamic='force-dynamic';
export async function GET(req){
 try{const s=await session(req);if(!s)return json({error:'Connexion requise'},401);
 const events=await listEvents(pool,"WHERE e.starts_at>=now()-interval '90 days' ORDER BY (e.status='open' AND e.starts_at>now()) DESC, CASE WHEN e.status='open' AND e.starts_at>now() THEN e.starts_at END ASC, e.starts_at DESC LIMIT 300");
 return json({me:s.id,role:s.role,characters:await charactersFor(pool,s.id),events:events.map(({request_id,...e})=>e)});
 }catch(e){return errorResponse(e)}
}
export async function POST(req){
 try{
 const s=await session(req);if(!s)return json({error:'Connexion requise'},401);
 if(req.headers.get('origin')!==base())return json({error:'Accès refusé'},403);
 if(req.headers.get('content-type')?.split(';')[0]!=='application/json')return json({error:'Format invalide'},415);
 const raw=await req.text();if(Buffer.byteLength(raw)>3*1024*1024)fail('Requête trop volumineuse.',413);
 let d;try{d=JSON.parse(raw)}catch{fail('Requête invalide.')}if(!d||typeof d!=='object')fail('Requête invalide.');
 if(d.image!==undefined&&!['create','edit','editSeries'].includes(d.action))fail('Action image invalide.');
 if(d.auto_join!==undefined&&typeof d.auto_join!=='boolean')fail('Option d’inscription invalide.');
 const image=await decodeImage(d.image);
 if(d.copy_from_id!==undefined&&(d.action!=='create'||!validId(d.copy_from_id)))fail('Événement source invalide.');
 const output=await transaction(async db=>{
 if(d.action==='create'){
   if(!validUuid(d.request_id))fail('Identifiant invalide.');
   if(!(await db.query('SELECT discord_id FROM users WHERE discord_id=$1 AND discord_left_at IS NULL FOR NO KEY UPDATE',[s.id])).rowCount)fail('Compte Discord absent.',403);
   const prior=(await db.query('SELECT id,owner_id,series_id,series_count FROM guild_events WHERE request_id=$1',[d.request_id])).rows[0];
   if(prior){if(prior.owner_id!==s.id)fail('Identifiant déjà utilisé.',409);return {id:prior.id,count:prior.series_count||1,permanent:!!prior.series_id&&prior.series_count===null}}
   let args,occurrences;const repeat=d.repeat??'none',repeatCount=d.repeat_count??1,permanent=repeatCount==='unlimited';
   try{args=fields(d);occurrences=schedule(args[3],args[4],repeat,repeatCount)}catch(e){fail(e.message)}
   const count=Number((await db.query("SELECT (SELECT count(*) FROM guild_events WHERE owner_id=$1 AND status='open' AND starts_at>now())+(SELECT count(*) FROM guild_event_series s WHERE s.owner_id=$1 AND s.active AND NOT EXISTS(SELECT 1 FROM guild_events e WHERE e.series_id=s.id AND e.status='open' AND e.starts_at>now())) AS count",[s.id])).rows[0].count);
   if(count+occurrences.length>12)fail('Maximum de 12 sorties à venir par organisateur, récurrences comprises.',409);
   let selectedImage=image??null;
   if(d.copy_from_id!==undefined){
    const from=(await db.query("SELECT id,image FROM guild_events WHERE id=$1 AND starts_at>=now()-interval '90 days'",[d.copy_from_id])).rows[0];
    if(!from)fail('Sortie source introuvable.',404);
    if(image===undefined)selectedImage=from.image;
   }
   if(permanent){
    await db.query(`INSERT INTO guild_event_series(id,owner_id,title,category,description,capacity,image,recurrence,anchor_at,anchor_index,duration_ms,next_index,generate_at,auto_join)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,1,$10,2,$9,$11)`,[d.request_id,s.id,args[0],args[1],args[2],args[5],selectedImage,repeat,args[3],Date.parse(args[4])-Date.parse(args[3]),false]);
   }
   const autoChoice=repeat==='none'&&d.auto_join===true?await chosenCharacter(db,s.id,d.character_id??null):null;
   const ids=[];
   for(let i=0;i<occurrences.length;i++){
    const o=occurrences[i],series=permanent||occurrences.length>1;
    const id=(await db.query(`INSERT INTO guild_events(owner_id,request_id,title,category,description,starts_at,ends_at,capacity,image,image_version,series_id,series_index,series_count,recurrence,publish_at)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,CASE WHEN $9::bytea IS NULL THEN 0 ELSE 1 END,$10,$11,$12,$13,$14) RETURNING id`,
     [s.id,i===0?d.request_id:randomUUID(),args[0],args[1],args[2],o.starts_at,o.ends_at,args[5],selectedImage,series?d.request_id:null,series?i+1:null,series&&!permanent?occurrences.length:null,series?repeat:null,o.publish_at])).rows[0].id;
    if(autoChoice)await db.query("INSERT INTO guild_event_rsvps(event_id,user_id,answer,character_id,character_name,character_class) VALUES($1,$2,'yes',$3,$4,$5)",[id,s.id,...autoChoice]);
    ids.push(id);
   }
   return {id:ids[0],count:ids.length,permanent};
 }
 if(d.action==='cancelSeries'||d.action==='editSeries'){
  if(!validId(d.id))fail('Événement invalide.');
  const locked=await lockSeries(db,d.id,s);
  if(d.action==='editSeries'){
   let args;try{args=fields(d)}catch(e){fail(e.message)}
   return updateFutureSeries(db,locked,args,image);
  }
  if(locked.template)await db.query('UPDATE guild_event_series SET active=false WHERE id=$1',[locked.source.series_id]);
  if(locked.events.length)await db.query("UPDATE guild_events SET status='cancelled',version=version+1 WHERE id=ANY($1::bigint[])",[locked.events.map(x=>x.id)]);
  return {ok:true,cancelled:locked.events.length,series_stopped:!!locked.template};
 }
 // Only staff can permanently remove an occurrence from the history.
 if(d.action==='delete'){
  if(s.role!=='staff')fail('Accès refusé.',403);
  const e=await lockEvent(db,d.id);
  const removed=await db.query("DELETE FROM guild_events WHERE id=$1 AND (status='cancelled' OR starts_at<=now()) RETURNING id",[e.id]);
  if(!removed.rowCount)fail('Seuls les événements passés ou annulés peuvent être supprimés.',409);
  return {ok:true,deleted:true,id:removed.rows[0].id};
 }
 const e=await lockEvent(db,d.id);
 if(d.action==='reply')return {answer:await reply(db,e,s.id,d.answer,d.character_id)};
 if(d.action==='character')return changeCharacter(db,e,s.id,d.character_id);
 if(s.role!=='staff'&&s.id!==e.owner_id)fail('Accès refusé.',403);
 ensureOpen(e);
 if(d.action==='cancel'){await db.query("UPDATE guild_events SET status='cancelled',version=version+1 WHERE id=$1",[e.id]);return {ok:true}}
 if(d.action==='edit'){
  let args;try{args=fields(d)}catch(err){fail(err.message)}
  const yes=Number((await db.query("SELECT count(*) FROM guild_event_rsvps WHERE event_id=$1 AND answer='yes'",[e.id])).rows[0].count);
  if(d.capacity!==null&&d.capacity<yes)fail('Le nombre de places est inférieur au nombre de participants inscrits.',409);
  const publish=!e.discord_message_id&&e.series_id?publicationTime(args[3],e.recurrence):e.publish_at;
  await db.query(`UPDATE guild_events SET title=$2,category=$3,description=$4,starts_at=$5,ends_at=$6,capacity=$7,publish_at=$8,version=version+1 WHERE id=$1`,[e.id,...args,publish]);
  if(image!==undefined)await db.query('UPDATE guild_events SET image=$2,image_version=image_version+1 WHERE id=$1',[e.id,image]);
  await promote(db,{...e,capacity:d.capacity});return {ok:true};
 }
 fail('Action invalide.');
 });
 return json(output);
 }catch(e){return errorResponse(e)}
}
