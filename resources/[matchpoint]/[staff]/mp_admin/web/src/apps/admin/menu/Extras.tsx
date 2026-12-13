import { useState } from 'react';
import { Icon } from '../../../components/Icon';
import { playSound } from '../../../core/audio';
import { api, fmtDate, useAdmin } from '../shared';
import styles from './extras.module.css';

export interface NoteEntry {
  id: number;
  note: string;
  author_name: string | null;
  created_at: unknown;
}

export function NotesLog({ accountId, initial }: { accountId: number; initial: NoteEntry[] }) {
  const ctx = useAdmin();
  const [notes, setNotes] = useState<NoteEntry[]>(initial);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  const send = async (body: Record<string, unknown>, success: string) => {
    if (busy) return;
    setBusy(true);
    const result = await api<NoteEntry[]>('notes', { accountId, ...body });
    setBusy(false);
    if (result.ok) {
      playSound('success');
      setNotes(result.data ?? []);
      ctx.toast(success, 'success');
      return true;
    }
    playSound('error');
    ctx.toast(result.error ?? 'Could not save the note.', 'error');
    return false;
  };

  return (
    <section className={styles.notes}>
      <header>
        <h4>Staff notes</h4>
        <span>{notes.length}</span>
      </header>
      <div className={styles.compose}>
        <textarea
          rows={2}
          maxLength={500}
          dir="auto"
          placeholder="Write a note other staff will see..."
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <button
          type="button"
          className={styles.primary}
          disabled={busy || text.trim() === ''}
          onClick={async () => {
            if (await send({ op: 'add', text: text.trim() }, 'Note added.')) setText('');
          }}
        >
          <Icon name="send" size={16} />
          Add
        </button>
      </div>
      <ul className={styles.list}>
        {notes.length === 0 && <li className={styles.empty}>No notes on this player yet.</li>}
        {notes.map((n, i) => (
          <li key={n.id} style={{ animationDelay: `${i * 0.04}s` }}>
            <p dir="auto">{n.note}</p>
            <footer>
              <b>{n.author_name ?? 'Staff'}</b>
              <span>{fmtDate(n.created_at)}</span>
              <button
                type="button"
                title="Delete note"
                disabled={busy}
                onClick={async () => {
                  const sure = await ctx.ask({
                    title: 'Delete note',
                    message: 'Remove this note for every staff member?',
                    confirmLabel: 'Delete',
                    danger: true,
                  });
                  if (sure) send({ op: 'delete', id: n.id }, 'Note deleted.');
                }}
              >
                <Icon name="trash" size={14} />
              </button>
            </footer>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function CoinsBox({
  accountId,
  balance,
  onChange,
}: {
  accountId: number;
  balance: number;
  onChange: () => void;
}) {
  const ctx = useAdmin();
  const [amount, setAmount] = useState('100');
  const [busy, setBusy] = useState(false);
  const value = Math.floor(Number(amount));
  const valid = Number.isFinite(value) && value >= 1 && value <= 1000000;

  const run = async (mode: 'add' | 'take') => {
    if (!valid || busy) return;
    setBusy(true);
    const result = await api('action', { action: 'coins', accountId, params: { mode, amount: value } });
    setBusy(false);
    if (result.ok) {
      playSound('success');
      ctx.toast(`${mode === 'add' ? 'Gave' : 'Took'} ${value.toLocaleString()} coins.`, 'success');
      onChange();
    } else {
      playSound('error');
      ctx.toast(result.error ?? 'Could not change coins.', 'error');
    }
  };

  return (
    <section className={styles.coins}>
      <div className={styles.balance}>
        <span>Coins</span>
        <b>{balance.toLocaleString()}</b>
      </div>
      <input
        inputMode="numeric"
        value={amount}
        maxLength={7}
        onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))}
      />
      <button type="button" className={styles.primary} disabled={!valid || busy} onClick={() => run('add')}>
        <Icon name="plus" size={16} />
        Give
      </button>
      <button type="button" className={styles.ghost} disabled={!valid || busy} onClick={() => run('take')}>
        Take
      </button>
    </section>
  );
}
