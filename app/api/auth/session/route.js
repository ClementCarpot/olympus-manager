import {NextResponse} from 'next/server';
import {session,options,maxAge} from '../../../auth';
import {displaySession} from '../../../profiles';
export const dynamic='force-dynamic';
export async function GET(req){try{const s=await session(req,true);const a=s?await displaySession(s):null;const r=NextResponse.json(a?{id:a.id,name:a.name,role:a.role,avatar:a.avatar}:null,{headers:{'Cache-Control':'private, no-store'}});r.cookies.set('olympus_session',a?req.cookies.get('olympus_session').value:'',{...options(),maxAge:a?maxAge:0});return r}catch{return NextResponse.json(null,{status:503,headers:{'Cache-Control':'no-store'}})}}
