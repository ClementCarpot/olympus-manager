import {NextResponse} from 'next/server';
import {base,options} from '../../../auth';
export async function POST(req){if(req.headers.get('origin')!==base())return new Response(null,{status:403});const r=NextResponse.redirect(base(),303);r.cookies.set('olympus_session','',{...options(),maxAge:0});return r}
