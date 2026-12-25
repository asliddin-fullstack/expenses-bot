import { useState } from 'react';
import type { Category } from '../../shared/types';
import { api } from '../api';
import { CATEGORY_ICONS, Icon } from '../icons';
import { confirmAction, haptic } from '../telegram';
import { Field, Segmented, Sheet } from './common';

function CategorySheet({ category, onClose, onSaved }: { category: Category | null; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(category?.name ?? '');
  const [type, setType] = useState<Category['type']>(category?.type ?? 'expense');
  const [icon, setIcon] = useState(category?.icon ?? 'other');
  const [hidden, setHidden] = useState(category?.hidden ?? false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function save() {
    if (!name.trim()) return setError('Give the category a name.');
    setBusy(true);
    try {
      if (category) await api.updateCategory(category.id, { name: name.trim(), icon, hidden });
      else await api.createCategory({ name: name.trim(), type, icon, hidden });
      onSaved();
    } catch (e) {
      setBusy(false);
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <Sheet
      title={category ? 'Edit category' : 'New category'}
      onClose={onClose}
      footer={
        <>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="primary" disabled={busy} onClick={save}>{category ? 'Save changes' : 'Add category'}</button>
        </>
      }
    >
      {!category && <Segmented label="Type" value={type} options={[{ id: 'expense', label: 'Spending' }, { id: 'income', label: 'Income' }]} onChange={setType} />}
      <Field label="Name"><input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="For example, Coffee" /></Field>
      <div className="field">
        <span>Icon</span>
        <div className="icons" role="radiogroup" aria-label="Icon">
          {CATEGORY_ICONS.map((i) => (
            <button key={i} type="button" role="radio" aria-checked={icon === i} aria-label={i.replace('-', ' ')} onClick={() => { haptic.tap(); setIcon(i); }}><Icon name={i} /></button>
          ))}
        </div>
      </div>
      <label className="toggle"><span>Hide when adding entries</span><input type="checkbox" checked={hidden} onChange={(e) => setHidden(e.target.checked)} /></label>
    </Sheet>
  );
}

export function More({ categories, onChanged, onErased }: { categories: Category[]; onChanged: () => void; onErased: () => void }) {
  const [editing, setEditing] = useState<Category | 'new' | null>(null);
  const [erasing, setErasing] = useState(false);
  const [error, setError] = useState('');

  async function erase() {
    if (!(await confirmAction('Erase all your accounts, categories and entries? This cannot be undone.'))) return;
    setErasing(true);
    try {
      await api.eraseMe();
      localStorage.clear();
      haptic.success();
      onErased();
    } catch (e) {
      setErasing(false);
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  const group = (type: Category['type'], title: string) => (
    <section>
      <h2>{title}</h2>
      <ul className="rows">
        {categories.filter((c) => c.type === type).map((c) => (
          <li key={c.id}>
            <button className={`row${c.hidden ? ' dim' : ''}`} onClick={() => setEditing(c)}>
              <span className="badge"><Icon name={c.icon} /></span>
              <span className="row-main"><span className="title">{c.name}</span>{c.hidden && <span className="sub">Hidden</span>}</span>
              <Icon name="chevron-right" size={18} />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );

  return (
    <>
      <div className="top"><h1>More</h1></div>
      {group('expense', 'Spending categories')}
      {group('income', 'Income categories')}
      <button className="add" onClick={() => setEditing('new')}><Icon name="plus" size={18} /> Add a category</button>

      <section>
        <h2>Your data</h2>
        <div className="note">
          <Icon name="lock" size={20} />
          <p>Only you can see your entries. The app knows your Telegram name and id and nothing else, and it never reads your chats. Your data is kept by the app&rsquo;s owner on Cloudflare.</p>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="danger wide" disabled={erasing} onClick={erase}>
          <Icon name="delete" size={18} /> {erasing ? 'Erasing' : 'Erase all my data'}
        </button>
      </section>
      {editing && <CategorySheet category={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); onChanged(); }} />}
    </>
  );
}
