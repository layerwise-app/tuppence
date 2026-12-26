import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { AuthPage } from '~/components/album/AuthPage';
import { Field } from '~/components/album/ui';
import { track } from '~/lib/analytics';
import { authClient } from '~/lib/auth-client';
import { useClient } from '~/store/client';
import { seo } from '~/utils/seo';

export const Route = createFileRoute('/sign-in')({
  head: () => seo({ title: 'Sign in | Tuppence', noindex: true }),
  component: SignInPage
});

function SignInPage() {
  const client = useClient();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (!email.trim() || !password) return setError('Type your email address and your password.');
    setBusy(true);
    const result = await authClient.signIn.email({ email: email.trim(), password });
    if (result.error) {
      setBusy(false);
      return setError(result.error.status === 429 ? (result.error.message ?? 'Too many tries. Try again later.') : result.error.status ? "That address and password don't match." : 'No connection. Try again when you are online.');
    }
    track('login_completed', { method: 'password' });
    try {
      const { user } = result.data;
      await client.enter({ id: user.id, name: user.name, email: user.email, emailVerified: user.emailVerified });
      await navigate({ to: '/' });
    } catch {
      setBusy(false);
      setError('You are signed in, but the album did not open. Try again.');
    }
  };
  return (
    <AuthPage title='Sign in' lede='Your album opens the way you left it.'>
      <form className='form' noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <Field label='Email'><input className='input' type='email' autoComplete='email' maxLength={254} value={email} onChange={(e) => { setEmail(e.target.value); setError(''); }} /></Field>
        <Field label='Password'><input className='input' type='password' autoComplete='current-password' maxLength={128} value={password} onChange={(e) => { setPassword(e.target.value); setError(''); }} /></Field>
        {error ? <p className='field-error' role='alert'>{error}</p> : null}
        <button type='submit' className='btn btn-primary' disabled={busy}>{busy ? 'Opening your album' : 'Sign in'}</button>
        <p className='note'><Link to='/forgot-password' className='link'>Forgot your password?</Link></p>
        <p className='note'>New here? <Link to='/sign-up' className='link'>Sign up</Link>, or just <Link to='/' className='link'>use it without an account</Link>.</p>
      </form>
    </AuthPage>
  );
}
