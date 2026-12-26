import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { useRef, useState } from 'react';
import { AccountForm, CategorySelect, CurrencySelect, IncomeForm } from '~/components/album/forms';
import { Shell, ThemeSwitch } from '~/components/album/Shell';
import { Amt, Confirm, Field, Modal, PageHead, Section } from '~/components/album/ui';
import { currencies, limits, type Currency } from '~/config/tuppence';
import { authClient } from '~/lib/auth-client';
import { deleteAccount } from '~/lib/book.functions';
import { longDate, plural } from '~/lib/dates';
import { fromJson, toCalendar, toCsvZip, toJson } from '~/lib/exporters';
import { newId, type Account, type Category, type Change, type Rule } from '~/lib/model';
import { parseAmount, toDecimal } from '~/lib/money';
import { balances, nextPayday } from '~/lib/schedule';
import { setSound, soundOn, thump } from '~/lib/thump';
import { useAlbum, useClient } from '~/store/client';
import { seo } from '~/utils/seo';

export const Route = createFileRoute('/settings')({
  head: () => seo({ title: 'Settings | Tuppence', noindex: true }),
  component: () => <Shell><SettingsPage /></Shell>
});

function save(name: string, type: string, body: BlobPart) {
  const url = URL.createObjectURL(new Blob([body], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function SettingsPage() {
  return (
    <>
      <PageHead title='Settings' />
      <div className='settings'>
        <div>
          <You />
          <Accounts />
          <Payday />
          <Keep />
          <Looks />
          <Data />
        </div>
        <div>
          <Names />
          <Categories />
          <Rates />
        </div>
      </div>
    </>
  );
}

function You() {
  const client = useClient();
  const { sync } = useAlbum();
  const [asking, setAsking] = useState<'leave' | 'delete' | null>(null);
  const { user } = client;
  if (!user)
    return (
      <Section title='Your account' id='account'>
        <p className='note'>You don't have one, and you don't need one. Everything is kept in this browser, on this device only. If you clear the browser's data, the album is gone, so export it now and then.</p>
        <p className='note'>An account keeps the same album and syncs it between your devices.</p>
        <div className='row-actions'><Link to='/sign-up' className='btn btn-primary'>Sign up and keep this album</Link><Link to='/sign-in' className='btn'>Sign in</Link></div>
      </Section>
    );
  return (
    <Section title='Your account' id='account'>
      <p>{user.name}, {user.email}</p>
      {user.emailVerified ? <p className='note'>Your address is confirmed.</p> : <ConfirmAddress />}
      <ChangePassword />
      <div className='row-actions'>
        <button type='button' className='btn' onClick={() => setAsking('leave')}>Sign out</button>
        <button type='button' className='btn btn-danger' onClick={() => setAsking('delete')}>Delete the account</button>
      </div>
      <Confirm open={asking === 'leave'} title='Sign out?' action='Sign out' onYes={() => void client.leave()} onClose={() => setAsking(null)}>
        {client.waiting > 0 && sync.status !== 'saved'
          ? <p><strong>{plural(client.waiting, 'change')} did not reach your account yet and will be lost.</strong> Connect first if you want to keep them.</p>
          : <p>Your album stays in your account. This browser forgets it.</p>}
      </Confirm>
      <Modal open={asking === 'delete'} onClose={() => setAsking(null)} title='Delete the account?'><DeleteForm /></Modal>
    </Section>
  );
}

function ConfirmAddress() {
  const client = useClient();
  const [code, setCode] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const email = client.user?.email ?? '';
  return (
    <form className='form' style={{ margin: '12px 0' }} noValidate onSubmit={(e) => {
      e.preventDefault();
      if (!/^\d{6}$/.test(code.trim())) return setMessage('Type the 6 digits from the email.');
      setBusy(true);
      void authClient.emailOtp.verifyEmail({ email, otp: code.trim() }).then(async ({ error }) => {
        setBusy(false);
        if (error) return setMessage(error.status === 429 ? (error.message ?? 'Too many tries.') : 'That code is wrong or too old. Send a new one.');
        await client.refreshUser();
      });
    }}>
      <p className='note'>Confirm your address, so a lost password can be reset. We sent a 6-digit code to {email}.</p>
      <div className='inline-form'>
        <Field label='Code'><input className='input code' inputMode='numeric' autoComplete='one-time-code' maxLength={6} value={code} onChange={(e) => { setCode(e.target.value); setMessage(''); }} /></Field>
        <button type='submit' className='btn btn-primary' disabled={busy}>Confirm</button>
        <button type='button' className='btn' disabled={busy} onClick={() => void authClient.emailOtp.sendVerificationOtp({ email, type: 'email-verification' }).then(({ error }) => setMessage(error ? (error.message ?? 'The email did not go out. Try again later.') : 'A new code is on its way.'))}>Send a new code</button>
      </div>
      {message ? <p className='note' role='status'>{message}</p> : null}
    </form>
  );
}

function ChangePassword() {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ now: '', next: '' });
  const [message, setMessage] = useState('');
  if (!open) return <p style={{ marginTop: 10 }}><button type='button' className='link' onClick={() => { setOpen(true); setMessage(''); }}>Change the password</button>{message ? <span className='note' role='status'> {message}</span> : null}</p>;
  return (
    <form className='form' style={{ marginTop: 14 }} noValidate onSubmit={(e) => {
      e.preventDefault();
      if (form.next.length < 8) return setMessage('Use at least 8 characters.');
      void authClient.changePassword({ currentPassword: form.now, newPassword: form.next, revokeOtherSessions: true }).then(({ error }) => {
        if (error) return setMessage(error.status === 429 ? (error.message ?? 'Too many tries.') : "Your current password isn't right.");
        setMessage('Your password is changed, and other devices are signed out.');
        setForm({ now: '', next: '' });
        setOpen(false);
      });
    }}>
      <div className='form-pair'>
        <Field label='Current password'><input className='input' type='password' autoComplete='current-password' value={form.now} onChange={(e) => setForm({ ...form, now: e.target.value })} /></Field>
        <Field label='New password'><input className='input' type='password' autoComplete='new-password' maxLength={128} value={form.next} onChange={(e) => setForm({ ...form, next: e.target.value })} /></Field>
      </div>
      {message ? <p className='field-error' role='alert'>{message}</p> : null}
      <div className='row-actions' style={{ marginTop: 0 }}><button type='submit' className='btn btn-primary'>Change it</button><button type='button' className='btn' onClick={() => setOpen(false)}>Keep the old one</button></div>
    </form>
  );
}

function DeleteForm() {
  const client = useClient();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <form className='form' noValidate onSubmit={(e) => {
      e.preventDefault();
      setBusy(true);
      void deleteAccount({ data: { password } }).then(async (result) => {
        setBusy(false);
        if (!result.ok) return setError(result.message);
        await client.leave({ server: false });
        await navigate({ to: '/' });
      }, () => { setBusy(false); setError('That did not work. Check your connection and try again.'); });
    }}>
      <p className='note'>This removes your account and every account, transaction, stamp, and bill in it, here and on our server. It can't be undone. Export your album first if you want to keep a copy.</p>
      <Field label='Your password' error={error || undefined}><input className='input' type='password' autoComplete='current-password' value={password} onChange={(e) => { setPassword(e.target.value); setError(''); }} /></Field>
      <button type='submit' className='btn btn-danger' disabled={!password || busy}>{busy ? 'Deleting' : 'Delete everything'}</button>
    </form>
  );
}

