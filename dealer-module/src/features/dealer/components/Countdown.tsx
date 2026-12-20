import { useEffect, useState } from 'react';
import { timeLeft } from '../lib/format';

/** Live "time left" label that refreshes every 30 seconds. */
export function Countdown({ closesAt }: { closesAt: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);
  const left = timeLeft(closesAt, now);
  return <span className={left.urgent ? 'd-time d-time--urgent' : 'd-time'}>{left.label}</span>;
}
