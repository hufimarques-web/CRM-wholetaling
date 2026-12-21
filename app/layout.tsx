import type { Metadata } from 'next';
import { Plus_Jakarta_Sans, Outfit } from 'next/font/google';
import './globals.css';

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
  weight: ['300', '400', '500', '600', '700', '800'],
});

const outfit = Outfit({
  subsets: ['latin'],
  variable: '--font-display',
  display: 'swap',
  weight: ['300', '400', '500', '600', '700', '800', '900'],
});

const monogram = "data:image/svg+xml," + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#241A12"/><text x="32" y="46" font-family="Georgia,serif" font-size="46" text-anchor="middle" fill="#F4ECDF">Q</text></svg>'
);

export const metadata: Metadata = {
  title: 'QAMAR Properties | CRM Comercial',
  description: 'Angariação, avaliações, imóveis, compradores e parceiros da QAMAR Properties na Região de Aveiro.',
  icons: { icon: { url: monogram, type: 'image/svg+xml' } }
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="pt-PT" className={`${plusJakartaSans.variable} ${outfit.variable}`}>
      <body className="font-sans antialiased bg-[#F4ECDF] text-stone-900 selection:bg-[#dbc4a6] selection:text-stone-900">
        {children}
      </body>
    </html>
  );
}
