import { useState } from 'react';
import styles from './dialog.module.css';

export interface DialogOptions {
  title: string;
  message?: string;
  input?: string;
  confirmLabel?: string;
  danger?: boolean;
}

interface Request extends DialogOptions {
  resolve: (value: string | boolean | null) => void;
}

function Dialog({ request, onDone }: { request: Request; onDone: () => void }) {
  const [value, setValue] = useState('');
  const hasInput = request.input !== undefined;
  const finish = (result: string | boolean | null) => {
    request.resolve(result);
    onDone();
  };
  return (
    <div
      className={styles.overlay}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) finish(hasInput ? null : false);
      }}
    >
      <div className={`glass ${styles.dialog}`}>
        <h3 className={styles.title}>{request.title}</h3>
        {request.message && <p className={styles.message}>{request.message}</p>}
        {hasInput && (
          <input
            autoFocus
            className="input"
            placeholder={request.input}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && value.trim()) finish(value.trim());
            }}
          />
        )}
        <div className={styles.actions}>
          <button type="button" className="btn btn-ghost" onClick={() => finish(hasInput ? null : false)}>
            Cancel
          </button>
          <button
            type="button"
            className={`btn ${request.danger ? 'btn-danger' : 'btn-primary'}`}
            disabled={hasInput && !value.trim()}
            onClick={() => finish(hasInput ? value.trim() : true)}
          >
            {request.confirmLabel ?? 'Confirm'}
          </button>
        </div>
      </div>
    </div>
  );
}

export function useDialog() {
  const [request, setRequest] = useState<Request | null>(null);
  const ask = (options: DialogOptions) =>
    new Promise<string | boolean | null>((resolve) => setRequest({ ...options, resolve }));
  const element = request ? <Dialog request={request} onDone={() => setRequest(null)} /> : null;
  return { ask, element };
}
