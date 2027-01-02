"""Synchronisation des sorties Olympus. Module additionnel au bot perco."""
import asyncio
import base64
import io
import datetime as dt
import json
import logging
import os
import re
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
CREATE_WEB=WEB+'/creer'
PANEL_MARKER='Olympus Manager · Accès création sorties'
PANEL_STATE=Path(__file__).resolve().parent/'event-creation-panel.json'
PREFIX='olympus-event:'
STATE=Path(__file__).resolve().parent/'event-discord-receipts.json'
CLASS_LABELS={'cra':'Crâ','ecaflip':'Ecaflip','eniripsa':'Eniripsa','enutrof':'Enutrof','feca':'Féca','iop':'Iop','osamodas':'Osamodas','pandawa':'Pandawa','sacrieur':'Sacrieur','sadida':'Sadida','sram':'Sram','xelor':'Xélor'}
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

def safe_description(value):
    # Markdown belongs in the description; names and titles remain escaped.
    # send/edit also use AllowedMentions.none() to suppress notifications.
    return discord.utils.escape_mentions(str(value))

def format_event_description(title, description):
    """One large event title; smaller description headings, including legacy Markdown."""
    title = safe(' '.join(str(title).split()))[:256]
    lines = safe_description(description or '').splitlines()
    in_code = False
    for i, line in enumerate(lines):
        if re.match(r'^\s{0,3}`{3,}', line):
            in_code = not in_code
        elif not in_code:
            # Discord supports headings # to ###; reserve the largest for the event.
            lines[i] = re.sub(r'^\s{0,3}#{1,3}[ \t]+(?=\S)', '### ', line)
    body = '\n'.join(lines).strip()
    return '# ' + title + ('\n\n' + body if body else '')

def render(e):
    marker='Olympus Manager · Événement #'+str(e['id'])
    cancelled=e['status']=='cancelled'
    closed=cancelled or epoch(e['starts_at'])<=dt.datetime.now(dt.timezone.utc).timestamp()
    title=('Annulé · ' if cancelled else '')+e['title']
    embed=discord.Embed(description=format_event_description(title,e['description'])[:3000],
                        color=0xd27d7d if cancelled else 0xb2dfeb)
    embed.add_field(name='Date et heure',value=f"<t:{epoch(e['starts_at'])}:F> – <t:{epoch(e['ends_at'])}:t>\n<t:{epoch(e['starts_at'])}:R>",inline=False)
    participants=e['replies']
    for answer,label in [('yes','✅ Inscrits'),('no','❌ Refusés'),('maybe','❔ Incertains'),('wait','⏳ Liste d’attente')]:
        group=[r for r in participants if r['answer']==answer]
        if answer=='wait' and not group: continue
        count=f"{len(group)}/{e['capacity'] or '∞'}" if answer=='yes' else str(len(group))
        lines=[safe(r['name']) + (' · '+safe(CLASS_LABELS.get(r.get('class'),'À définir')) if answer in ('yes','wait') else '') for r in group]
        # Bound entire embed, never split a name. Full lists remain available on site.
        shown=[];size=0
        for line in lines:
            if size+len(line)+1>520:break
            shown.append(line);size+=len(line)+1
        if len(shown)<len(lines):shown.append(f"… +{len(lines)-len(shown)} sur le site")
        embed.add_field(name=label+' ('+count+')',value='\n'.join(shown) or '—',inline=True)
    counts={}
    for r in participants:
        if r['answer']=='yes':
            label=CLASS_LABELS.get(r.get('class'),'À définir')
            counts[label]=counts.get(label,0)+1
    if counts:
        order=sorted(counts,key=lambda label:(label=='À définir',-counts[label],label))
        embed.add_field(name='Composition de l’équipe',value=' · '.join(f'{counts[label]}× {label}' for label in order),inline=False)
    series=(' · Série permanente' if e.get('series_count') is None else ' · Sortie '+str(e['series_index'])+'/'+str(e['series_count'])) if e.get('series_id') else ''
    embed.set_footer(text=marker+' · Organisé par '+str(e['organizer'])[:80]+series)
    view=discord.ui.View(timeout=None)
    if not closed:
        for answer,label,style in [('yes','Participer',discord.ButtonStyle.success),('no','Refuser',discord.ButtonStyle.danger),('maybe','Peut-être',discord.ButtonStyle.secondary),('character','Personnage',discord.ButtonStyle.primary)]:
            view.add_item(discord.ui.Button(label=label,style=style,custom_id=PREFIX+str(e['id'])+':'+answer))
    view.add_item(discord.ui.Button(label='Voir sur Olympus',url=WEB))
    # Global Discord embed cap: description is bounded so that four lists can fit.
    if len(embed)>5900:
        embed.description=(embed.description or '')[:max(0,len(embed.description or '')-(len(embed)-5900))]
    return embed,view,marker

