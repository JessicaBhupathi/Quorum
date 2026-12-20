import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { DealerRoutes } from './features/dealer';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes>
        {/* Merge day: add /buyer/* and /admin/* here next to the dealer routes. */}
        <Route path="/dealer/*" element={<DealerRoutes />} />
        <Route path="*" element={<Navigate to="/dealer" replace />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
);
