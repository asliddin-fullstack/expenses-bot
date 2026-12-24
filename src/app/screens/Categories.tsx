import { useState } from 'react';
import type { Category } from '../../shared/types';
import { api } from '../api';
import { CATEGORY_ICONS, Icon } from '../icons';
import { Field, Sheet } from './common';

function CategorySheet({ category, onClose, onSaved }: { category: Category | null; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(category?.name ?? '');
  const [type, setType] = useState<Category['type']>(category?.type ?? 'expense');
  const [icon, setIcon] = useState(category?.icon ?? 'other');
  const [hidden, setHidden] = useState(category?.hidden ?? false);
  const [error, setError] = useState('');

  async function save() {
    if (!name.trim()) return setError('Give the category a name.');
    try {
      if (category) await api.updateCategory(category.id, { name: name.trim(), icon, hidden });
      else await api.createCategory({ name: name.trim(), type, icon, hidden });
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <Sheet title={category ? 'Edit category' : 'New category'} onClose={onClose}>
      {!category && (
        <div className="seg" role="group" aria-label="Type">
          <button aria-pressed={type === 'expense'} onClick={() => setType('expense')}>Expense</button>
          <button aria-pressed={type === 'income'} onClick={() => setType('income')}>Income</button>
        </div>
      )}
      <Field label="Name"><input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} /></Field>
      <div className="field">
        <span>Icon</span>
        <div className="icons" role="group" aria-label="Icon">
          {CATEGORY_ICONS.map((i) => (
            <button key={i} aria-pressed={icon === i} aria-label={i} onClick={() => setIcon(i)}><Icon name={i} /></button>
          ))}
        </div>
      </div>
      <label className="toggle"><span>Hide from the bot and lists</span><input type="checkbox" checked={hidden} onChange={(e) => setHidden(e.target.checked)} /></label>
      {error && <p className="error">{error}</p>}
      <div className="actions"><button className="primary" onClick={save}>{category ? 'Save changes' : 'Add category'}</button></div>
    </Sheet>
  );
}

export function Categories({ categories, onChanged }: { categories: Category[]; onChanged: () => void }) {
  const [editing, setEditing] = useState<Category | 'new' | null>(null);
  const group = (type: Category['type'], title: string) => (
    <section>
      <h2>{title}</h2>
      <ul className="rows">
        {categories.filter((c) => c.type === type).map((c) => (
          <li key={c.id}>
            <button className="row" onClick={() => setEditing(c)}>
              <span className="badge"><Icon name={c.icon} /></span>
              <span className="title">{c.name}</span>
              <span className="sub">{c.hidden ? 'Hidden' : ''}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
  return (
    <>
      <div className="month"><h1>Categories</h1></div>
      {group('expense', 'Spending')}
      {group('income', 'Income')}
      <button className="add" onClick={() => setEditing('new')}><Icon name="plus" size={18} /> Add a category</button>
      {editing && (
        <CategorySheet category={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); onChanged(); }} />
      )}
    </>
  );
}