def member_allowed(interaction):
    return (interaction.guild_id==GUILD and interaction.channel_id in {CHANNEL,OLD_CHANNEL}
            and isinstance(interaction.user,discord.Member)
            and any(r.id in ROLES for r in interaction.user.roles))

class CharacterView(discord.ui.View):
    # The ephemeral select is a short-lived view; public buttons keep their
    # stable IDs and work after restart through the existing on_interaction.
    def __init__(self,payload,mode,result,wake):
        super().__init__(timeout=180)
        self.payload=payload
        self.mode=mode
        self.characters=result.get('characters',[])
        self.wake=wake
        self.page=0
        self.busy=False
        self.selected=result.get('character_id')
        if not any(c['id']==self.selected for c in self.characters):
            self.selected=None
        self.build()

    def summary(self):
        c=next((c for c in self.characters if c['id']==self.selected),None)
        choice=safe(c['name'])+' — '+CLASS_LABELS.get(c['class'],'À définir') if c else 'À définir'
        title='Modifier ton personnage' if self.mode=='change' else 'Participer à la sortie'
        return '**'+title+'**\nPersonnage choisi : '+choice+'\nConfirme pour enregistrer. '+('Ta place est conservée.' if self.mode=='change' else 'La place est attribuée à la confirmation.')

    async def interaction_check(self,interaction):
        if str(interaction.user.id)==self.payload['user_id'] and member_allowed(interaction):
            return True
        await interaction.response.send_message('Ce menu ne t’est pas réservé.',ephemeral=True)
        return False

    def build(self):
        self.clear_items()
        start=self.page*24
        page=self.characters[start:start+24]
        opts=[discord.SelectOption(label='À définir',value='none',default=self.selected is None)]
        opts.extend(discord.SelectOption(label=c['name'][:100],description=CLASS_LABELS.get(c['class'],'À définir'),value=str(c['id']),default=c['id']==self.selected) for c in page)
        select=discord.ui.Select(placeholder='Choisir un personnage',options=opts,row=0)
        async def choose(interaction):
            if self.busy:
                await interaction.response.send_message('Enregistrement en cours.',ephemeral=True);return
            self.selected=None if select.values[0]=='none' else int(select.values[0])
            self.build()
            await interaction.response.edit_message(content=self.summary(),view=self,allowed_mentions=discord.AllowedMentions.none())
        select.callback=choose
        self.add_item(select)
        confirm=discord.ui.Button(label='Confirmer le changement' if self.mode=='change' else 'Confirmer ma participation',style=discord.ButtonStyle.success,row=1)
        async def submit(interaction):
            if self.busy:
                await interaction.response.send_message('Enregistrement en cours.',ephemeral=True);return
            self.busy=True
            try:
                await interaction.response.defer()
                data=await asyncio.to_thread(call,{**self.payload,'action':'character' if self.mode=='change' else 'reply','answer':'yes','character_id':self.selected})
                self.wake.set()
                await interaction.edit_original_response(content='Personnage modifié.' if data.get('character_changed') else ANSWERS.get(data.get('answer'),'Réponse enregistrée.'),view=None,allowed_mentions=discord.AllowedMentions.none())
                self.stop()
            except APIError as exc:
                await interaction.edit_original_response(content=safe(str(exc)[:300]),view=self,allowed_mentions=discord.AllowedMentions.none())
            except Exception:
                if interaction.response.is_done():
                    await interaction.edit_original_response(content='Service temporairement indisponible, réessaie.',view=self)
            finally:
                self.busy=False
        confirm.callback=submit
        self.add_item(confirm)
        if len(self.characters)>24:
            for delta,label,disabled in [(-1,'Précédent',self.page==0),(1,'Suivant',start+24>=len(self.characters))]:
                button=discord.ui.Button(label=label,style=discord.ButtonStyle.secondary,disabled=disabled,row=1)
                async def navigate(interaction,step=delta):
                    if self.busy:
                        await interaction.response.send_message('Enregistrement en cours.',ephemeral=True);return
                    self.page+=step
                    self.build()
                    await interaction.response.edit_message(content=self.summary(),view=self,allowed_mentions=discord.AllowedMentions.none())
                button.callback=navigate
                self.add_item(button)

