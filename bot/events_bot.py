"""Synchronisation des sorties Olympus. Module additionnel au bot perco."""
import asyncio
import base64
import io
import datetime as dt
import json
import logging
import os
import urllib.error
import urllib.request
from pathlib import Path
import discord

LOG=logging.getLogger('olympus.events')
GUILD=1544664724396974101
OLD_CHANNEL=1549219214730993674
CHANNEL=1544664725940478006
ROLES={1544664724489117747,1544664724480983053}
WEB='https://olympus-boune.fr/evenements'
PREFIX='olympus-event:'
STATE=Path(__file__).resolve().parent/'event-discord-receipts.json'
ANSWERS={'yes':'Inscription enregistrée.','no':'Refus enregistré.','maybe':'Réponse enregistrée : peut-être.','wait':'Tu es en liste d’attente.','remove':'Réponse retirée.'}

class APIError(Exception):
    pass

def call(payload):
    request=urllib.request.Request(os.environ['EVENTS_BOT_URL'],data=json.dumps(payload).encode(),
        headers={'Authorization':'Bearer '+os.environ['EVENTS_BOT_KEY'],'Content-Type':'application/json'})
    try:
        with urllib.request.urlopen(request,timeout=12) as res:
            return json.load(res)
    except urllib.error.HTTPError as err:
        try:
            message=json.loads(err.read(4096)).get('error','Service indisponible.')
        except Exception:
            message='Service indisponible.'
        raise APIError(message) from None

def epoch(t):
    return int(dt.datetime.fromisoformat(t.replace('Z','+00:00')).timestamp())

def safe(value):
    return discord.utils.escape_mentions(discord.utils.escape_markdown(str(value)))

def render(e):
    marker='Olympus Manager · Événement #'+str(e['id'])
    cancelled=e['status']=='cancelled'
    closed=cancelled or epoch(e['starts_at'])<=dt.datetime.now(dt.timezone.utc).timestamp()
    title=('Annulé · ' if cancelled else '')+e['title']
    embed=discord.Embed(title=safe(title)[:256],description=safe(e['description'])[:3000] or None,
                        color=0xd27d7d if cancelled else 0xb2dfeb)
    embed.add_field(name='Date et heure',value=f"<t:{epoch(e['starts_at'])}:F> – <t:{epoch(e['ends_at'])}:t>\n<t:{epoch(e['starts_at'])}:R>",inline=False)
    participants=e['replies']
    for answer,label in [('yes','✅ Inscrits'),('no','❌ Refusés'),('maybe','❔ Incertains'),('wait','⏳ Liste d’attente')]:
        group=[r for r in participants if r['answer']==answer]
        if answer=='wait' and not group: continue
        count=f"{len(group)}/{e['capacity'] or '∞'}" if answer=='yes' else str(len(group))
        lines=[safe(r['name']) + (' · '+safe(r['class']) if r.get('class') else '') for r in group]
        # Bound entire embed, never split a name. Full lists remain available on site.
        shown=[];size=0
        for line in lines:
            if size+len(line)+1>520:break
            shown.append(line);size+=len(line)+1
        if len(shown)<len(lines):shown.append(f"… +{len(lines)-len(shown)} sur le site")
        embed.add_field(name=label+' ('+count+')',value='\n'.join(shown) or '—',inline=True)
    embed.set_footer(text=marker+' · Organisé par '+str(e['organizer'])[:80])
    view=discord.ui.View(timeout=None)
    if not closed:
        for answer,label,style in [('yes','Participer',discord.ButtonStyle.success),('no','Refuser',discord.ButtonStyle.danger),('maybe','Peut-être',discord.ButtonStyle.secondary)]:
            view.add_item(discord.ui.Button(label=label,style=style,custom_id=PREFIX+str(e['id'])+':'+answer))
    view.add_item(discord.ui.Button(label='Voir sur Olympus',url=WEB))
    # Global Discord embed cap: description is bounded so that four lists can fit.
    if len(embed)>5900:
        embed.description=(embed.description or '')[:max(0,len(embed.description or '')-(len(embed)-5900))]
    return embed,view,marker

def receipts():
    if not STATE.exists():return {}
    return json.loads(STATE.read_text(encoding='utf-8'))

def remember(state,ident,message,channel):
    state[ident]={"message_id":str(message),"channel_id":str(channel)}
    temp=STATE.with_suffix('.tmp')
    temp.write_text(json.dumps(state),encoding='utf-8')
    temp.replace(STATE)

