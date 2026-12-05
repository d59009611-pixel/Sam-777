import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import '../shared/styles/base.css';
import './admin.css';
import { AdminApp } from './AdminApp';
import { ApiError } from '../shared/api/client';
import { bootstrapSession } from '../shared/auth/useSession';

const qc = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 10_000, refetchOnWindowFocus: true, retry: (n, e) => !(e instanceof ApiError && e.status < 500) && n < 2 },
  },
});
void bootstrapSession();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={qc}>
      <BrowserRouter basename="/admin"><AdminApp /></BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