function Accounts() {
  const { album, book } = useAlbum();
  const [editing, setEditing] = useState<Account | 'new' | null>(null);
  const [removing, setRemoving] = useState<Account | null>(null);
  const held = balances(book);
  const count = (id: string) => [...book.transactions.values()].filter((t) => t.accountId === id).length;
  return (
    <Section title='Bank accounts' note={`${book.accounts.size} of ${limits.accounts}. The currency of an account is fixed once it has transactions.`}>
      <ul className='plain-list'>
        {[...book.accounts.values()].map((a) => (
          <li key={a.id} className='set-row'>
            <span><strong>{a.name}</strong><small>{{ checking: 'Checking', savings: 'Savings', card: 'Credit card', cash: 'Cash' }[a.type]}, {a.currency}, {plural(count(a.id), 'transaction')}{a.counted ? '' : ', not in safe to spend'}</small></span>
            <Amt value={held.get(a.id) ?? 0} currency={a.currency} />
            <span className='set-actions'><button type='button' className='link' onClick={() => setEditing(a)}>Edit</button><button type='button' className='link' onClick={() => setRemoving(a)}>Remove</button></span>
          </li>
        ))}
      </ul>
      <div className='row-actions'><button type='button' className='btn' disabled={book.accounts.size >= limits.accounts} onClick={() => setEditing('new')}>Add an account</button></div>
      <Modal open={editing !== null} onClose={() => setEditing(null)} title={editing === 'new' ? 'Add an account' : 'Edit the account'}>{editing ? <AccountForm account={editing === 'new' ? null : editing} balance={editing === 'new' ? 0 : (held.get(editing.id) ?? 0)} onDone={() => setEditing(null)} /> : null}</Modal>
      <Confirm open={removing !== null} title={`Remove ${removing?.name ?? ''}?`} action='Remove it' onClose={() => setRemoving(null)} onYes={() => {
        if (!removing) return;
        const changes: Change[] = [{ t: 'accounts', id: removing.id, row: null }];
        for (const tx of book.transactions.values()) if (tx.accountId === removing.id) changes.push({ t: 'transactions', id: tx.id, row: null });
        for (const i of book.imports.values()) if (i.accountId === removing.id) changes.push({ t: 'imports', id: i.id, row: null });
        void album.commit(`Removed ${removing.name}`, changes);
      }}>
        <p>Its {removing ? plural(count(removing.id), 'transaction') : ''} go with it. You can undo this until you close the page.</p>
      </Confirm>
    </Section>
  );
}