def is_creation_panel(message,client):
    return message.author.id==client.user.id and any(
        getattr(embed.footer,'text',None)==PANEL_MARKER for embed in message.embeds)

async def ensure_creation_panel(client):
    # A separate receipt keeps event history and the permanent panel independent.
    # A failure to read history is not permission to send a duplicate.
    channel=client.get_channel(CHANNEL) or await client.fetch_channel(CHANNEL)
    if getattr(getattr(channel,'guild',None),'id',None)!=GUILD:
        raise RuntimeError('Salon événements invalide')
    message=None
    if PANEL_STATE.exists():
        receipt=json.loads(PANEL_STATE.read_text(encoding='utf-8'))
        if str(receipt.get('channel_id'))!=str(CHANNEL):
            raise RuntimeError('Salon du panneau invalide')
        try:
            message=await channel.fetch_message(int(receipt['message_id']))
        except discord.NotFound:
            pass
        if message is not None and not is_creation_panel(message,client):
            raise RuntimeError('Message panneau inconnu')
    if message is None:
        async for old in channel.history(limit=200):
            if is_creation_panel(old,client):
                message=old
                break
    if message is None:
        embed=discord.Embed(title='📅 Organiser une sortie',
            description='Envie d’organiser un donjon, une session de farm ou un tournoi PvP ?\n\n'
            'Crée ton événement sur Olympus Manager. Il sera publié automatiquement dans ce salon.',
            color=0xb2dfeb)
        embed.set_footer(text=PANEL_MARKER)
        view=discord.ui.View(timeout=None)
        view.add_item(discord.ui.Button(label='Créer un événement',url=CREATE_WEB))
        message=await channel.send(embed=embed,view=view,allowed_mentions=discord.AllowedMentions.none())
    temp=PANEL_STATE.with_suffix('.tmp')
    temp.write_text(json.dumps({'channel_id':str(CHANNEL),'message_id':str(message.id)}),encoding='utf-8')
    temp.replace(PANEL_STATE)
    LOG.info('Panneau création événements : https://discord.com/channels/%s/%s/%s',GUILD,CHANNEL,message.id)
    if not message.pinned:
        try:
            await message.pin(reason='Accès permanent à la création des sorties Olympus')
        except discord.HTTPException:
            LOG.warning('Panneau envoyé : épingle-le manuellement dans sorties-guilde.')
    return message

async def creation_panel_task(client):
    try:
        await ensure_creation_panel(client)
    except Exception as exc:
        LOG.warning('Panneau création indisponible (%s). Nouvelle tentative au redémarrage.',type(exc).__name__)

def receipts():
    if not STATE.exists():return {}
    return json.loads(STATE.read_text(encoding='utf-8'))

def remember(state,ident,message,channel):
    state[ident]={"message_id":str(message),"channel_id":str(channel)}
    temp=STATE.with_suffix('.tmp')
    temp.write_text(json.dumps(state),encoding='utf-8')
    temp.replace(STATE)

def discord_member_payload(member):
    return {'id':str(member.id),'name':member.global_name or member.name,
            'username':member.name,'guild_name':member.display_name,
            'roles':[str(r.id) for r in member.roles if r.id in ROLES]}

async def roster_worker(client):
    if not client.intents.members:
        LOG.warning('Liste Discord inactive : Server Members Intent non activé dans le bot.')
        return
    while not client.is_closed():
        try:
            guild=client.get_guild(GUILD)
            if guild is None or guild.unavailable:
                await asyncio.sleep(30)
                continue
            batch=[];count=0
            async for member in guild.fetch_members(limit=None):
                if member.bot or not any(r.id in ROLES for r in member.roles):continue
                payload=discord_member_payload(member)
                if batch and (len(batch)==8 or len(json.dumps({'action':'roster-batch','members':batch+[payload]}).encode())>3500):
                    await asyncio.to_thread(call,{'action':'roster-batch','members':batch})
                    batch=[]
                batch.append(payload);count+=1
            if batch:await asyncio.to_thread(call,{'action':'roster-batch','members':batch})
            LOG.info('Liste Discord synchronisée : %s comptes éligibles',count)
            await asyncio.sleep(300)
        except asyncio.CancelledError:raise
        except Exception as exc:
            LOG.warning('Liste Discord différée (%s). Vérifier Server Members Intent.',type(exc).__name__)
            await asyncio.sleep(60)

