import {displaySession} from '../../profiles';
import { session, base } from '../../auth';
import pg from 'pg';

const pool = new pg.Pool({
    connectionString: process.env.DATABASE_URL
});

export const dynamic = 'force-dynamic';

const HEADERS = {
    'Cache-Control': 'private, no-store, max-age=0',
    'X-Content-Type-Options': 'nosniff'
};

const RANKS = ['Membre', 'Staff', 'Meneur'];

const ACTIONS = [
    'member',
    'editMember',
    'deleteMember',
    'due',
    'payment',
    'markPaid',
    'expense', 'gift', 'cancelGift', 'attribute', 'advance', 'editGift'
];

function json(data, status = 200) {
    return Response.json(data, {
        status,
        headers: HEADERS
    });
}

class ValidationError extends Error {}

function validate(condition, message) {
    if (!condition) {
        throw new ValidationError(message);
    }
}

function validText(value, maxLength) {
    return typeof value === 'string'
        && value.trim().length > 0
        && value.trim().length <= maxLength;
}

function validId(value) {
    return Number.isSafeInteger(value)
        && value > 0
        && value <= 2147483647;
}

function validAmount(value) {
    return Number.isSafeInteger(value)
        && value >= 0;
}

const currentMonth = () => new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit'}).format(new Date());
const validMonth = m => typeof m === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(m);
async function renew(db) {
    await db.query(`INSERT INTO dues(month,amount) SELECT $1,amount FROM dues WHERE month<$1 AND NOT provisional ORDER BY month DESC LIMIT 1 ON CONFLICT(month) DO UPDATE SET amount=excluded.amount, provisional=false WHERE dues.provisional`,[currentMonth()]);
}
async function financial(d,s) {
    validate(validId(d.id),'Identifiant invalide');
    validate(validMonth(d.month),'Mois invalide');
    const db=await pool.connect();
    try {
        await db.query('BEGIN');
        const member=await db.query('SELECT active FROM members WHERE id=$1 FOR UPDATE',[d.id]);
        validate(member.rows[0] && (member.rows[0].active || ['attribute','cancelGift','editGift'].includes(d.action)), 'Membre inactif ou introuvable');
        const actor=[String(s.id),s.name];
        if(d.action==='advance') {
            validate(d.month>=currentMonth(),'Choisis le mois courant ou un mois futur');
            validate(Number.isInteger(d.duration)&&d.duration>=1&&d.duration<=60,'Durée invalide');
            validate(validAmount(d.amount)&&d.amount>0&&Number.isSafeInteger(d.amount*d.duration),'Montant invalide');
            validate(validText(d.collector,100),'Collecteur invalide');
            const months=await db.query(`SELECT to_char(to_date($1,'YYYY-MM')+i*interval '1 month','YYYY-MM') AS month FROM generate_series(0,$2::integer-1) i`,[d.month,d.duration]);
            for(const {month} of months.rows){
                const existing=await db.query('SELECT amount FROM payments WHERE member_id=$1 AND month=$2',[d.id,month]);
                validate(!existing.rows.length||Number(existing.rows[0].amount)===0,'Un mois contient déjà un paiement');
                validate(!(await db.query('SELECT 1 FROM gifts WHERE member_id=$1 AND month=$2',[d.id,month])).rowCount,'Un mois est déjà offert');
                await db.query(`INSERT INTO dues(month,amount,provisional) SELECT $1,amount,true FROM dues WHERE month<=$1 AND NOT provisional ORDER BY month DESC LIMIT 1 ON CONFLICT DO NOTHING`,[month]);
                validate((await db.query('SELECT 1 FROM dues WHERE month=$1',[month])).rowCount,'Définis d’abord une cotisation');
                await db.query(`INSERT INTO payments(member_id,month,amount,collector_name,collector_id,modified_id,modified_name,modified_at) VALUES($1,$2,$3,$4,$5,$6,$7,now()) ON CONFLICT(member_id,month) DO UPDATE SET amount=excluded.amount,collector_name=excluded.collector_name,collector_id=excluded.collector_id,modified_id=excluded.modified_id,modified_name=excluded.modified_name,modified_at=excluded.modified_at`,[d.id,month,d.amount,d.collector.trim(),d.collector.trim()===s.name?String(s.id):null,...actor]);
                await db.query("INSERT INTO payment_history(member_id,month,old_amount,new_amount,actor_id,actor_name,kind,detail) VALUES($1,$2,0,$3,$4,$5,'advance',$6)",[d.id,month,d.amount,...actor,d.collector.trim()]);
            }
        } else if(d.action==='editGift') {
            validate(validText(d.reason,200),'Motif invalide');
            validate(Array.isArray(d.months)&&d.months.length>0&&d.months.length<=60&&d.months.every(validMonth),'Période invalide');
            for(const month of new Set(d.months)){
                const r=await db.query('UPDATE gifts SET reason=$3 WHERE member_id=$1 AND month=$2 RETURNING reason',[d.id,month,d.reason.trim()]);
                validate(r.rowCount===1,'Offre introuvable');
                await db.query("INSERT INTO gift_history(member_id,month,reason,actor_id,actor_name,kind) VALUES($1,$2,$3,$4,$5,'edit')",[d.id,month,d.reason.trim(),...actor]);
            }
        } else if(d.action==='gift') {
            validate(Number.isInteger(d.duration)&&d.duration>=1&&d.duration<=60,'Durée invalide');
            validate(validText(d.reason,200),'Motif invalide');
            const months=await db.query(`SELECT to_char(to_date($1,'YYYY-MM')+i*interval '1 month','YYYY-MM') AS month FROM generate_series(0,$2::integer-1) i`,[d.month,d.duration]);
            for(const {month} of months.rows){
                const payment=await db.query('SELECT amount FROM payments WHERE member_id=$1 AND month=$2',[d.id,month]);
                validate(!payment.rows.length || Number(payment.rows[0].amount)===0 || d.confirmPaid===true,'Un mois contient déjà un paiement : confirmation nécessaire');
                const r=await db.query('INSERT INTO gifts(member_id,month,reason,actor_id,actor_name) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING',[d.id,month,d.reason.trim(),...actor]);
                validate(r.rowCount===1,'Un mois est déjà offert');
                await db.query("INSERT INTO gift_history(member_id,month,reason,actor_id,actor_name,kind) VALUES($1,$2,$3,$4,$5,'gift')",[d.id,month,d.reason.trim(),...actor]);
            }
        } else if(d.action==='cancelGift') {
            const r=await db.query('DELETE FROM gifts WHERE member_id=$1 AND month=$2 RETURNING reason',[d.id,d.month]);
            validate(r.rowCount===1,'Cotisation offerte introuvable');
            await db.query("INSERT INTO gift_history(member_id,month,reason,actor_id,actor_name,kind) VALUES($1,$2,$3,$4,$5,'cancel')",[d.id,d.month,r.rows[0].reason,...actor]);
        } else {
            const r=await db.query('SELECT * FROM payments WHERE member_id=$1 AND month=$2 FOR UPDATE',[d.id,d.month]);
            const old=r.rows[0], before=Number(old?.amount||0);
            if(d.action==='attribute') {
                validate(before>0 && validText(d.collector,100),'Attribution impossible');
                if(old.collector_name!==d.collector.trim()){
                await db.query('UPDATE payments SET collector_name=$3,collector_id=$4,modified_id=$5,modified_name=$6,modified_at=now() WHERE member_id=$1 AND month=$2',[d.id,d.month,d.collector.trim(),d.collector.trim()===s.name?String(s.id):null,...actor]);
                await db.query("INSERT INTO payment_history(member_id,month,old_amount,new_amount,actor_id,actor_name,kind,detail) VALUES($1,$2,$3,$3,$4,$5,'attribute',$6)",[d.id,d.month,before,...actor,(old.collector_name||'Non renseigné')+' → '+d.collector.trim()]);
                }
            } else {
                const due=await db.query('SELECT amount FROM dues WHERE month=$1',[d.month]);
                validate(due.rowCount===1,'Cotisation non définie');
                const gift=await db.query('SELECT 1 FROM gifts WHERE member_id=$1 AND month=$2',[d.id,d.month]);
                validate(!gift.rowCount,'Annule la cotisation offerte avant de modifier le paiement');
                const after=d.action==='markPaid'?Math.max(before,Number(due.rows[0].amount)):d.amount;
                validate(validAmount(after),'Montant invalide');
                if(before!==after){
                    const collector=after===0?null:before===0?s.name:old.collector_name;
                    const collectorId=after===0?null:before===0?String(s.id):old.collector_id;
                    await db.query(`INSERT INTO payments(member_id,month,amount,collector_name,collector_id,modified_id,modified_name,modified_at) VALUES($1,$2,$3,$4,$5,$6,$7,now()) ON CONFLICT(member_id,month) DO UPDATE SET amount=excluded.amount,collector_name=excluded.collector_name,collector_id=excluded.collector_id,modified_id=excluded.modified_id,modified_name=excluded.modified_name,modified_at=excluded.modified_at`,[d.id,d.month,after,collector,collectorId,...actor]);
                    await db.query("INSERT INTO payment_history(member_id,month,old_amount,new_amount,actor_id,actor_name,kind) VALUES($1,$2,$3,$4,$5,$6,'payment')",[d.id,d.month,before,after,...actor]);
                }
            }
        }
        await db.query('COMMIT');
    } catch(e){await db.query('ROLLBACK');throw e} finally{db.release()}
}

