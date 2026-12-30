import {session} from '../../../auth';
export const dynamic='force-dynamic';
export async function GET(req){const s=session(req);return Response.json(s?{name:s.name,role:s.role}:null,{headers:{'Cache-Control':'no-store'}})}
