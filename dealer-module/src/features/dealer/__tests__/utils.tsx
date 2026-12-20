import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { DealerRoutes } from '../DealerRoutes';

export const ROUTER_FLAGS = { v7_startTransition: true, v7_relativeSplatPath: true } as const;

export function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]} future={ROUTER_FLAGS}>
      <Routes>
        <Route path="/dealer/*" element={<DealerRoutes />} />
      </Routes>
    </MemoryRouter>,
  );
}

export function signedInAs(id: string) {
  localStorage.setItem('bulkbuy.dealer.session', JSON.stringify(id));
}

export const heading = (name: string | RegExp, level = 1) => screen.findByRole('heading', { name, level });