export async function GET(req) {
    let s = await session(req);

    if (!s) {
        return json({ error: 'Connexion requise' }, 401);
    }

    try {
        if (s.role !== 'staff') {
            return json({
                members: [],
                dues: [],
                payments: [],
                expenses: [], archivedMembers: [], gifts: [], paymentHistory: [], giftHistory: [], cash: []
            });
        }

        await renew(pool);
        const [members, dues, payments, expenses, archivedMembers, gifts, paymentHistory, giftHistory, cash] =
            await Promise.all([
                pool.query('SELECT id, name, rank FROM members WHERE active'),
                pool.query('SELECT month, amount, provisional FROM dues'),
                pool.query('SELECT * FROM payments'),
                pool.query('SELECT id, month, label, amount FROM expenses'),
                pool.query('SELECT id, name, rank FROM members WHERE NOT active'), pool.query('SELECT * FROM gifts'), pool.query('SELECT * FROM payment_history ORDER BY id'), pool.query('SELECT * FROM gift_history ORDER BY id'), pool.query('SELECT * FROM cash_movements ORDER BY id')
            ]);

        const aliases=new Map((await pool.query('SELECT discord_id,COALESCE(nickname,discord_name) AS name FROM users')).rows.map(u=>[u.discord_id,u.name]));
        for(const row of payments.rows){row.collector_name=aliases.get(row.collector_id)||row.collector_name;row.modified_name=aliases.get(row.modified_id)||row.modified_name;}
        for(const row of [...gifts.rows,...paymentHistory.rows,...giftHistory.rows])row.actor_name=aliases.get(row.actor_id)||row.actor_name;
        return json({
            members: members.rows,
            dues: dues.rows,
            payments: payments.rows,
            expenses: expenses.rows,
            archivedMembers: archivedMembers.rows, gifts:gifts.rows, paymentHistory:paymentHistory.rows, giftHistory:giftHistory.rows,cash:cash.rows
        });

    } catch (e) {
        console.error('Erreur lecture API:', e.code || e.name);
        return json({ error: 'Base indisponible' }, 500);
    }
}

