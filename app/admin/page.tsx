import AdminClient from './admin-client';
import './admin.css';

export const metadata = {
  title: 'Booking Admin | CreatorX Media House',
  robots: { index: false, follow: false },
};

export default function AdminPage() {
  return <main className="cx-admin-page"><AdminClient /></main>;
}
