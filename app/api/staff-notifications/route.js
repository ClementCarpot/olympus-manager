import {session,base} from '../../auth';
import {pool} from '../../profiles';
import {json,errorResponse} from '../../events-store';
export const dynamic='force-dynamic';
const validId=v=>typeof v==='string'&&/^[1-9]\d{0,18}$/.test(v)&&BigInt(v)<=9223372036854775807n;
export async function GET(req){
 try{
  const s=await session(req);if(!s||s.role!=='staff')return json({error:'Accès refusé'},403);
  const before=new URL(req.url).searchParams.get('before');
  if(before!==null&&!validId(before))return json({error:'Page invalide'},400);
  const [items,unread,defenses,pending]=await Promise.all([
   pool.query('SELECT n.id,n.kind,n.display_name,n.created_at,(r.notification_id IS NOT NULL) AS read FROM staff_notifications n LEFT JOIN staff_notification_reads r ON r.notification_id=n.id AND r.staff_id=$1 WHERE r.dismissed_at IS NULL AND ($2::bigint IS NULL OR n.id<$2::bigint) ORDER BY n.id DESC LIMIT 31',[s.id,before]),
   pool.query('SELECT count(*)::int AS count FROM staff_notifications n WHERE NOT EXISTS(SELECT 1 FROM staff_notification_reads r WHERE r.staff_id=$1 AND r.notification_id=n.id)',[s.id]),
   pool.query("SELECT count(*)::int AS count FROM defense_fights WHERE status='pending'"),
   pool.query('SELECT count(*)::int AS count FROM users u WHERE u.discord_left_at IS NULL AND NOT EXISTS(SELECT 1 FROM members m WHERE m.discord_id=u.discord_id)')
  ]);
  return json({items:items.rows.slice(0,30),more:items.rows.length>30,unread:unread.rows[0].count,defenses:defenses.rows[0].count,pending:pending.rows[0].count});
 }catch(e){return errorResponse(e)}
}
export async function POST(req){
 try{
  const s=await session(req);if(!s||s.role!=='staff'||req.headers.get('origin')!==base())return json({error:'Accès refusé'},403);
  if(req.headers.get('content-type')?.split(';')[0]!=='application/json')return json({error:'Format invalide'},415);
  const d=await req.json();if(!d||!['read','dismiss'].includes(d.action))return json({error:'Action invalide'},400);
  if(d.action==='dismiss'){
   if(!validId(d.id))return json({error:'Identifiant invalide'},400);
   const r=await pool.query('INSERT INTO staff_notification_reads(staff_id,notification_id,dismissed_at) SELECT $1,id,now() FROM staff_notifications WHERE id=$2::bigint ON CONFLICT(staff_id,notification_id) DO UPDATE SET dismissed_at=COALESCE(staff_notification_reads.dismissed_at,excluded.dismissed_at)',[s.id,d.id]);
   if(!r.rowCount)return json({error:'Notification introuvable'},404);
   return json({ok:true});
  }
  // Mark the displayed snapshot and older notifications only, so newly arrived items remain unread.
  if(!validId(d.through))return json({error:'Identifiant invalide'},400);
  await pool.query('INSERT INTO staff_notification_reads(staff_id,notification_id) SELECT $1,id FROM staff_notifications WHERE id<=$2::bigint ON CONFLICT DO NOTHING',[s.id,d.through]);
  return json({ok:true});
 }catch(e){return errorResponse(e)}
}