def install(client):
    """Expose one ready hook; the existing perco worker remains unchanged."""
    task=None
    state=None
    wake=asyncio.Event()

    async def sync():
        nonlocal state
        while not client.is_closed():
            try:
                wake.clear()
                if state is None:state=receipts()
                result=await asyncio.to_thread(call,{'action':'pending'})
                for e in result.get('events',[]):
                    try:
                        ident=str(e['id']);embed,view,marker=render(e)
                        channel_id=int(e.get('discord_channel_id') or CHANNEL)
                        if channel_id not in {CHANNEL,OLD_CHANNEL}:raise RuntimeError('Salon invalide')
                        channel=client.get_channel(channel_id) or await client.fetch_channel(channel_id)
                        if getattr(getattr(channel,'guild',None),'id',None)!=GUILD:raise RuntimeError('Salon événements invalide')
                        receipt=state.get(ident)
                        remembered=(receipt.get('message_id') if str(receipt.get('channel_id'))==str(channel_id) else None) if isinstance(receipt,dict) else (receipt if channel_id==OLD_CHANNEL else None)
                        message_id=e.get('discord_message_id') or remembered
                        message=None
                        if message_id:
                            message=await channel.fetch_message(int(message_id))
                            if message.author.id!=client.user.id:raise RuntimeError('Message inconnu')
                        else:
                            # Recover from crash between send and receipt. Do not send duplicate
                            # when Discord history is unavailable.
                            async for old in channel.history(limit=100):
                                if old.author.id==client.user.id and any((x.footer.text or '').startswith(marker+' ·') for x in old.embeds):
                                    message=old;break
                        attachments=[]
                        if e.get('has_image'):
                            filename='event-image-'+str(e['image_version'])+'.webp'
                            existing=next((a for a in message.attachments if a.filename==filename),None) if message else None
                            if existing:
                                attachments=[existing]
                            else:
                                img=await asyncio.to_thread(call,{'action':'image','id':ident,'image_version':str(e['image_version'])})
                                attachments=[discord.File(io.BytesIO(base64.b64decode(img['image'],validate=True)),filename=filename)]
                            embed.set_image(url='attachment://'+filename)
                        if message is None:
                            message=await channel.send(embed=embed,view=view,allowed_mentions=discord.AllowedMentions.none(),files=attachments)
                        else:
                            await message.edit(embed=embed,view=view,allowed_mentions=discord.AllowedMentions.none(),attachments=attachments)
                        if not e.get('discord_message_id'):remember(state,ident,message.id,channel_id)
                        await asyncio.to_thread(call,{'action':'ack','id':ident,'version':str(e['version']),'message_id':str(message.id),'channel_id':str(channel_id)})
                        LOG.info('Evenement %s synchronise',ident)
                    except Exception as exc:
                        LOG.warning('Evenement %s : synchronisation differee (%s)',e.get('id'),type(exc).__name__)
                try:
                    await asyncio.wait_for(wake.wait(),timeout=5)
                except asyncio.TimeoutError:
                    pass
            except asyncio.CancelledError:raise
            except Exception as exc:
                LOG.warning('Evenements indisponibles (%s)',type(exc).__name__)
                await asyncio.sleep(30)

    @client.event
    async def on_interaction(interaction):
        if interaction.type!=discord.InteractionType.component:return
        custom=str((interaction.data or {}).get('custom_id',''))
        if not custom.startswith(PREFIX):return
        if interaction.guild_id!=GUILD or interaction.channel_id not in {CHANNEL,OLD_CHANNEL} or not interaction.message or interaction.message.author.id!=client.user.id:
            return
        if not isinstance(interaction.user,discord.Member) or not any(r.id in ROLES for r in interaction.user.roles):
            await interaction.response.send_message('Accès réservé aux membres Olympus.',ephemeral=True);return
        parts=custom.split(':')
        if len(parts)!=3 or not parts[1].isdigit() or parts[2] not in ANSWERS:return
        try:
            await interaction.response.defer(ephemeral=True,thinking=True)
            data=await asyncio.to_thread(call,{'action':'reply','id':parts[1],'message_id':str(interaction.message.id),'channel_id':str(interaction.channel_id),'user_id':str(interaction.user.id),'answer':parts[2]})
            wake.set()
            await interaction.followup.send(ANSWERS.get(data.get('answer'),'Réponse enregistrée.'),ephemeral=True)
        except APIError as exc:
            await interaction.followup.send(str(exc)[:300],ephemeral=True)
        except Exception:
            if interaction.response.is_done():await interaction.followup.send('Service temporairement indisponible, réessaie.',ephemeral=True)
    async def ready():
        nonlocal task
        if not os.environ.get('EVENTS_BOT_KEY') or not os.environ.get('EVENTS_BOT_URL'):
            LOG.warning('Module evenements non configure');return
        if task is None or task.done():task=asyncio.create_task(sync())
    return ready