export async function POST(req) {
    let s = await session(req);

    if (!s) {
        return json({ error: 'Connexion requise' }, 401);
    }

    if (s.role !== 'staff'
        || req.headers.get('origin') !== base()) {
        return json({ error: 'Accès refusé' }, 403);
    }

    const contentType = req.headers.get('content-type') || '';

    if (contentType.split(';')[0].trim().toLowerCase()
        !== 'application/json') {
        return json({ error: 'Format non autorisé' }, 415);
    }

    try {
        s = await displaySession(s);
        const d = await req.json();

        validate(
            d && typeof d === 'object' && !Array.isArray(d),
            'Données invalides'
        );

        validate(
            ACTIONS.includes(d.action),
            'Action invalide'
        );

        if (['due', 'payment', 'expense', 'markPaid'].includes(d.action)) {
            validate(
                typeof d.month === 'string'
                && /^\d{4}-(0[1-9]|1[0-2])$/.test(d.month),
                'Mois invalide'
            );

            validate(
                d.action === 'markPaid' || validAmount(d.amount),
                'Montant invalide'
            );
        }

        switch (d.action) {

            case 'member': {
                validate(validText(d.name, 50), 'Pseudo invalide');
                validate(RANKS.includes(d.rank), 'Grade invalide');

                const result = await pool.query(
                    `INSERT INTO members(name, rank) VALUES($1, $2)
                     ON CONFLICT(name) DO UPDATE SET active=true, rank=excluded.rank, discord_archived=false
                     WHERE NOT members.active AND NOT EXISTS(SELECT 1 FROM users u WHERE u.discord_id=members.discord_id AND u.discord_left_at IS NOT NULL) RETURNING id`,
                    [d.name.trim(), d.rank]
                );
                validate(result.rowCount > 0, 'Membre déjà présent');
                break;
            }

            case 'editMember':
                validate(validId(d.id), 'Identifiant invalide');
                validate(validText(d.name, 50), 'Pseudo invalide');
                validate(RANKS.includes(d.rank), 'Grade invalide');

                await pool.query(
                    'UPDATE members SET name=$1, rank=$2 WHERE id=$3 AND active',
                    [d.name.trim(), d.rank, d.id]
                );
                break;

            case 'deleteMember':
                validate(validId(d.id), 'Identifiant invalide');

                await pool.query(
                    'UPDATE members SET active=false,discord_archived=false WHERE id=$1',
                    [d.id]
                );
                break;

            case 'due':
                await pool.query(
                    `INSERT INTO dues(month, amount)
                     VALUES($1, $2)
                     ON CONFLICT(month)
                     DO UPDATE SET amount=excluded.amount, provisional=false`,
                    [d.month, d.amount]
                );
                break;

            case 'markPaid':
            case 'payment':
            case 'gift':
            case 'cancelGift':
            case 'advance':
            case 'editGift':
            case 'attribute':
                await renew(pool);
                await financial(d,s);
                break;

            case 'expense':
                validate(validText(d.label, 200), 'Motif invalide');
                validate(d.amount > 0, 'Montant invalide');

                await pool.query(
                    `INSERT INTO expenses(month, label, amount)
                     VALUES($1, $2, $3)`,
                    [d.month, d.label.trim(), d.amount]
                );
                break;
        }

        return json({ ok: true });

    } catch (e) {
        if (e instanceof ValidationError) {
            return json({ error: e.message }, 400);
        }

        if (e instanceof SyntaxError) {
            return json({ error: 'JSON invalide' }, 400);
        }

        if (e.code === '23505') {
            return json({ error: 'Membre déjà présent' }, 409);
        }

        if (e.code === '23503') {
            return json({
                error: 'Opération impossible : données associées ou manquantes'
            }, 409);
        }

        console.error('Erreur écriture API:', e.code || e.name);

        return json({
            error: 'Impossible de réaliser cette opération'
        }, 500);
    }
}
