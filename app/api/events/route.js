import {session,base} from '../../auth';
import {pool} from '../../profiles';
import {fields,validUuid} from '../../events-rules.mjs';
import {decodeImage} from '../../event-image';
import {json,fail,errorResponse,transaction,listEvents,lockEvent,ensureOpen,promote,reply} from '../../events-store';
export const dynamic='force-dynamic';
export async function GET(req){
 try{const s=await session(req);if(!s)return json({error:'Connexion requise'},401);
 const events=await listEvents(pool,"WHERE e.starts_at>=now()-interval '90 days' ORDER BY e.starts_at ASC LIMIT 300");
 return json({me:s.id,role:s.role,events:events.map(({request_id,...e})=>e)});
 }catch(e){return errorResponse(e)}
}
export async function POST(req){
 try{
 const s=await session(req);if(!s)return json({error:'Connexion requise'},401);
 if(req.headers.get('origin')!==base())return json({error:'Accès refusé'},403);
 if(req.headers.get('content-type')?.split(';')[0]!=='application/json')return json({error:'Format invalide'},415);
 const raw=await req.text();if(Buffer.byteLength(raw)>3*1024*1024)fail('Requête trop volumineuse.',413);
 let d;try{d=JSON.parse(raw)}catch{fail('Requête invalide.')}if(!d||typeof d!=='object')fail('Requête invalide.');
 if(d.image!==undefined&&!['create','edit'].includes(d.action))fail('Action image invalide.');
 const image=await decodeImage(d.image);
 const output=await transaction(async db=>{
 if(d.action==='create'){
   if(!validUuid(d.request_id))fail('Identifiant invalide.');
   const prior=(await db.query('SELECT id,owner_id FROM guild_events WHERE request_id=$1',[d.request_id])).rows[0];
   if(prior){if(prior.owner_id!==s.id)fail('Identifiant déjà utilisé.',409);return {id:prior.id}}
   let args;try{args=fields(d)}catch(e){fail(e.message)}
   await db.query('SELECT discord_id FROM users WHERE discord_id=$1 FOR UPDATE',[s.id]);
   const count=Number((await db.query("SELECT count(*) FROM guild_events WHERE owner_id=$1 AND status='open' AND starts_at>now()",[s.id])).rows[0].count);
   if(count>=12)fail('Maximum de 12 sorties à venir par organisateur.',409);
   const id=(await db.query(`INSERT INTO guild_events(owner_id,request_id,title,category,description,starts_at,ends_at,capacity,image,image_version)
   VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,CASE WHEN $9::bytea IS NULL THEN 0 ELSE 1 END) RETURNING id`,[s.id,d.request_id,...args,image??null])).rows[0].id;
   await db.query("INSERT INTO guild_event_rsvps(event_id,user_id,answer) VALUES($1,$2,'yes')",[id,s.id]);
   return {id};
 }
 const e=await lockEvent(db,d.id);
 if(d.action==='reply')return {answer:await reply(db,e,s.id,d.answer)};
 if(s.role!=='staff'&&s.id!==e.owner_id)fail('Accès refusé.',403);
 ensureOpen(e);
 if(d.action==='cancel'){await db.query("UPDATE guild_events SET status='cancelled',version=version+1 WHERE id=$1",[e.id]);return {ok:true}}
 if(d.action==='edit'){
  let args;try{args=fields(d)}catch(err){fail(err.message)}
  const yes=Number((await db.query("SELECT count(*) FROM guild_event_rsvps WHERE event_id=$1 AND answer='yes'",[e.id])).rows[0].count);
  if(d.capacity!==null&&d.capacity<yes)fail('Le nombre de places est inférieur au nombre de participants inscrits.',409);
  await db.query(`UPDATE guild_events SET title=$2,category=$3,description=$4,starts_at=$5,ends_at=$6,capacity=$7,version=version+1 WHERE id=$1`,[e.id,...args]);
  if(image!==undefined)await db.query('UPDATE guild_events SET image=$2,image_version=image_version+1 WHERE id=$1',[e.id,image]);
  await promote(db,{...e,capacity:d.capacity});return {ok:true};
 }
 fail('Action invalide.');
 });
 return json(output);
 }catch(e){return errorResponse(e)}
}
