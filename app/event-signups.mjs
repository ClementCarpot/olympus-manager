// The same rule is used by the browser and both RSVP API entry points.
// Scheduled recurrent outings only open after the planned time AND Discord's acknowledgement.
export function registrationPending(event, now=Date.now()){
 if(!event.series_id)return false;
 const publish=Date.parse(event.publish_at);
 return !Number.isFinite(publish)||publish>now||!event.discord_message_id;
}
