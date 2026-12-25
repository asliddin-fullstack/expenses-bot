import { useState } from 'react';
import type { Category } from '../../shared/types';
import type { Language } from '../../shared/types';
import { LANGUAGES } from '../../shared/types';
import { api } from '../api';
import { DICTS, language, T } from '../i18n';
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
    if (!name.trim()) return setError(T.categoryNameNeeded);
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
      title={category ? T.editCategory : T.newCategory}
      onClose={onClose}
      footer={
        <>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="primary" disabled={busy} onClick={save}>{category ? T.saveChanges : T.addCategory}</button>
        </>
      }
    >
      {!category && <Segmented label={T.type} value={type} options={[{ id: 'expense', label: T.filterSpending }, { id: 'income', label: T.income }]} onChange={setType} />}
      <Field label={T.name}><input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder={T.categoryPlaceholder} /></Field>
      <div className="field">
        <span>{T.icon}</span>
        <div className="icons" role="radiogroup" aria-label={T.icon}>
          {CATEGORY_ICONS.map((i) => (
            <button key={i} type="button" role="radio" aria-checked={icon === i} aria-label={i.replace('-', ' ')} onClick={() => { haptic.tap(); setIcon(i); }}><Icon name={i} /></button>
          ))}
        </div>
      </div>
      <label className="toggle"><span>{T.hideWhenAdding}</span><input type="checkbox" checked={hidden} onChange={(e) => setHidden(e.target.checked)} /></label>
    </Sheet>
  );
}

export function More({ categories, onChanged, onErased, onLanguage }: { categories: Category[]; onChanged: () => void; onErased: () => void; onLanguage: (l: Language) => void }) {
  const [editing, setEditing] = useState<Category | 'new' | null>(null);
  const [erasing, setErasing] = useState(false);
  const [error, setError] = useState('');

  async function erase() {
    if (!(await confirmAction(T.eraseConfirm))) return;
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
              <span className="row-main"><span className="title">{c.name}</span>{c.hidden && <span className="sub">{T.hidden}</span>}</span>
              <Icon name="chevron-right" size={18} />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );

  return (
    <>
      <div className="top"><h1>{T.more}</h1></div>
      <section>
        <h2>{T.language}</h2>
        <Segmented label={T.language} value={language()} options={LANGUAGES.map((l) => ({ id: l, label: DICTS[l].languageName }))} onChange={onLanguage} />
      </section>
      {group('expense', T.spendingCategories)}
      {group('income', T.incomeCategories)}
      <button className="add" onClick={() => setEditing('new')}><Icon name="plus" size={18} /> {T.addACategory}</button>

      <section>
        <h2>{T.yourData}</h2>
        <div className="note">
          <Icon name="lock" size={20} />
          <p>{T.privacy}</p>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="danger wide" disabled={erasing} onClick={erase}>
          <Icon name="delete" size={18} /> {erasing ? T.erasing : T.eraseAll}
        </button>
      </section>
      {editing && <CategorySheet category={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); onChanged(); }} />}
    </>
  );
}
