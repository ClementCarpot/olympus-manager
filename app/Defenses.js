'use client';
import {useEffect,useRef,useState} from 'react';
import {currentMonth,points} from './defense-rules.mjs';
import './defenses.css';

const split=s=>(Array.isArray(s)?s:s.split(/[,\n]/)).map(x=>x.trim()).filter(Boolean);
const initialPlayers=names=>Array.isArray(names)&&names.length?[...names]:[''];
const asList=v=>Array.isArray(v)?v:[];
function inferGuild(defenders,characters){
  const names=split(defenders);
  const known=names.map(n=>asList(characters).find(c=>c.name.trim().toLowerCase()===n.toLowerCase())).filter(Boolean);
  const guilds=[...new Set(known.map(c=>c.guild).filter(g=>['Olympus','Olympus Academy'].includes(g)))];
  return {guild:guilds.length===1?guilds[0]:'',conflict:guilds.length>1,matched:known.filter(c=>guilds.includes(c.guild)).length,total:names.length};
}
const outcomeLabel={victory:'Victoire',defeat:'Défaite',unknown:'Résultat indéterminé'};
const statusLabel={pending:'À valider',approved:'Validée',rejected:'Rejetée'};
const monthLabel=m=>m?new Intl.DateTimeFormat('fr-FR',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(m+'-01T00:00:00Z')).replace(/^./,x=>x.toUpperCase()):'';
const dateLabel=d=>d?new Intl.DateTimeFormat('fr-FR',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Paris'}).format(new Date(d)):'';
export const formatDuration=s=>s==null||s===''||!Number.isInteger(Number(s))||Number(s)<0?'Durée inconnue':Math.floor(Number(s)/60)+' min '+String(Number(s)%60).padStart(2,'0')+' s';
const levelWarning=w=>/niveau\s+incoh[ée]rent/i.test(w);
function warningLabel(w){
  const normalized=w.toLowerCase();
  if(normalized.includes('participants divergents'))return normalized.includes('winners')?'Liste des gagnants à vérifier':normalized.includes('losers')?'Liste des perdants à vérifier':'Liste des participants à vérifier';
  if(normalized.includes('duration_seconds')||normalized.includes('duree')||normalized.includes('durée'))return 'Durée du combat à vérifier';
  if(normalized.includes('turns')||normalized.includes('tours'))return 'Nombre de tours à vérifier';
  if(normalized.includes('outcome'))return 'Résultat du combat à vérifier';
  if(normalized.includes('percepteur'))return 'Identification du percepteur à vérifier';
  if(normalized.includes('defenseur'))return 'Liste des défenseurs à vérifier';
  if(normalized.includes('attaquant'))return 'Liste des attaquants à vérifier';
  if(normalized.includes('pseudo'))return 'Pseudos à vérifier';
  if(normalized.includes('section'))return 'Liste des participants incomplète';
  if(normalized.includes('variante'))return 'Lecture de la capture incomplète';
  return 'Informations de la capture à vérifier';
}
function getFight(f){
  const approved=f.status==='approved'&&Array.isArray(f.result?.players);
  const r=approved?f.result:f.source;
  const defenders=asList(r.defenders),attackers=asList(r.attackers);
  const known=r.outcome==='victory'||r.outcome==='defeat';
  // Prefer confirmed/identified human teams, not the NPC. If identification
  // failed, retain the two raw lists for manual review.
  const haveTeams=known&&defenders.length>0&&attackers.length>0;
  const winners=haveTeams?(r.outcome==='victory'?defenders:attackers):asList(f.source.winners);
  const losers=haveTeams?(r.outcome==='victory'?attackers:defenders):asList(f.source.losers);
  const warnings=[...new Set(asList(f.source.warnings).filter(w=>typeof w==='string'&&!levelWarning(w)).map(warningLabel))];
  if(!known&&!warnings.length)warnings.push('Résultat du combat à vérifier');
  return {...r,defenders,attackers,winners,losers,warnings,haveTeams};
}
function Team({title,subtitle,names,tone}){
  return <div className={'perco-team '+tone}><div className="perco-team-head"><strong>{title}</strong><span>{names.length}</span></div>{subtitle&&<small>{subtitle}</small>}<div className="perco-names">{names.length?names.map((n,i)=><span key={n+i}>{n}</span>):<small>Non renseigné</small>}</div></div>;
}
function FightCard({f,published,busy,open,editing,children}){
  const r=getFight(f);
  return <article className={'perco-fight '+(editing?'perco-editing':'')}>
    <div className="perco-fight-head"><div className="perco-meta">
      <span className={'perco-outcome '+(r.outcome||'unknown')}>{outcomeLabel[r.outcome]||outcomeLabel.unknown}</span>
      <span className="perco-duration">{formatDuration(r.duration)}</span>
      {r.haveTeams&&<span className="perco-versus">{r.defenders.length} défenseur{r.defenders.length>1?'s':''} · {r.attackers.length} attaquant{r.attackers.length>1?'s':''}</span>}
    </div><span className={'perco-status '+f.status}>{statusLabel[f.status]||'À vérifier'}</span></div>
    <div className="perco-reference"><small>Défense n°{f.id}{f.created_at?' · Reçue le '+dateLabel(f.created_at):''}</small>{r.guild&&<small>{r.guild}</small>}{f.status==='approved'&&f.result?.players?.length>0&&<strong className="perco-points">+{f.result.players[0].points} pt / joueur</strong>}</div>
    <div className={'perco-fight-body '+(!f.has_image?'no-image':'')}>
      {f.has_image&&<div className="perco-screenshot"><a href={'/api/defenses-image?id='+f.id} target="_blank" rel="noreferrer" title="Agrandir la capture"><img alt={'Capture de la défense n°'+f.id} src={'/api/defenses-image?id='+f.id} loading="lazy"/><span>Agrandir la capture ↗</span></a></div>}
      <div className="perco-fight-info">
        <div className="perco-teams">
          <Team title="Gagnants" subtitle={r.haveTeams?(r.outcome==='victory'?'Défenseurs':'Attaquants'):''} names={r.winners} tone="winners"/>
          <Team title="Perdants" subtitle={r.haveTeams?(r.outcome==='victory'?'Attaquants':'Défenseurs'):''} names={r.losers} tone="losers"/>
        </div>
        {f.status==='pending'&&r.warnings.length>0&&<div className="perco-alert"><strong>Points à vérifier</strong><ul>{r.warnings.map(w=><li key={w}>{w}</li>)}</ul></div>}
        {f.status!=='pending'&&f.result?.reason&&<p className="perco-reason"><small>Anomalie constatée</small>{f.result.reason}</p>}
      </div>
    </div>
    <div className="perco-fight-foot">{f.source.discord_url&&<a href={f.source.discord_url} target="_blank" rel="noreferrer">Message Discord ↗</a>}<div>{!published&&<button disabled={busy} onClick={()=>open(f)}>{editing?'Fermer le formulaire':f.status==='pending'?'Examiner / corriger':'Modifier la décision'}</button>}</div></div>
    {editing&&children}
  </article>;
}
function PlayerList({title,values,onChange,busy,characters=null,max,listId}){
  const count=split(values).length;
  const isDefender=characters!==null;
  const update=(i,value)=>onChange(values.map((n,j)=>j===i?value:n));
  const remove=i=>onChange(initialPlayers(values.filter((_,j)=>i!==j)));
  return <section className={'perco-player-panel '+(isDefender?'defender-panel':'attacker-panel')} aria-label={title}>
    <div className="perco-player-panel-head"><h4>{title}</h4><span className="perco-player-count">{count}</span></div>
    {isDefender&&<datalist id={listId}>{asList(characters).map((c,i)=><option key={i} value={c.name}>{[c.member_name,c.guild].filter(Boolean).join(' · ')}</option>)}</datalist>}
    <div className="perco-player-list">
      {values.map((name,i)=>{
        const character=isDefender&&asList(characters).find(c=>c.name.trim().toLowerCase()===name.trim().toLowerCase());
        return <div key={i} className="perco-player-row">
          <div className="perco-player-entry">
            <input aria-label={title+' '+(i+1)} value={name} onChange={e=>update(i,e.target.value)} list={isDefender?listId:undefined} autoComplete="off" placeholder="Pseudo du personnage" maxLength={50} required disabled={busy}/>
            {isDefender&&name.trim()&&<small className={'perco-player-match '+(character?'recognized':'unrecognized')}>
              <span aria-hidden="true">{character?'✓':'!'}</span><span>{character?[character.member_name,character.guild||'Guilde non renseignée'].filter(Boolean).join(' · '):'Introuvable dans l’annuaire'}</span>
            </small>}
          </div>
          <button type="button" className="perco-player-remove" title="Retirer ce personnage" aria-label={'Retirer '+(name.trim()||title+' '+(i+1))} disabled={busy} onClick={()=>remove(i)}>×</button>
        </div>;
      })}
    </div>
    <button type="button" className="perco-player-add" disabled={busy||values.length>=max} onClick={()=>onChange([...values,''])}>+ Ajouter un {isDefender?'défenseur':'attaquant'}</button>
    {values.length>max&&<small className="perco-guild-warning">Maximum : {max} personnages. Retire les lignes en trop.</small>}
  </section>;
}
function Editor({edit,change,post,busy,data,close,duplicate,error}){
  let estimate=null;
  const defenders=split(edit.defenders),attackers=split(edit.attackers);
  const suggested=inferGuild(edit.defenders,data.characters);
  const duration=edit.minutes===''||edit.seconds===''?NaN:Number(edit.minutes)*60+Number(edit.seconds);
  try{if(Number.isInteger(Number(edit.minutes))&&Number(edit.minutes)>=0&&Number.isInteger(Number(edit.seconds))&&Number(edit.seconds)>=0&&Number(edit.seconds)<60)estimate=points(edit.outcome,duration,defenders.length,attackers.length,edit.guild)}catch{}
  return <section className="perco-editor"><h3>Vérifier la défense</h3>
    <form onSubmit={e=>{e.preventDefault();post({...edit,action:'approve',duration,defenders,attackers})}}>
      <div className="perco-fields">
        <label>Résultat<select value={edit.outcome} onChange={e=>change('outcome',e.target.value)}><option value="unknown">Indéterminé</option><option value="victory">Victoire</option><option value="defeat">Défaite</option></select></label>
        <div className="perco-duration-fields"><label>Minutes<input required type="number" min="0" max="1440" step="1" value={edit.minutes} onChange={e=>change('minutes',e.target.value)}/></label><label>Secondes<input required type="number" min="0" max="59" step="1" value={edit.seconds} onChange={e=>change('seconds',e.target.value)}/></label></div>
        <label>Guilde<select required value={edit.guild} onChange={e=>change('guild',e.target.value)}><option value="">Sélectionner</option><option>Olympus</option><option>Olympus Academy</option></select>{suggested.conflict?<small className="perco-guild-warning">Des défenseurs sont associés à des guildes différentes.</small>:suggested.guild&&edit.guild===suggested.guild?<small className="perco-guild-suggested">Détectée via l’annuaire ({suggested.matched}/{suggested.total})</small>:null}</label>
      </div>
      <div className="perco-editor-teams">
        <PlayerList title="Défenseurs" values={edit.defenders} onChange={v=>change('defenders',v)} busy={busy} characters={asList(data.characters)} max={7} listId={'perco-roster-'+edit.id}/>
        <PlayerList title="Attaquants" values={edit.attackers} onChange={v=>change('attackers',v)} busy={busy} max={8}/>
      </div>
      <small>Ne pas inclure le percepteur. Les points sont calculés par le serveur.</small>
      {estimate!=null&&<div className="perco-estimate"><strong>{estimate} {estimate>1?'points':'point'} par défenseur</strong><small>Estimation avant validation</small></div>}
      <label>Anomalie constatée (facultatif)<input placeholder="Ex. : pseudo mal reconnu, durée corrigée…" maxLength={500} value={edit.reason} onChange={e=>change('reason',e.target.value)}/></label>
      {duplicate&&<div className="perco-alert" role="alert"><strong>Combat similaire déjà validé</strong><p>{duplicate.message}</p><p>Vérifie qu'il s'agit bien d'un autre combat avant de le confirmer.</p><button type="button" disabled={busy} onClick={()=>post({...duplicate.request,confirmDuplicate:true})}>Confirmer le combat distinct</button></div>}
      {error&&!duplicate&&<p className="error" role="alert">{error}</p>}
      <div className="perco-actions"><button disabled={busy}>Valider</button><button type="button" className="danger" disabled={busy} onClick={()=>{if(window.confirm('Rejeter cette défense ? Aucun point ne sera attribué.'))post({action:'reject',id:edit.id,reason:edit.reason})}}>Rejeter</button><button type="button" className="secondary" disabled={busy} onClick={close}>Annuler</button></div>
    </form>
  </section>;
}
export default function Defenses({staff}){
  const [month,M]=useState(staff?currentMonth():''),[data,D]=useState(null),[error,E]=useState(''),[notice,N]=useState(''),[busy,B]=useState(false),[tab,T]=useState('ranking'),[edit,F]=useState(null),[duplicate,X]=useState(null);
  const requestId=useRef(0);
  async function load(m=month){
    const id=++requestId.current;
    D(null);
    const r=await fetch('/api/defenses'+(m?'?month='+encodeURIComponent(m):''),{cache:'no-store'});
    const j=await r.json();if(!r.ok)throw Error(j.error);if(id===requestId.current)D(j);
  }
  useEffect(()=>{E('');F(null);X(null);load().catch(e=>E(e.message));return()=>{requestId.current++}},[month]);
  async function post(d){
    if(busy)return;B(true);E('');N('');X(null);
    try{
      const r=await fetch('/api/defenses',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({month,...d})});
      const j=await r.json();if(!r.ok){if(r.status===409&&j.code==='SIMILAR_FIGHT'&&d.action==='approve'){X({request:d,message:j.error});return}throw Error(j.error)}
      N('Modification enregistrée');F(null);window.dispatchEvent(new Event('olympus-staff-refresh'));await load();
    }catch(e){E(e.message)}finally{B(false)}
  }
  const fights=asList(data?.fights),pending=fights.filter(f=>f.status==='pending'),approved=fights.filter(f=>f.status==='approved');
  function open(f){
    X(null);E('');if(edit?.id===f.id){F(null);return}
    const r=Array.isArray(f.result?.players)?f.result:f.source;
    const d=r.duration==null?null:Number(r.duration);
    const defenders=asList(r.defenders);
    const detectedGuild=inferGuild(defenders,data.characters).guild;
    F({id:f.id,outcome:r.outcome||'unknown',minutes:d==null?'':Math.floor(d/60),seconds:d==null?'':d%60,guild:r.guild||detectedGuild,guildManual:!!r.guild,defenders:initialPlayers(defenders),attackers:initialPlayers(r.attackers),reason:f.result?.reason||'',confirmDuplicate:false});
  }
  const change=(k,v)=>{X(null);E('');F(x=>{const updated={...x,[k]:v};if(k==='guild')updated.guildManual=true;if(k==='defenders'&&!updated.guildManual)updated.guild=inferGuild(v,data?.characters).guild;return updated})};
  const listed=tab==='pending'?pending:fights;
  const activeMonth=month||data?.months?.[0]?.month||'';
  const publishedMonths=[...new Set(
    (data?.months||[]).map(x=>x.month)
  )].sort().reverse();

  const monthIndex=publishedMonths.indexOf(activeMonth);

  function shiftMonth(m,step){
    const [y,n]=m.split('-').map(Number);
    return new Date(Date.UTC(y,n-1+step,1))
      .toISOString().slice(0,7);
  }

  const previousMonth=staff
    ? (activeMonth>'2000-01'?shiftMonth(activeMonth,-1):'')
    : (monthIndex>=0?publishedMonths[monthIndex+1]||'':'');

  const nextMonth=staff
    ? (activeMonth<currentMonth()&&activeMonth?shiftMonth(activeMonth,1):'')
    : (monthIndex>0?publishedMonths[monthIndex-1]:'');

  return <div className="perco-page">
    <article className="perco-control"><div className="perco-control-top">
<div className="perco-period month-nav">
  <button
    aria-label="Mois précédent"
    disabled={busy||!previousMonth}
    onClick={()=>M(previousMonth)}
  >‹</button>

  <strong className="perco-period-title">
    {monthLabel(activeMonth)||'Aucun mois publié'}
  </strong>

  <button
    aria-label="Mois suivant"
    disabled={busy||!nextMonth}
    onClick={()=>M(nextMonth)}
  >›</button>
</div>{staff&&data&&<div className="perco-visibility"><span>{data.published?'Classement publié et verrouillé':'Classement privé · Staff uniquement'}</span>{!data.published&&month<currentMonth()&&<button disabled={busy||pending.length>0||approved.length===0} onClick={()=>{if(window.confirm('Publier définitivement le classement de '+monthLabel(month)+' ?'))post({action:'publish'})}}>Publier le classement</button>}</div>}</div>
      {staff&&<nav aria-label="Défenses de percepteurs" className="perco-tabs">{[['ranking','Classement'],['pending','À valider'],['history','Historique']].map(([key,title])=><button key={key} className={tab===key?'selected':''} aria-current={tab===key?'page':undefined} disabled={busy} onClick={()=>{T(key);F(null);X(null);E('')}}>{title}{key==='pending'&&<span>{pending.length}</span>}</button>)}</nav>}
    </article>
    {error&&<p className="error" role="alert">{error}</p>}{notice&&<p className="notice" role="status">{notice}</p>}
    {!data&&!error&&<article className="perco-empty" role="status">Chargement des défenses…</article>}
    {data&&staff&&<section className="perco-stats">{[['Défenses validées',approved.length,'neutral'],['À valider',pending.length,'waiting'],['Victoires',approved.filter(f=>f.result?.outcome==='victory').length,'victory'],['Défaites',approved.filter(f=>f.result?.outcome==='defeat').length,'defeat']].map(([k,v,tone])=><article key={k} className={tone}><small>{k}</small><strong>{v}</strong></article>)}</section>}
    {data&&(!staff||tab==='ranking')&&<article className="perco-ranking"><h3>Classement mensuel</h3>{!data.ranking.length?<p className="perco-empty">Aucun classement disponible.</p>:<table><thead><tr><th>Rang</th><th>Membre</th><th>Défenses</th><th>Victoires</th><th>Points</th></tr></thead><tbody>{data.ranking.map((r,i)=><tr key={r.id||i}><td><span className={'perco-rank rank-'+r.rank}>{r.rank}</span></td><td><strong>{r.name}</strong></td><td>{r.fights}</td><td>{r.wins}</td><td><strong className="perco-points">{r.points}</strong></td></tr>)}</tbody></table>}</article>}
    {staff&&data&&tab!=='ranking'&&<section className="perco-fights"><h3>{tab==='pending'?'Défenses à valider':'Historique'}</h3>{listed.length===0&&<article className="perco-empty">{tab==='pending'?'Aucune défense en attente.':'Aucune défense traitée.'}</article>}{listed.map(f=><FightCard key={f.id} f={f} published={data.published} busy={busy} open={open} editing={edit?.id===f.id}>{edit?.id===f.id&&!data.published&&<Editor edit={edit} change={change} post={post} busy={busy} data={data} duplicate={duplicate} error={error} close={()=>{F(null);X(null);E('')}}/>}</FightCard>)}</section>}
  </div>;
}
