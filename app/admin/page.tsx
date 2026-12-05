import AdminClient from './admin-client';
import './admin.css';
import { redirect } from 'next/navigation';

export const metadata = {
  title: 'Booking Admin | CreatorX Media House',
  robots: { index: false, follow: false },
};

type AdminPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function AdminPage({ searchParams }: AdminPageProps) {
  const params = await searchParams;
  const hasUtmParams = Object.keys(params).some((key) =>
    key.toLowerCase().startsWith('utm_')
  );

  if (hasUtmParams) {
    const cleanParams = new URLSearchParams();

    for (const [key, value] of Object.entries(params)) {
      if (key.toLowerCase().startsWith('utm_') || value === undefined) continue;

      for (const item of Array.isArray(value) ? value : [value]) {
        cleanParams.append(key, item);
      }
    }

    const query = cleanParams.toString();
    redirect(query ? `/admin?${query}` : '/admin');
  }

  return <main className="cx-admin-page"><AdminClient /></main>;
}
