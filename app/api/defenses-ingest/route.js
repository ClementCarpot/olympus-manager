import {timingSafeEqual,createHash} from 'node:crypto';
import {pool} from '../../profiles';
import {cleanRecord} from '../../defense-import';
import {validMonth} from '../../defense-rules.mjs';
export const dynamic='force-dynamic';
const json=(v,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'no-store'}});
export async function POST(req){
 const key=process.env.DEFENSE_INGEST_KEY;
 const supplied=req.headers.get('authorization')||'';
 const expected='Bearer '+key;
 if(!key||key.length<64||Buffer.byteLength(supplied)!==Buffer.byteLength(expected)||!timingSafeEqual(Buffer.from(supplied),Buffer.from(expected)))return json({error:'Forbidden'},403);
 let db;
 try{
 const reader=req.body.getReader();let size=0;const chunks=[];
 while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>15000000){await reader.cancel();return json({error:'Too large'},413)}chunks.push(Buffer.from(value));}
 const d=JSON.parse(Buffer.concat(chunks).toString('utf8'));const r=cleanRecord(d.record);const m=d.metadata;
 if(!m||!/^\d{17,20}$/.test(m.attachment_id)||!/^\d{17,20}$/.test(m.message_id)||!/^\d{17,20}$/.test(m.author_id)||m.guild_id!==process.env.DISCORD_GUILD_ID||m.channel_id!=='1545849029160865792')return json({error:'Invalid metadata'},400);
 const date=new Date(m.created_at);if(!Number.isFinite(date.getTime())||date.getTime()>Date.now()+60000)return json({error:'Invalid date'},400);
 const month=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit'}).format(date);if(!validMonth(month))return json({error:'Invalid month'},400);
 const image=Buffer.from(d.image,'base64');if(!image.length||image.length>10485760||createHash('sha256').update(image).digest('hex')!==r.sha256)return json({error:'Invalid image'},400);
 const mime=image.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))?'image/png':image[0]===255&&image[1]===216?'image/jpeg':image.toString('ascii',0,4)==='RIFF'&&image.toString('ascii',8,12)==='WEBP'?'image/webp':null;if(!mime)return json({error:'Invalid format'},400);
 r.filename=String(m.filename||r.filename).slice(0,255);r.discord_url=`https://discord.com/channels/${m.guild_id}/${m.channel_id}/${m.message_id}`;r.attachment_id=m.attachment_id;r.submitted_at=date.toISOString();
 db=await pool.connect();await db.query('BEGIN');await db.query('SELECT pg_advisory_xact_lock(14001)');
 const existing=await db.query('SELECT id FROM defense_fights WHERE sha256=$1',[r.sha256]);if(existing.rowCount){await db.query('COMMIT');return json({duplicate:true,id:existing.rows[0].id});}
 await db.query('INSERT INTO defense_months(month) VALUES($1) ON CONFLICT DO NOTHING',[month]);const locked=await db.query('SELECT published_at FROM defense_months WHERE month=$1 FOR UPDATE',[month]);if(locked.rows[0].published_at){await db.query('ROLLBACK');return json({error:'Published month'},409);}
 const q=await db.query('INSERT INTO defense_fights(month,sha256,phash,source,created_by,image,image_mime) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id',[month,r.sha256,r.phash,JSON.stringify(r),m.author_id,image,mime]);await db.query('COMMIT');return json({id:q.rows[0].id});
 }catch(e){if(db)await db.query('ROLLBACK').catch(()=>{});return json({error:e.status?'Invalid report':'Import failed'},e.status||500)}finally{db?.release()}
}
