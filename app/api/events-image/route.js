import {session} from '../../auth';
import {pool} from '../../profiles';
import {validId} from '../../events-rules.mjs';
import {json,errorResponse} from '../../events-store';
export const dynamic='force-dynamic';
export async function GET(req){
 try{
  if(!await session(req))return json({error:'Connexion requise'},401);
  const id=new URL(req.url).searchParams.get('id');if(!validId(id))return json({error:'Image introuvable'},404);
  const r=(await pool.query('SELECT image FROM guild_events WHERE id=$1 AND image IS NOT NULL',[id])).rows[0];
  if(!r)return json({error:'Image introuvable'},404);
  return new Response(new Uint8Array(r.image),{headers:{'Content-Type':'image/webp','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Length':String(r.image.length)}});
 }catch(e){return errorResponse(e)}
}