function Payday() {
  const { book, today } = useAlbum();
  const next = nextPayday(book, today);
  return <Section title='Payday' note={next ? `The next one is ${longDate(next.date)}.` : 'Set it, and Home shows what is safe to spend until then.'}><IncomeForm key={[...book.incomes.values()].map((i) => i.updatedAt).join()} /></Section>;
}

function Keep() {
  const { album, book } = useAlbum();
  const settings = book.settings.get('settings')!;
  const [text, setText] = useState(toDecimal(settings.keep, settings.homeCurrency));
  const value = text.trim() ? parseAmount(text, settings.homeCurrency) : 0;
  return (
    <Section title='An amount to keep' id='keep' note='It stays out of safe to spend, for the things nobody plans.'>
      <form className='inline-form' noValidate onSubmit={(e) => { e.preventDefault(); if (value !== null && value >= 0) void album.commit('Changed the amount to keep', [{ t: 'settings', id: 'settings', row: { ...settings, keep: value } }]); }}>
        <Field label={`Keep back, in ${settings.homeCurrency}`} error={value === null || value < 0 ? 'Type an amount, or 0.' : undefined}><input className='input num amt' inputMode='decimal' value={text} onChange={(e) => setText(e.target.value)} /></Field>
        <button type='submit' className='btn' disabled={value === null || value < 0 || value === settings.keep}>Save</button>
      </form>
    </Section>
  );
}

