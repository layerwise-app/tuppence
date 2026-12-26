import { Link, useRouter } from '@tanstack/react-router';

/** Shown when a page breaks. It never prints the error, which may hold data. */
export function DefaultCatchBoundary() {
  const router = useRouter();
  return (
    <div className='desk'>
      <div className='leaf'>
        <main id='main' className='leaf-inner'>
          <h1 className='modal-title'>This page didn't open</h1>
          <p className='lede'>Your album is safe where it is kept. Try the page again, or go back to Home.</p>
          <div className='row-actions'>
            <button type='button' className='btn btn-primary' onClick={() => void router.invalidate()}>Try again</button>
            <Link to='/' className='btn'>Go to Home</Link>
          </div>
        </main>
      </div>
    </div>
  );
}
