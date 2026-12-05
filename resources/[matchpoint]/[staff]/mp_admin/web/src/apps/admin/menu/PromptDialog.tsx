import { useState, type FormEvent } from 'react';
import { Icon } from '../../../components/Icon';
import styles from './menu.module.css';

export interface Prompt {
  title: string;
  description: string;
  placeholder: string;
  suggestions?: string[];
  maxLength?: number;
  onSubmit: (value: string) => void;
}

export function PromptDialog({
  prompt,
  onClose,
  onEmpty,
}: {
  prompt: Prompt;
  onClose: () => void;
  onEmpty: () => void;
}) {
  const [value, setValue] = useState('');
  const finish = (text: string) => {
    const clean = text.trim();
    if (!clean) {
      onEmpty();
      return;
    }
    onClose();
    prompt.onSubmit(clean);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    finish(value);
  };
  return (
    <div
      className={styles.overlay}
      data-admin-layer
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form className={styles.prompt} onSubmit={submit} role="dialog" aria-label={prompt.title}>
        <h2>{prompt.title}</h2>
        <p>{prompt.description}</p>
        <label className={styles.line}>
          <Icon name="edit" size={18} />
          <input
            autoFocus
            value={value}
            placeholder={prompt.placeholder}
            maxLength={prompt.maxLength ?? 200}
            dir="auto"
            aria-label={prompt.title}
            onChange={(e) => setValue(e.target.value)}
          />
        </label>
        <div className={styles.promptActions}>
          <span>
            {prompt.suggestions?.map((text) => (
              <button key={text} type="button" className={styles.textButton} onClick={() => finish(text)}>
                {text}
              </button>
            ))}
          </span>
          <span>
            <button type="button" className={styles.textButton} onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className={`${styles.textButton} ${styles.primaryText}`}>
              Submit
            </button>
          </span>
        </div>
      </form>
    </div>
  );
}