async def check_membership(guild,user_id):
    # Only an explicit Unknown Member response proves a departure.
    try:
        member=await guild.fetch_member(int(user_id))
    except discord.NotFound as exc:
        if exc.code!=10007:raise
        return 'left'
    return 'present' if any(r.id in ROLES for r in member.roles) else 'unqualified'

async def membership_worker(client,wake):
    while not client.is_closed():
        try:
            guild=client.get_guild(GUILD)
            if guild is None or guild.unavailable:
                await asyncio.sleep(30)
                continue
            result=await asyncio.to_thread(call,{'action':'membership-due'})
            if result.get('members'):LOG.info('Verification Discord : %s profil(s)',len(result['members']))
            for candidate in result.get('members',[]):
                user_id=candidate['id']
                try:
                    status=await check_membership(guild,user_id)
                    change=await asyncio.to_thread(call,{'action':'membership-record','user_id':user_id,'status':status,'version':candidate['version']})
                    if any(change.get(k) for k in ('left','returned','archived','restored','removed')):
                        LOG.info('Synchronisation membre %s : %s (archives=%s, retours=%s, inscriptions retirees=%s)',user_id,status,change.get('archived',0),change.get('restored',0),change.get('removed',0))
                        wake.set()
                except asyncio.CancelledError:raise
                except Exception as exc:
                    LOG.warning('Verification Discord differee (%s)',type(exc).__name__)
            await asyncio.sleep(30)
        except asyncio.CancelledError:raise
        except Exception as exc:
            LOG.warning('Synchronisation membres indisponible (%s)',type(exc).__name__)
            await asyncio.sleep(60)

STAFF_STATE=Path(__file__).resolve().parent/'staff-notification-receipts.json'
STAFF_MARKER='olympus-staff-notification:'
STAFF_ALERTS={
    'first_login':('Nouveau profil','Première connexion au site.',0x8ac9df),
    'departure':('Départ Discord','Le membre a quitté le serveur.',0xd66a76),
    'return':('Retour Discord','Le compte est de nouveau autorisé.',0x63bc97),
}

def validate_staff_channel(channel,guild,staff_role_id,member_role_id):
    if not isinstance(channel,discord.TextChannel) or channel.guild.id!=guild.id:
        raise RuntimeError('Salon Staff invalide')
    staff=guild.get_role(int(staff_role_id))
    member=guild.get_role(int(member_role_id))
    me=guild.me
    if not staff or not member or staff==member or not me:
        raise RuntimeError('Roles Staff invalides')
    if channel.permissions_for(guild.default_role).view_channel or channel.permissions_for(member).view_channel:
        raise RuntimeError('Salon Staff accessible aux membres')
    if not channel.permissions_for(staff).view_channel:
        raise RuntimeError('Salon Staff inaccessible au Staff')
    permissions=channel.permissions_for(me)
    if not all(getattr(permissions,p,False) for p in ('view_channel','send_messages','read_message_history','embed_links')):
        raise RuntimeError('Permissions bot insuffisantes')
    # Fail closed on additional explicit grants, including members and roles.
    allowed={staff.id,me.id}
    allowed.update(r.id for r in me.roles if r!=guild.default_role and r.is_bot_managed())
    for target,overwrite in channel.overwrites.items():
        if overwrite.view_channel is True and target.id not in allowed:
            if not isinstance(target,discord.Role) or not target.permissions.administrator:
                raise RuntimeError('Salon Staff : autre droit de lecture')
    # Other roles may grant view by default when @everyone is denied at channel level;
    # check every non-admin role independently, not only the ordinary member role.
    for role in guild.roles:
        if role.id in allowed or role.permissions.administrator:continue
        if channel.permissions_for(role).view_channel:
            raise RuntimeError('Salon Staff accessible à un autre role')

def save_staff_receipts(state):
    tmp=STAFF_STATE.with_suffix('.tmp')
    tmp.write_text(json.dumps(state),encoding='utf-8')
    tmp.replace(STAFF_STATE)

