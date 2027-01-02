import {transaction,fail} from './events-store';
export const ranks=['Membre','Staff','Meneur'];
export const defaultRank=role=>role==='staff'?'Staff':'Membre';
export const cleanName=v=>typeof v==='string'&&v.trim().length>0&&v.trim().length<=50&&!v.includes('\0')?v.trim():null;
export async function createLinkedMember(db,id,name,rank,auto=false){
 const u=(await db.query('SELECT discord_left_at,role FROM users WHERE discord_id=$1 FOR SHARE',[id])).rows[0];
 if(!u||u.discord_left_at){if(auto)return false;fail('Profil absent ou introuvable.',409)}
 // Serialize with the existing manual registry INSERT/UPDATE and prevent case-insensitive duplicates.
 await db.query('LOCK TABLE members IN SHARE ROW EXCLUSIVE MODE');
 if((await db.query('SELECT 1 FROM members WHERE discord_id=$1',[id])).rowCount){if(auto)return false;fail('Ce compte est déjà associé.',409)}
 if(auto&&(await db.query('SELECT 1 FROM members WHERE active AND discord_id IS NULL LIMIT 1')).rowCount)return false;
 if((await db.query('SELECT 1 FROM members WHERE lower(btrim(name))=lower(btrim($1)) LIMIT 1',[name])).rowCount){if(auto)return false;fail('Ce pseudo existe déjà : associe la fiche existante ou utilise un autre pseudo.',409)}
 await db.query('INSERT INTO members(name,rank,discord_id) VALUES($1,$2,$3)',[name,rank,id]);
 return true;
}
export async function maybeAutoCreate(id){
 return transaction(async db=>{
  const setting=(await db.query('SELECT auto_create_from FROM membership_settings WHERE id=1 FOR SHARE')).rows[0];
  if(!setting?.auto_create_from)return false;
  const u=(await db.query('SELECT COALESCE(nickname,discord_name) AS name,role FROM users WHERE discord_id=$1 AND created_at >= $2 AND discord_left_at IS NULL',[id,setting.auto_create_from])).rows[0];
  if(!u)return false;
  const name=cleanName(u.name);if(!name)return false;
  return createLinkedMember(db,id,name,defaultRank(u.role),true);
 });
}
