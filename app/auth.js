import {createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
export const random=()=>randomBytes(32).toString('hex');
export function sign(value){const body=Buffer.from(JSON.stringify(value)).toString('base64url');return body+'.'+createHmac('sha256',process.env.AUTH_SECRET).update(body).digest('base64url')}
export function verify(value){try{const [body,sig,extra]=value.split('.');if(extra!==undefined)return null;const expected=createHmac('sha256',process.env.AUTH_SECRET).update(body).digest();const actual=Buffer.from(sig,'base64url');if(actual.length!==expected.length||!timingSafeEqual(actual,expected))return null;const data=JSON.parse(Buffer.from(body,'base64url'));return data.exp>Date.now()?data:null}catch{return null}}
export const options=()=>({httpOnly:true,sameSite:'lax',secure:new URL(process.env.AUTH_URL).protocol==='https:',path:'/'});
export const base=()=>process.env.AUTH_URL.replace(/\/$/,'');
export const callback=()=>base()+'/api/auth/callback/discord';
export function session(req){const s=verify(req.cookies.get('olympus_session')?.value);return s?.kind==='session'&&['staff','member'].includes(s.role)?s:null}
