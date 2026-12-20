'use client';

import React from 'react';
import dynamic from 'next/dynamic';

const App = dynamic(() => import('../src/mediation/Workspace'), {
  ssr: false,
  loading: () => (
    <main role="status" style={{ minHeight: '100svh', display: 'grid', placeContent: 'center', textAlign: 'center', background: '#241a12', color: '#f4ecdf' }}>
      <span style={{ font: '32px Georgia, serif', letterSpacing: '.12em' }}>QAMAR</span>
      <span style={{ fontSize: 10, letterSpacing: '.32em', color: '#c6a67d', margin: '6px 0 24px' }}>PROPERTIES</span>
      <span style={{ fontSize: 14 }}>A abrir o CRM…</span>
    </main>
  )
});

export default function HomePage() {
  return <App />;
}
