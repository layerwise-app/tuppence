import { createFileRoute, Link } from '@tanstack/react-router';
import { useState } from 'react';
import { AuthPage } from '~/components/album/AuthPage';
import { Field } from '~/components/album/ui';
import { track } from '~/lib/analytics';
import { authClient } from '~/lib/auth-client';
import { seo } from '~/utils/seo';

export const Route = createFileRoute('/forgot-password')({
  head: () => seo({ title: 'Reset your password | Tuppence', noindex: true }),
  component: ForgotPasswordPage
});

function ForgotPasswordPage() {
  const [step, setStep] = useState<'email' | 'code' | 'done'>('email');
  const [form, setForm] = useState({ email: '', code: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const field = (name: keyof typeof form) => ({ value: form[name], onChange: (e: React.ChangeEvent<HTMLInputElement>) => { setForm({ ...form, [name]: e.target.value }); setError(''); } });
  const send = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) return setError('Type your email address.');
    setBusy(true);
    const { error: failed } = await authClient.emailOtp.requestPasswordReset({ email: form.email.trim() });
    setBusy(false);
    if (failed) return setError(failed.status === 429 ? (failed.message ?? 'Too many tries.') : 'The email did not go out. Try again later.');
    setStep('code');
  };
  const reset = async () => {
    if (!/^\d{6}$/.test(form.code.trim())) return setError('Type the 6 digits from the email.');
    if (form.password.length < 8) return setError('Use at least 8 characters for the password.');
    setBusy(true);
    const { error: failed } = await authClient.emailOtp.resetPassword({ email: form.email.trim(), otp: form.code.trim(), password: form.password });
    setBusy(false);
    if (failed) return setError(failed.status === 429 ? (failed.message ?? 'Too many tries.') : 'That code is wrong or too old. Send a new one.');
    track('password_reset_completed');
    setStep('done');
  };
  if (step === 'done')
    return <AuthPage title='Your password is new' lede='Other devices are signed out. Sign in with it here.'><Link to='/sign-in' className='btn btn-primary'>Sign in</Link></AuthPage>;
  return (
    <AuthPage title='Reset your password' lede={step === 'email' ? 'We send a 6-digit code to your address. It works for 5 minutes.' : `If ${form.email.trim()} has an account, a code is on its way.`}>
      <form className='form' noValidate onSubmit={(e) => { e.preventDefault(); void (step === 'email' ? send() : reset()); }}>
        {step === 'email' ? <Field label='Email'><input className='input' type='email' autoComplete='email' maxLength={254} {...field('email')} /></Field> : (
          <>
            <Field label='Code'><input className='input code' inputMode='numeric' autoComplete='one-time-code' maxLength={6} autoFocus {...field('code')} /></Field>
            <Field label='New password' hint='At least 8 characters.'><input className='input' type='password' autoComplete='new-password' maxLength={128} {...field('password')} /></Field>
          </>
        )}
        {error ? <p className='field-error' role='alert'>{error}</p> : null}
        <div className='row-actions' style={{ marginTop: 0 }}>
          <button type='submit' className='btn btn-primary' disabled={busy}>{step === 'email' ? (busy ? 'Sending' : 'Send the code') : busy ? 'Saving' : 'Save the password'}</button>
          {step === 'code' ? <button type='button' className='btn' disabled={busy} onClick={() => { setForm({ ...form, code: '' }); void send(); }}>Send a new code</button> : null}
        </div>
        <p className='note'><Link to='/sign-in' className='link'>Back to sign in</Link></p>
      </form>
    </AuthPage>
  );
}