function Rates() {
  const { album, book } = useAlbum();
  const settings = book.settings.get('settings')!;
  const home = settings.homeCurrency;
  const used = new Set<Currency>([...book.accounts.values(), ...book.subscriptions.values(), ...book.bills.values()].map((r) => r.currency));
  const others = [...used].filter((c) => c !== home);
  const set = (patch: Partial<typeof settings>, label: string) => void album.commit(label, [{ t: 'settings', id: 'settings', row: { ...settings, ...patch } }]);
  return (
    <Section title='Currencies' note='Totals are in 1 currency. Money in others joins them only at a rate you type, and never at one we look up.'>
      <Field label='Totals are in' className='narrow'><CurrencySelect value={home} onChange={(homeCurrency) => set({ homeCurrency, rates: {} }, `Totals are in ${homeCurrency}`)} /></Field>
      {others.map((c) => (
        <Field key={c} label={`1 ${c} (${currencies[c].name}) in ${home}`} className='narrow' hint={settings.rates[c] ? undefined : 'Without a rate, this money is left out of totals.'}>
          <input className='input num' inputMode='decimal' defaultValue={settings.rates[c] ?? ''} placeholder='1.0842' onBlur={(e) => {
            const rate = e.target.value.trim().replace(',', '.');
            if (rate === (settings.rates[c] ?? '')) return;
            const { [c]: _, ...rest } = settings.rates;
            if (!rate) set({ rates: rest }, `Removed the rate for ${c}`);
            else if (/^\d{1,7}(\.\d{1,8})?$/.test(rate) && Number(rate) > 0) set({ rates: { ...rest, [c]: rate } }, `Set the rate for ${c}`);
            else e.target.value = settings.rates[c] ?? '';
          }} />
        </Field>
      ))}
    </Section>
  );
}

