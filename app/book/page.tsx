import BookingClient from './booking-client';
import './booking.css';

export const metadata = {
  title: 'Book a Discovery Call | CreatorX Media House',
  description: 'Book a free 30-minute discovery call with CreatorX Media House.',
};

export default function BookPage() {
  return <main className="cx-book-page"><BookingClient /></main>;
}
