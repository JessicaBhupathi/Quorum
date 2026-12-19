import type { ReactNode } from 'react';

/** Shared frame for the login and registration pages. */
export function AuthShell({ title, intro, children }: { title: string; intro: string; children: ReactNode }) {
  return (
    <div className="d-auth">
      <aside className="d-auth__side">
        <span className="d-brand">BulkBuy <small>Dealer portal</small></span>
        <h2>Win a whole pool of buyers in one bid.</h2>
        <p>Buyers join a pool and pay a deposit. You bid a price for 5, 10, 15 and 20 buyers. The best sealed bid wins them all.</p>
      </aside>
      <main className="d-auth__main" id="dealer-main">
        <h1>{title}</h1>
        <p className="d-muted">{intro}</p>
        {children}
      </main>
    </div>
  );
}
