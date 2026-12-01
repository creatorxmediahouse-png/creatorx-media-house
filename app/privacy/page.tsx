import type { Metadata } from 'next';

const url = 'https://www.creatorxmediahouse.com/privacy';
export const metadata: Metadata = {
  title: 'Website privacy policy | CreatorX Media House',
  description: 'How CreatorX Media House handles website enquiries, appointment details and requests about personal information.',
  alternates: { canonical: url },
  openGraph: { title: 'Website privacy policy | CreatorX Media House', url, images: ['https://www.creatorxmediahouse.com/assets/icon-512.png'] }
};

export default function Privacy() {
  return <main style={{maxWidth:700,margin:'3rem auto',padding:'0 1.5rem',fontFamily:'system-ui',lineHeight:1.65}}>
    <nav aria-label="Breadcrumb"><a href="/">Home</a> / Privacy policy</nav>
    <h1>Website privacy policy</h1>
    <p>CreatorX Media House uses the details you submit to respond to studio enquiries and arrange appointments.</p>
    <h2>Enquiries and bookings</h2>
    <p>The project form asks for your name, email and brief. You can include services and a budget. The form uses Formspree to deliver enquiries. The question form uses FormSubmit. Appointment reservations use Upstash to store your selected time and contact details.</p>
    <h2>Website services</h2>
    <p>Vercel hosts the site. Some pages load fonts from Google Fonts and map resources from jsDelivr. These providers receive the network information needed to deliver their files, including your IP address. Following a booking link to Cal.com opens its scheduling service.</p>
    <h2>Questions about your information</h2>
    <p>To ask about information you submitted or request a correction or deletion, contact <a href="mailto:hello@creatorxmedia.com">hello@creatorxmedia.com</a>.</p>
  </main>;
}
