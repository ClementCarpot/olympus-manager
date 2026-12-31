import {safePath} from '../../../navigation';
import {NextResponse} from 'next/server';
import {random,sign,options,callback} from '../../../auth';
export const dynamic='force-dynamic';
export async function GET(req){const state=random();const url=new URL('https://discord.com/oauth2/authorize');url.search=new URLSearchParams({client_id:process.env.DISCORD_CLIENT_ID,response_type:'code',redirect_uri:callback(),scope:'identify guilds.members.read',state}).toString();const r=NextResponse.redirect(url);r.cookies.set('olympus_state',sign({kind:'state',state,returnTo:safePath(req.nextUrl.searchParams.get('returnTo')),exp:Date.now()+600000}),{...options(),maxAge:600});return r}
