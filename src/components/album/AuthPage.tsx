import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { theme } from '~/config/tuppence';
import { Logo } from './Logo';
import { Footer } from './Shell';
import { Engraving, Paper } from './stamp';

/** A quiet page with 1 form, and a large stamp beside it. */
export function AuthPage({ title, lede, children }: { title: string; lede: ReactNode; children: ReactNode }) {
  return (
    <div className='desk'>
      <div className='top'><Link to='/' className='wordmark'><Logo size={34} /><span>Tuppence</span></Link><Link to='/' className='btn btn-quiet'>Back to the album</Link></div>
      <div className='leaf'>
        <main id='main' className='leaf-inner auth'>
          <div className='auth-form'><h1>{title}</h1><p className='lede'>{lede}</p>{children}</div>
          <div className='auth-art' aria-hidden>
            <span className='stamp' style={{ width: 300, height: 366 }}>
              <Paper w={300} h={366} />
              <Engraving picture='padlock' ink={theme.inks.blue} w={252} h={318} lines={58} style={{ left: 24, top: 24, outline: `1.5px solid ${theme.inks.blue}`, outlineOffset: 3 }} />
            </span>
          </div>
        </main>
      </div>
      <Footer />
    </div>
  );
}
