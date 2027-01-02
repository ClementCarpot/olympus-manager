"""Olympus V0.15 alpha 1: durable local queue, no points or site writes."""
import asyncio
import base64
import urllib.request
import time
import json
import logging
import os
import sqlite3
import sys
from pathlib import Path

import discord
from PIL import Image

BASE = Path(__file__).resolve().parent
STATE = BASE / 'discord-queue'
MAX_BYTES = 10 * 1024 * 1024
MAX_PIXELS = 8_000_000
SUFFIXES = {'.png', '.jpg', '.jpeg', '.webp'}
logging.basicConfig(level=logging.INFO, format='%(asctime)s %(levelname)s %(message)s')
log = logging.getLogger('olympus')


def atomic_json(path, data):
    tmp = path.with_suffix('.tmp')
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding='utf-8')
    tmp.replace(path)


def validate_image(path):
    with Image.open(path) as im:
        if im.format not in {'PNG', 'JPEG', 'WEBP'} or im.width * im.height > MAX_PIXELS or getattr(im, 'n_frames', 1) != 1:
            raise ValueError('Format ou dimensions non autorises')
        im.verify()


def main():
    os.umask(0o077)
    for line in (BASE / '.env').read_text().splitlines():
        if line.strip() and not line.lstrip().startswith('#'):
            k, v = line.split('=', 1)
            os.environ[k.strip()] = v.strip()
    guild = int(os.environ['DISCORD_GUILD_ID'])
    channel = int(os.environ['DISCORD_CHANNEL_ID'])
    STATE.mkdir(mode=0o700, exist_ok=True)
    db = sqlite3.connect(STATE / 'queue.sqlite3')
    db.row_factory = sqlite3.Row
    db.execute('PRAGMA journal_mode=WAL')
    db.execute('CREATE TABLE IF NOT EXISTS jobs (id TEXT PRIMARY KEY, message_id TEXT NOT NULL, metadata TEXT NOT NULL, status TEXT NOT NULL, error TEXT)')
    db.execute("UPDATE jobs SET status='pending' WHERE status='running'")
    db.commit()
    intents = discord.Intents.default()
    intents.members = True
    intents.message_content = True
    client = discord.Client(intents=intents)
    from events_bot import install
    events_ready = install(client)
    worker_task = None
    sender_task = None
    db.execute('CREATE TABLE IF NOT EXISTS deliveries (id TEXT PRIMARY KEY, delivered INTEGER NOT NULL DEFAULT 0, next_attempt REAL NOT NULL DEFAULT 0, error TEXT)')
    db.commit()

    def send(meta, record, image):
        payload = json.dumps({'metadata': meta, 'record': record, 'image': base64.b64encode(image.read_bytes()).decode('ascii')}).encode()
        req = urllib.request.Request(os.environ['DEFENSE_INGEST_URL'], data=payload, headers={'Authorization': 'Bearer '+os.environ['DEFENSE_INGEST_KEY'], 'Content-Type':'application/json'})
        with urllib.request.urlopen(req, timeout=45) as response:
            return json.load(response)

    async def sender():
        while not client.is_closed():
            db.execute("INSERT OR IGNORE INTO deliveries(id) SELECT id FROM jobs WHERE status='analyzed'")
            db.commit()
            job = db.execute("SELECT jobs.* FROM jobs JOIN deliveries USING(id) WHERE delivered=0 AND next_attempt<=? ORDER BY jobs.rowid LIMIT 1", (time.time(),)).fetchone()
            if not job:
                await asyncio.sleep(3)
                continue
            ident = job['id']
            try:
                meta = json.loads(job['metadata'])
                folder = STATE / ident
                record = json.loads((folder/'report.json').read_text())['records'][0]
                record = {k:record[k] for k in ('filename','sha256','phash','analysis')}
                record['analysis'] = {k:record['analysis'][k] for k in ('status','warnings','primary_result')}
                result = await asyncio.to_thread(send, meta, record, folder/('original'+meta['suffix']))
                if not result.get('id'): raise ValueError('Missing receipt')
                db.execute('UPDATE deliveries SET delivered=1,error=NULL WHERE id=?',(ident,))
                log.info('Capture %s : transmise au site',ident)
            except Exception as exc:
                db.execute('UPDATE deliveries SET next_attempt=?,error=? WHERE id=?',(time.time()+60,type(exc).__name__+': '+str(exc)[:200],ident))
                log.warning('Capture %s : transmission differee (%s)',ident,type(exc).__name__)
            db.commit()


    async def worker():
        await client.wait_until_ready()
        while not client.is_closed():
            job = db.execute("SELECT * FROM jobs WHERE status='pending' ORDER BY rowid LIMIT 1").fetchone()
            if not job:
                await asyncio.sleep(2)
                continue
            ident = job['id']
            meta = json.loads(job['metadata'])
            folder = STATE / ident
            folder.mkdir(exist_ok=True)
            image = folder / ('original' + meta['suffix'])
            report = folder / 'report.json'
            db.execute("UPDATE jobs SET status='running' WHERE id=?", (ident,)); db.commit()
            try:
                if not image.exists():
                    ch = client.get_channel(channel) or await client.fetch_channel(channel)
                    msg = await ch.fetch_message(int(job['message_id']))
                    att = next((a for a in msg.attachments if str(a.id) == ident), None)
                    if att is None or att.size > MAX_BYTES:
                        raise ValueError('Piece jointe absente ou trop volumineuse')
                    tmp = folder / 'download.tmp'
                    await asyncio.wait_for(att.save(tmp), timeout=60)
                    if tmp.stat().st_size > MAX_BYTES:
                        raise ValueError('Image trop volumineuse')
                    await asyncio.to_thread(validate_image, tmp)
                    tmp.replace(image)
                await asyncio.to_thread(validate_image, image)
                if not report.exists():
                    tmp_report = folder / 'report.tmp.json'
                    proc = await asyncio.create_subprocess_exec(sys.executable, str(BASE / 'engine.py'), str(image), '--output', str(tmp_report), stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.DEVNULL)
                    try:
                        code = await asyncio.wait_for(proc.wait(), timeout=300)
                    except (asyncio.TimeoutError, asyncio.CancelledError):
                        proc.kill(); await proc.wait(); raise
                    if code != 0:
                        raise ValueError('Echec moteur OCR')
                    data = json.loads(tmp_report.read_text())
                    if data['errors'] or len(data['records']) != 1:
                        raise ValueError('Rapport OCR invalide')
                    tmp_report.replace(report)
                data = json.loads(report.read_text())
                sha = data['records'][0]['sha256']
                duplicate = None
                for other in db.execute("SELECT id FROM jobs WHERE status='analyzed'"):
                    old = json.loads((STATE / other['id'] / 'report.json').read_text())
                    if old['records'][0]['sha256'] == sha:
                        duplicate = other['id']; break
                atomic_json(folder / 'metadata.json', {**meta, 'exact_duplicate_of': duplicate})
                status = 'duplicate' if duplicate else 'analyzed'
                db.execute('UPDATE jobs SET status=?,error=NULL WHERE id=?', (status, ident)); db.commit()
                log.info('Capture %s : %s', ident, status)
            except Exception as exc:
                db.execute("UPDATE jobs SET status='failed',error=? WHERE id=?", (type(exc).__name__ + ': ' + str(exc)[:300], ident)); db.commit()
                log.warning('Capture %s : echec (%s)', ident, type(exc).__name__)

    @client.event
    async def on_ready():
        nonlocal worker_task, sender_task
        log.info('Bot connecte : %s', client.user)
        await events_ready()
        if worker_task is None or worker_task.done():
            worker_task = asyncio.create_task(worker())
        if sender_task is None or sender_task.done():
            sender_task = asyncio.create_task(sender())

    @client.event
    async def on_message(message):
        if message.author.bot or not message.guild or message.guild.id != guild or message.channel.id != channel:
            return
        accepted = False
        for att in message.attachments:
            suffix = Path(att.filename).suffix.lower()
            if suffix not in SUFFIXES or not 0 < att.size <= MAX_BYTES:
                continue
            meta = {'attachment_id': str(att.id), 'message_id': str(message.id), 'author_id': str(message.author.id), 'guild_id': str(guild), 'channel_id': str(channel), 'message_url': message.jump_url, 'created_at': message.created_at.isoformat(), 'filename': att.filename, 'suffix': suffix}
            db.execute('INSERT OR IGNORE INTO jobs VALUES (?,?,?,?,NULL)', (str(att.id), str(message.id), json.dumps(meta), 'pending'))
            db.commit()
            accepted = True
        if accepted:
            try:
                await message.add_reaction('👀')
            except discord.HTTPException:
                log.warning('Reaction impossible')

    client.run(os.environ['DISCORD_BOT_TOKEN'])


if __name__ == '__main__':
    main()
