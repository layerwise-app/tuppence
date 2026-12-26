/** A 2 on a stamp with its corner turned over. */
export function Logo({ size = 32 }: { size?: number }) {
  return <img src='/logo.svg' width={size} height={size} alt='' className='logo' />;
}