async def send_staff_alerts_once(client,channel_id):
    result=await asyncio.to_thread(call,{'action':'staff-notifications-pending'})
    if not result.get('notifications'):return
    guild=client.get_guild(GUILD)
    if guild is None or guild.unavailable:return
    # Fresh permission state: fetch channel each time, never reuse the events channel.
    channel=await client.fetch_channel(channel_id)
    validate_staff_channel(channel,guild,result.get('staff_role_id'),result.get('member_role_id'))
    state=json.loads(STAFF_STATE.read_text(encoding='utf-8')) if STAFF_STATE.exists() else {}
    for item in result['notifications']:
        ident=str(item['id'])
        marker=STAFF_MARKER+ident
        cached=state.get(ident)
        if cached and cached['channel_id']!=str(channel_id):
            raise RuntimeError('Un ancien accusé concerne un autre salon')
        if not cached:
            found=None
            async for message in channel.history(limit=200):
                if message.author.id==client.user.id and any(e.footer.text==marker for e in message.embeds):
                    found=message
                    break
            if found is None:
                title,description,color=STAFF_ALERTS[item['kind']]
                embed=discord.Embed(title=title,description=safe(item['display_name'])+'\n'+description,color=color,timestamp=dt.datetime.fromisoformat(item['created_at'].replace('Z','+00:00')))
                embed.set_footer(text=marker)
                found=await channel.send(embed=embed,allowed_mentions=discord.AllowedMentions.none())
            cached={'message_id':str(found.id),'channel_id':str(channel_id)}
            state[ident]=cached
            save_staff_receipts(state)
        await asyncio.to_thread(call,{'action':'staff-notifications-ack','id':ident,**cached})
        state.pop(ident,None)
        save_staff_receipts(state)

async def staff_alert_worker(client):
    raw=os.environ.get('STAFF_ALERT_CHANNEL_ID','').strip()
    if not raw:return
    if not raw.isdigit() or not 17<=len(raw)<=20:
        LOG.warning('STAFF_ALERT_CHANNEL_ID invalide ; alertes Discord désactivées.')
        return
    while not client.is_closed():
        try:
            await send_staff_alerts_once(client,int(raw))
            await asyncio.sleep(30)
        except asyncio.CancelledError:raise
        except Exception as exc:
            LOG.warning('Alertes Staff différées (%s) : vérifier salon privé et permissions.',type(exc).__name__)
            await asyncio.sleep(60)

def install(client):
    """Expose one ready hook; the existing perco worker remains unchanged."""
    task=None
    panel_task=None
    membership_task=None
    staff_alert_task=None
    roster_task=None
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
        if not member_allowed(interaction):
            await interaction.response.send_message('Accès réservé aux membres Olympus.',ephemeral=True);return
        parts=custom.split(':')
        if len(parts)!=3 or not parts[1].isdigit() or parts[2] not in {*ANSWERS,'character'}:return
        try:
            await interaction.response.defer(ephemeral=True,thinking=True)
            payload={'id':parts[1],'message_id':str(interaction.message.id),'channel_id':str(interaction.channel_id),'user_id':str(interaction.user.id),'discord_member':discord_member_payload(interaction.user)}
            if parts[2] in ('yes','character'):
                mode='change' if parts[2]=='character' else 'join'
                result=await asyncio.to_thread(call,{**payload,'action':'characters','mode':mode})
                # Clicking Participer again must never requeue an existing participant.
                if result.get('answer') in ('yes','wait'):mode='change'
                view=CharacterView(payload,mode,result,wake)
                await interaction.followup.send(view.summary(),view=view,ephemeral=True,allowed_mentions=discord.AllowedMentions.none())
                return
            data=await asyncio.to_thread(call,{**payload,'action':'reply','answer':parts[2]})
            wake.set()
            await interaction.followup.send(ANSWERS.get(data.get('answer'),'Réponse enregistrée.'),ephemeral=True)
        except APIError as exc:
            await interaction.followup.send(str(exc)[:300],ephemeral=True)
        except Exception:
            if interaction.response.is_done():await interaction.followup.send('Service temporairement indisponible, réessaie.',ephemeral=True)
    async def ready():
        nonlocal task,panel_task,membership_task,staff_alert_task,roster_task
        if not os.environ.get('EVENTS_BOT_KEY') or not os.environ.get('EVENTS_BOT_URL'):
            LOG.warning('Module evenements non configure');return
        if task is None or task.done():task=asyncio.create_task(sync())
        if panel_task is None:panel_task=asyncio.create_task(creation_panel_task(client))
        if membership_task is None or membership_task.done():membership_task=asyncio.create_task(membership_worker(client,wake))
        if os.environ.get("STAFF_ALERT_CHANNEL_ID") and (staff_alert_task is None or staff_alert_task.done()):staff_alert_task=asyncio.create_task(staff_alert_worker(client))
        if roster_task is None or roster_task.done():roster_task=asyncio.create_task(roster_worker(client))
    return ready
