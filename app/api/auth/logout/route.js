import {NextResponse} from 'next/server';
import {base,options,revoke} from '../../../auth';
export async function POST(req){if(req.headers.get('origin')!==base())return new Response(null,{status:403});try{await revoke(req.cookies.get('olympus_session')?.value)}catch{return new Response('Déconnexion indisponible, réessaie.',{status:503})}const r=NextResponse.redirect(base(),303);r.cookies.set('olympus_session','',{...options(),maxAge:0});return r}
