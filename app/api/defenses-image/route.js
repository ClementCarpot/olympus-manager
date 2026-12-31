import {session} from '../../auth';
import {pool} from '../../profiles';
export const dynamic='force-dynamic';
export async function GET(req){const s=await session(req);if(!s||s.role!=='staff')return new Response(null,{status:403});const id=new URL(req.url).searchParams.get('id');if(!/^\d{1,18}$/.test(id||''))return new Response(null,{status:400});const q=await pool.query('SELECT image,image_mime FROM defense_fights WHERE id=$1',[id]);const r=q.rows[0];if(!r?.image)return new Response(null,{status:404});return new Response(r.image,{headers:{'Content-Type':r.image_mime,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}})}
