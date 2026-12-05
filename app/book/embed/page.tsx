import BookingClient from '../booking-client';
import '../booking.css';

export const metadata = {
  title: 'Book a Discovery Call | CreatorX Media House',
  robots: { index: false, follow: false },
};

export default function BookingEmbedPage() {
  return <main className="cx-book-page cx-book-page-embed"><BookingClient embedded /></main>;
}
