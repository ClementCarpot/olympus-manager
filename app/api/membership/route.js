import {session,base} from '../../auth';
import {pool} from '../../profiles';
import {transaction,json,fail,errorResponse} from '../../events-store';
import {discordId} from '../../membership-sync';
import {createLinkedMember,cleanName,ranks} from '../../member-registration';
import {ensureRosterProfile,rosterRows} from '../../discord-roster';
export const dynamic='force-dynamic';
export async function GET(req){
 try{
  const s=await session(req);if(!s||s.role!=='staff')return json({error:'Accès refusé'},403);
  const [members,users,settings,roster,characters]=await Promise.all([
   pool.query('SELECT id,name,rank,active,discord_id,discord_archived FROM members ORDER BY active DESC,name'),
   pool.query('SELECT discord_id AS id,COALESCE(nickname,discord_name) AS name,discord_name,role,discord_left_at,discord_checked_at,first_login_at FROM users ORDER BY lower(COALESCE(nickname,discord_name)),discord_id'),
   pool.query('SELECT auto_create_from FROM membership_settings WHERE id=1'),
   rosterRows(),
   pool.query('SELECT c.* FROM characters c JOIN members m ON m.discord_id=c.owner_id WHERE m.active ORDER BY c.principal DESC,c.name,c.id')
  ]);
  return json({members:members.rows,users:users.rows,roster,characters:characters.rows,auto:!!settings.rows[0]?.auto_create_from});
 }catch(e){return errorResponse(e)}
}
export async function POST(req){
 try{
  const s=await session(req);if(!s||s.role!=='staff'||req.headers.get('origin')!==base())return json({error:'Accès refusé'},403);
  if(req.headers.get('content-type')?.split(';')[0]!=='application/json')return json({error:'Format invalide'},415);
  const raw=await req.text();if(Buffer.byteLength(raw)>2000)fail('Requête trop volumineuse.',413);
  let d;try{d=JSON.parse(raw)}catch{fail('Requête invalide.')}
  if(!d||typeof d!=='object'||Array.isArray(d))fail('Requête invalide.');
  if(d.action==='settings'){
   if(typeof d.enabled!=='boolean')fail('Option invalide.');
   await transaction(async db=>{
    await db.query('SELECT id FROM membership_settings WHERE id=1 FOR UPDATE');
    await db.query('LOCK TABLE members IN SHARE ROW EXCLUSIVE MODE');
    if(d.enabled&&(await db.query('SELECT 1 FROM members WHERE active AND discord_id IS NULL LIMIT 1')).rowCount)fail('Associe les fiches manuelles actives avant d’activer la création automatique.',409);
    await db.query('UPDATE membership_settings SET auto_create_from=CASE WHEN $1::boolean THEN COALESCE(auto_create_from,now()) ELSE NULL END WHERE id=1',[d.enabled]);
   });
   return json({ok:true});
  }
  if(d.action==='create'){
   const name=cleanName(d.name);
   if(!discordId(d.discord_id)||!name||!ranks.includes(d.rank))fail('Données invalides.');
   await transaction(async db=>{await ensureRosterProfile(db,d.discord_id);await createLinkedMember(db,d.discord_id,name,d.rank)});
   return json({ok:true});
  }
  if(d.action!==undefined&&d.action!=='link')fail('Action invalide.');
  if(!Number.isSafeInteger(d.member_id)||d.member_id<1||d.member_id>2147483647||!(d.discord_id===null||discordId(d.discord_id)))fail('Association invalide.');
  await transaction(async db=>{
   if(d.discord_id!==null){
    await ensureRosterProfile(db,d.discord_id);
    const u=(await db.query('SELECT discord_left_at FROM users WHERE discord_id=$1 FOR SHARE',[d.discord_id])).rows[0];
    if(!u||u.discord_left_at)fail('Ce compte est absent ou introuvable.',409);
   }
   const m=(await db.query('SELECT active,discord_id,discord_archived FROM members WHERE id=$1 FOR UPDATE',[d.member_id])).rows[0];
   if(!m)fail('Membre introuvable.',404);
   if(m.discord_id===d.discord_id)return;
   if(d.discord_id&&m.discord_id)fail('Dissocie le compte actuel avant de le remplacer.',409);
   if(d.discord_id&&(await db.query('SELECT 1 FROM members WHERE discord_id=$1',[d.discord_id])).rowCount)fail('Ce compte Discord est déjà associé.',409);
   await db.query('UPDATE members SET discord_id=$2,discord_archived=false WHERE id=$1',[d.member_id,d.discord_id]);
  });
  return json({ok:true});
 }catch(e){if(e.code==='23505')return json({error:'Ce compte ou pseudo est déjà associé.'},409);return errorResponse(e)}
}
