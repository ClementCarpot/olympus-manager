import {randomUUID} from 'node:crypto';
import {nextFutureSlot,occurrenceAt,publicationTime} from './event-recurrence.mjs';
import {transaction,fail,promote} from './events-store';

// The existing private bot poll drives the scheduler; no separate process or public endpoint.
export async function materializeSeries(){
 return transaction(async db=>{
  const series=(await db.query(`SELECT s.* FROM guild_event_series s WHERE s.active
  AND (s.generate_at<=now() OR NOT EXISTS(SELECT 1 FROM guild_events e WHERE e.series_id=s.id AND e.status='open' AND e.starts_at>now()))
  ORDER BY s.generate_at,s.id LIMIT 20 FOR UPDATE OF s SKIP LOCKED`)).rows;
  for(const s of series){
   const o=nextFutureSlot(s);
   const id=(await db.query(`INSERT INTO guild_events(owner_id,request_id,title,category,description,starts_at,ends_at,capacity,image,image_version,series_id,series_index,recurrence,publish_at)
   VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,CASE WHEN $9::bytea IS NULL THEN 0 ELSE 1 END,$10,$11,$12,$13) RETURNING id`,
   [s.owner_id,randomUUID(),s.title,s.category,s.description,o.starts_at,o.ends_at,s.capacity,s.image,s.id,o.index,s.recurrence,o.publish_at])).rows[0].id;
   if(s.auto_join===true)await db.query("INSERT INTO guild_event_rsvps(event_id,user_id,answer) VALUES($1,$2,'yes')",[id,s.owner_id]);
   await db.query('UPDATE guild_event_series SET next_index=$2,generate_at=$3 WHERE id=$1',[s.id,o.index+1,o.starts_at]);
  }
  return series.length;
 });
}

// Always lock template first, then occurrence rows in ascending id order.
export async function lockSeries(db,id,session){
 const source=(await db.query('SELECT id,series_id,series_index,owner_id,recurrence FROM guild_events WHERE id=$1',[id])).rows[0];
 if(!source?.series_id)fail('Série introuvable.',404);
 if(session.role!=='staff'&&session.id!==source.owner_id)fail('Accès refusé.',403);
 const template=(await db.query('SELECT * FROM guild_event_series WHERE id=$1 FOR UPDATE',[source.series_id])).rows[0];
 const events=(await db.query("SELECT id,series_index,discord_message_id,starts_at,ends_at FROM guild_events WHERE series_id=$1 AND status='open' AND starts_at>now() ORDER BY id FOR UPDATE",[source.series_id])).rows;
 return {source,template,events};
}
export async function updateFutureSeries(db,locked,args,image,autoJoin){
 const {source,template,events}=locked,selected=events.find(e=>e.id===source.id);
 if(!selected)fail('La sortie sélectionnée n’est plus à venir.',409);
 if(template&&!template.active)fail('Cette série est arrêtée.',409);
 const affected=events.filter(e=>e.series_index>=source.series_index),start=args[3],duration=Date.parse(args[4])-Date.parse(start);
 if(template&&source.recurrence==='daily'&&duration>23*3600000)fail('Une série quotidienne permanente doit durer au maximum 23 heures.');
 const updates=[];
 for(const e of affected){
  let t;try{t=occurrenceAt(start,source.recurrence,e.series_index-source.series_index)}catch(err){fail(err.message)}
  if(t>Date.now()+366*86400000)fail('Une occurrence dépasse les 12 prochains mois.');
  const yes=Number((await db.query("SELECT count(*) FROM guild_event_rsvps WHERE event_id=$1 AND answer='yes'",[e.id])).rows[0].count);
  if(args[5]!==null&&args[5]<yes)fail('La nouvelle capacité est inférieure au nombre d’inscrits d’une sortie.',409);
  updates.push({id:e.id,starts_at:new Date(t).toISOString(),ends_at:new Date(t+duration).toISOString(),publish_at:publicationTime(t,source.recurrence)});
 }
 // Future rows remain independent, including their RSVP records.
 const sorted=[...updates].sort((a,b)=>a.starts_at.localeCompare(b.starts_at));
 for(let i=1;i<sorted.length;i++)if(sorted[i].starts_at<sorted[i-1].ends_at)fail('Les occurrences se chevauchent.');
 for(const e of sorted){
  await db.query(`UPDATE guild_events SET title=$2,category=$3,description=$4,starts_at=$5,ends_at=$6,capacity=$7,publish_at=CASE WHEN discord_message_id IS NULL THEN $8::timestamptz ELSE publish_at END,version=version+1 WHERE id=$1`,
   [e.id,args[0],args[1],args[2],e.starts_at,e.ends_at,args[5],e.publish_at]);
  if(image!==undefined)await db.query('UPDATE guild_events SET image=$2,image_version=image_version+1 WHERE id=$1 AND image IS DISTINCT FROM $2::bytea',[e.id,image]);
  else if(e.id!==source.id)await db.query('UPDATE guild_events SET image=(SELECT image FROM guild_events WHERE id=$2),image_version=image_version+1 WHERE id=$1 AND image IS DISTINCT FROM (SELECT image FROM guild_events WHERE id=$2)',[e.id,source.id]);
  await promote(db,{id:e.id,capacity:args[5]});
 }
 if(template){
  const nextIndex=Math.max(Number(template.next_index),source.series_index+1),last=nextIndex-1;
  let generateAt=Date.parse(start);
  try{generateAt=occurrenceAt(start,source.recurrence,last-source.series_index)}catch{}
  await db.query(`UPDATE guild_event_series SET title=$2,category=$3,description=$4,capacity=$5,anchor_at=$6,anchor_index=$7,duration_ms=$8,next_index=$9,generate_at=$10 WHERE id=$1`,
   [source.series_id,args[0],args[1],args[2],args[5],start,source.series_index,duration,nextIndex,new Date(generateAt).toISOString()]);
  if(autoJoin!==undefined)await db.query('UPDATE guild_event_series SET auto_join=$2 WHERE id=$1',[source.series_id,autoJoin]);
  // Adopting the selected occurrence's existing illustration is intuitive even if previously overridden.
  if(image===undefined)await db.query('UPDATE guild_event_series SET image=(SELECT image FROM guild_events WHERE id=$2) WHERE id=$1',[source.series_id,source.id]);
  else await db.query('UPDATE guild_event_series SET image=$2 WHERE id=$1',[source.series_id,image]);
 }
 return {ok:true,updated:sorted.length};
}