function Names() {
  const { album, book } = useAlbum();
  const [all, setAll] = useState(false);
  const [draft, setDraft] = useState({ match: '', value: '' });
  const rules = [...book.rules.values()];
  const own = rules.filter((r) => r.type === 'rename').sort((a, b) => a.value.localeCompare(b.value));
  const ignored = rules.filter((r) => r.type === 'ignore');
  const change = (rule: Rule, patch: Partial<Rule>, label: string) => void album.commit(label, [{ t: 'rules', id: rule.id, row: { ...rule, ...patch } }]);
  const shown = all ? own : own.slice(0, 6);
  return (
    <Section title='Names' note='How "SQ *BLUE HERON 0921" becomes "Blue Heron". Rules are used on every new file.'>
      <h3 className='small-title'>Words to strip from the front</h3>
      <div className='rule-chips'>{rules.filter((r) => r.type === 'prefix').map((r) => <label key={r.id} className='check' title={r.value}><input type='checkbox' checked={r.enabled} onChange={(e) => change(r, { enabled: e.target.checked }, `${e.target.checked ? 'Stripping' : 'Keeping'} ${r.match.trim()}`)} /><code>{r.match.trim()}</code></label>)}</div>
      <h3 className='small-title'>Your names</h3>
      <ul className='plain-list'>
        {shown.map((r) => (
          <li key={r.id} className='rule-row'>
            <code>{r.match}</code>
            <input className='input' aria-label={`Name for ${r.match}`} defaultValue={r.value} key={r.updatedAt} maxLength={120} onBlur={(e) => { const value = e.target.value.trim(); if (value && value !== r.value) change(r, { value }, `Changed the name for ${r.match}`); }} />
            <button type='button' className='link' onClick={() => void album.commit(`Removed the name ${r.value}`, [{ t: 'rules', id: r.id, row: null }])}>Remove</button>
          </li>
        ))}
      </ul>
      {own.length > 6 ? <button type='button' className='link' onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${own.length}`}</button> : null}
      <form className='rule-add' noValidate onSubmit={(e) => { e.preventDefault(); if (!draft.match.trim() || !draft.value.trim()) return; const id = newId(); void album.commit(`Added a name for ${draft.match.trim()}`, [{ t: 'rules', id, row: { id, updatedAt: 0, type: 'rename', match: draft.match.trim(), value: draft.value.trim(), categoryId: null, enabled: true } }]); setDraft({ match: '', value: '' }); }}>
        <Field label='When the bank says'><input className='input' value={draft.match} maxLength={120} placeholder='BLUE HERON' onChange={(e) => setDraft({ ...draft, match: e.target.value })} /></Field>
        <Field label='Call it'><input className='input' value={draft.value} maxLength={120} placeholder='Blue Heron' onChange={(e) => setDraft({ ...draft, value: e.target.value })} /></Field>
        <button type='submit' className='btn' disabled={!draft.match.trim() || !draft.value.trim()}>Add</button>
      </form>
      {ignored.length ? (
        <>
          <h3 className='small-title'>Never a stamp</h3>
          <p className='note'>You said no to these. {ignored.map((r) => <button key={r.id} type='button' className='link chip' title='Let it come back' onClick={() => void album.commit(`${r.match} may come back`, [{ t: 'rules', id: r.id, row: null }])}>{r.match}</button>)}</p>
        </>
      ) : null}
    </Section>
  );
}

function Categories() {
  const { album, book } = useAlbum();
  const [name, setName] = useState('');
  const [removing, setRemoving] = useState<Category | null>(null);
  const [into, setInto] = useState('other');
  const list = [...book.categories.values()].sort((a, b) => a.position - b.position);
  const uses = (id: string) => [...book.transactions.values()].filter((t) => t.categoryId === id || t.splits?.some((s) => s.categoryId === id)).length;
  return (
    <Section title='Categories'>
      <ul className='category-list'>
        {list.map((c) => (
          <li key={c.id}>
            <input className='input' aria-label={`Name of ${c.name}`} key={c.updatedAt} defaultValue={c.name} maxLength={60} onBlur={(e) => { const value = e.target.value.trim(); if (value && value !== c.name) void album.commit(`Renamed ${c.name}`, [{ t: 'categories', id: c.id, row: { ...c, name: value } }]); }} />
            {c.kind === 'spend' && c.id !== 'other' ? <button type='button' className='link' aria-label={`Remove ${c.name}`} onClick={() => { setInto('other'); setRemoving(c); }}>Remove</button> : <span />}
          </li>
        ))}
      </ul>
      <form className='inline-form' style={{ marginTop: 14 }} noValidate onSubmit={(e) => { e.preventDefault(); if (!name.trim()) return; const id = newId(); void album.commit(`Added ${name.trim()}`, [{ t: 'categories', id, row: { id, updatedAt: 0, name: name.trim(), kind: 'spend', position: Math.min(999, Math.max(0, ...list.map((c) => c.position)) + 1) } }]); setName(''); }}>
        <Field label='A new category'><input className='input' value={name} maxLength={60} onChange={(e) => setName(e.target.value)} /></Field>
        <button type='submit' className='btn' disabled={!name.trim()}>Add</button>
      </form>
      <Modal open={removing !== null} onClose={() => setRemoving(null)} title={`Remove ${removing?.name ?? ''}`}>
        {removing ? (
          <div className='form'>
            <Field label={`Move its ${plural(uses(removing.id), 'transaction')} to`}><CategorySelect value={into} onChange={setInto} /></Field>
            <button type='button' className='btn btn-danger' disabled={into === removing.id} onClick={() => {
              const swap = (id: string) => (id === removing.id ? into : id);
              const changes: Change[] = [{ t: 'categories', id: removing.id, row: null }];
              for (const t of book.transactions.values()) if (t.categoryId === removing.id || t.splits?.some((s) => s.categoryId === removing.id)) changes.push({ t: 'transactions', id: t.id, row: { ...t, categoryId: swap(t.categoryId), splits: t.splits?.map((s) => ({ ...s, categoryId: swap(s.categoryId) })) ?? null } });
              for (const s of book.subscriptions.values()) if (s.categoryId === removing.id) changes.push({ t: 'subscriptions', id: s.id, row: { ...s, categoryId: into } });
              for (const b of book.bills.values()) if (b.categoryId === removing.id) changes.push({ t: 'bills', id: b.id, row: { ...b, categoryId: into } });
              void album.commit(`Removed ${removing.name}`, changes);
              setRemoving(null);
            }}>Move them and remove it</button>
          </div>
        ) : null}
      </Modal>
    </Section>
  );
}

function Looks() {
  const [sound, setOn] = useState(() => (typeof window === 'undefined' ? true : soundOn()));
  return (
    <Section title='Light and sound'>
      <ThemeSwitch />
      <label className='check' style={{ marginTop: 10 }}><input type='checkbox' checked={sound} onChange={(e) => { setSound(e.target.checked); setOn(e.target.checked); if (e.target.checked) thump(); }} /> A thump when a postmark lands</label>
    </Section>
  );
}

function Data() {
  const { album, book, today, mode } = useAlbum();
  const input = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState('');
  const [asking, setAsking] = useState<'empty' | 'sample' | null>(null);
  const live = [...book.subscriptions.values()].filter((s) => s.status === 'active' || s.status === 'trial').length;
  return (
    <Section title='Your data' note='Take everything with you at any time. The JSON file can be opened here again.'>
      <div className='row-actions' style={{ marginTop: 0 }}>
        <button type='button' className='btn' onClick={() => save(`tuppence-${today}.zip`, 'application/zip', toCsvZip(book))}>Export as CSV</button>
        <button type='button' className='btn' onClick={() => save(`tuppence-${today}.json`, 'application/json', toJson(book))}>Export as JSON</button>
        <button type='button' className='btn' onClick={() => input.current?.click()}>Open a JSON export</button>
        <input ref={input} type='file' accept='.json,application/json' className='sr-only' tabIndex={-1} aria-hidden onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          void file.text().then((text) => album.replaceBook(`Opened ${file.name}`, fromJson(text), mode === 'account' ? 'account' : 'own')).then(() => setMessage('Your export is open. It replaced what was here.'), (error: unknown) => setMessage(error instanceof Error ? error.message : 'This file could not be opened.'));
        }} />
      </div>
      {message ? <p className='note' role='status' style={{ marginTop: 10 }}>{message}</p> : null}
      <h3 className='small-title'>Renewals in your calendar</h3>
      <p className='note'>A calendar file with {plural(live, 'renewal')} and a reminder 3 days before each. Open it in any calendar app.</p>
      <div className='row-actions' style={{ marginTop: 10 }}><button type='button' className='btn' disabled={!live} onClick={() => save('tuppence-renewals.ics', 'text/calendar', toCalendar(book, today))}>Download the calendar file</button></div>
      <h3 className='small-title'>Start over</h3>
      <div className='row-actions' style={{ marginTop: 0 }}>
        <button type='button' className='btn' onClick={() => (mode === 'sample' ? void album.startEmpty() : setAsking('empty'))}>{mode === 'sample' ? 'Start with my own' : 'Empty the album'}</button>
        {mode === 'account' ? null : <button type='button' className='btn' onClick={() => (mode === 'sample' ? void album.openSample() : setAsking('sample'))}>{mode === 'sample' ? 'Reset the sample' : 'Open the sample album'}</button>}
      </div>
      <Confirm open={asking !== null} title={asking === 'empty' ? 'Empty the album?' : 'Open the sample?'} action={asking === 'empty' ? 'Empty it' : 'Open the sample'} onClose={() => setAsking(null)} onYes={() => void (asking === 'empty' ? album.startEmpty() : album.openSample())}>
        <p>This takes everything out of the album that is here now. You can undo it until you close the page. Export it first to be safe.</p>
      </Confirm>
    </Section>
  );
}
