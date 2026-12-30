import {session} from '../../../auth';
import {displaySession} from '../../../profiles';
export const dynamic='force-dynamic';
export async function GET(req){const s=session(req);try{const a=s?await displaySession(s):null;return Response.json(a?{id:a.id,name:a.name,role:a.role,avatar:a.avatar}:null,{headers:{'Cache-Control':'no-store'}})}catch{return Response.json(null,{status:503,headers:{'Cache-Control':'no-store'}})}}
