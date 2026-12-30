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
    'expense'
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

export async function GET(req) {
    const s = session(req);

    if (!s) {
        return json({ error: 'Connexion requise' }, 401);
    }

    try {
        if (s.role !== 'staff') {
            const members = await pool.query(
                'SELECT id, name, rank FROM members WHERE active'
            );

            return json({
                members: members.rows,
                dues: [],
                payments: [],
                expenses: []
            });
        }

        const [members, dues, payments, expenses, archivedMembers] =
            await Promise.all([
                pool.query('SELECT id, name, rank FROM members WHERE active'),
                pool.query('SELECT month, amount FROM dues'),
                pool.query('SELECT member_id, month, amount FROM payments'),
                pool.query('SELECT id, month, label, amount FROM expenses'),
                pool.query('SELECT id, name, rank FROM members WHERE NOT active')
            ]);

        return json({
            members: members.rows,
            dues: dues.rows,
            payments: payments.rows,
            expenses: expenses.rows,
            archivedMembers: archivedMembers.rows
        });

    } catch (e) {
        console.error('Erreur lecture API:', e.code || e.name);
        return json({ error: 'Base indisponible' }, 500);
    }
}

export async function POST(req) {
    const s = session(req);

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
                     ON CONFLICT(name) DO UPDATE SET active=true, rank=excluded.rank
                     WHERE NOT members.active RETURNING id`,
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
                    'UPDATE members SET active=false WHERE id=$1',
                    [d.id]
                );
                break;

            case 'due':
                await pool.query(
                    `INSERT INTO dues(month, amount)
                     VALUES($1, $2)
                     ON CONFLICT(month)
                     DO UPDATE SET amount=excluded.amount`,
                    [d.month, d.amount]
                );
                break;

            case 'markPaid': {
                validate(validId(d.id), 'Identifiant invalide');
                const result = await pool.query(
                    `INSERT INTO payments(member_id, month, amount)
                     SELECT $1, month, amount FROM dues
                     WHERE month=$2 AND amount>0
                       AND EXISTS (SELECT 1 FROM members WHERE id=$1 AND active)
                     ON CONFLICT(member_id, month)
                     DO UPDATE SET amount=GREATEST(payments.amount, excluded.amount)`,
                    [d.id, d.month]
                );
                validate(result.rowCount > 0, 'Cotisation non définie');
                break;
            }

            case 'payment': {
                validate(validId(d.id), 'Identifiant invalide');

                const result = await pool.query(
                    `INSERT INTO payments(member_id, month, amount)
                     SELECT $1, $2, $3 FROM members WHERE id=$1 AND active
                     ON CONFLICT(member_id, month)
                     DO UPDATE SET amount=excluded.amount`,
                    [d.id, d.month, d.amount]
                );
                validate(result.rowCount > 0, 'Membre inactif ou introuvable');
                break;
            }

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
