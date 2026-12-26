import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { toast } from 'sonner';
import { AuthPage } from '~/components/album/AuthPage';
import { Field } from '~/components/album/ui';
import { track } from '~/lib/analytics';
import { authClient } from '~/lib/auth-client';
import { plural } from '~/lib/dates';
import { useAlbum, useClient } from '~/store/client';
import { seo } from '~/utils/seo';

export const Route = createFileRoute('/sign-up')({
  head: () => seo({ title: 'Sign up | Tuppence', noindex: true }),
  component: SignUpPage
});

function SignUpPage() {
  const client = useClient();
  const { album, book, mode, ready } = useAlbum();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [bring, setBring] = useState(true);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const errors = {
    name: form.name.trim() ? '' : 'Type your name.',
    email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim()) ? '' : 'Type your email address.',
    password: form.password.length >= 8 ? '' : 'Use at least 8 characters.'
  };
  const submit = async () => {
    setTried(true);
    setError('');
    if (errors.name || errors.email || errors.password) return;
    setBusy('Making your account');
    const result = await authClient.signUp.email({ name: form.name.trim(), email: form.email.trim(), password: form.password });
    if (result.error) {
      setBusy('');
      return setError(result.error.status === 429 ? (result.error.message ?? 'Too many tries. Try again later.') : result.error.code?.startsWith('USER_ALREADY_EXISTS') ? 'This address has an account already. Sign in instead.' : result.error.status ? (result.error.message ?? 'That did not work.') : 'No connection. Your album is still safe in this browser.');
    }
    track('signup_completed', { method: 'password' });
    try {
      if (!bring) { await album.startEmpty(); toast.dismiss(); }
      setBusy('Moving your album in');
      const { user } = result.data;
      await client.enter({ id: user.id, name: user.name, email: user.email, emailVerified: user.emailVerified });
      await navigate({ to: '/' });
    } catch {
      setBusy('');
      setError('Your account is ready, but the album has not moved in yet. Open Home and it continues by itself.');
    }
  };
  const field = (name: keyof typeof form) => ({ value: form[name], onChange: (e: React.ChangeEvent<HTMLInputElement>) => { setForm({ ...form, [name]: e.target.value }); setError(''); } });
  return (
    <AuthPage title='Sign up' lede='The same album, on all your devices. It stays yours: export it or delete it whenever you like.'>
      <form className='form' noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <Field label='Name' error={tried ? errors.name : ''}><input className='input' autoComplete='name' maxLength={80} {...field('name')} /></Field>
        <Field label='Email' error={tried ? errors.email : ''}><input className='input' type='email' autoComplete='email' maxLength={254} {...field('email')} /></Field>
        <Field label='Password' error={tried ? errors.password : ''} hint='At least 8 characters.'><input className='input' type='password' autoComplete='new-password' maxLength={128} {...field('password')} /></Field>
        {ready ? (
          <fieldset className='bring'>
            <legend className='field-label'>What goes into the account?</legend>
            <label className='check'><input type='radio' name='bring' checked={bring} onChange={() => setBring(true)} /> {mode === 'sample' ? 'The sample album that is open now' : 'The album in this browser'}, with {plural(book.transactions.size, 'transaction')}</label>
            <label className='check'><input type='radio' name='bring' checked={!bring} onChange={() => setBring(false)} /> Nothing, start empty</label>
          </fieldset>
        ) : null}
        {error ? <p className='field-error' role='alert'>{error}</p> : null}
        <button type='submit' className='btn btn-primary' disabled={!!busy}>{busy || 'Sign up'}</button>
        <p className='note'>Have an account? <Link to='/sign-in' className='link'>Sign in</Link></p>
      </form>
    </AuthPage>
  );
}
