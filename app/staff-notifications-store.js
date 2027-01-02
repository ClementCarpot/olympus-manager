import {pool} from './profiles';
import {fail} from './events-store';
import {discordId} from './membership-sync';
const validId=v=>typeof v==='string'&&/^[1-9]\d{0,18}$/.test(v)&&BigInt(v)<=9223372036854775807n;
export async function pendingStaffNotifications(){
 const rows=(await pool.query('SELECT id,kind,display_name,created_at FROM staff_notifications WHERE discord_message_id IS NULL ORDER BY id LIMIT 20')).rows;
 return {notifications:rows,staff_role_id:process.env.DISCORD_STAFF_ROLE_ID,member_role_id:process.env.DISCORD_MEMBER_ROLE_ID};
}
export async function ackStaffNotification(d){
 if(!validId(d.id)||!discordId(d.message_id)||!discordId(d.channel_id))fail('Accusé invalide.');
 const r=await pool.query('UPDATE staff_notifications SET discord_message_id=$2,discord_channel_id=$3 WHERE id=$1 AND (discord_message_id IS NULL OR (discord_message_id=$2 AND discord_channel_id=$3))',[d.id,d.message_id,d.channel_id]);
 if(!r.rowCount)fail('Accusé refusé.',409);
 return {ok:true};
}
