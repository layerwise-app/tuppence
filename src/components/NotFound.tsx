import { Link } from '@tanstack/react-router';
import { AuthPage } from './album/AuthPage';

export function NotFound() {
  return (
    <AuthPage title='No page here' lede='This leaf is not in the album. The address may have a typo.'>
      <Link to='/' className='btn btn-primary'>Go to Home</Link>
    </AuthPage>
  );
}
