import type { Metadata } from "next";

const siteUrl = "https://www.creatorxmediahouse.com";
const pageUrl = `${siteUrl}/about`;

export const metadata: Metadata = {
  title: "About CreatorX Media House | Dubai Creative Studio",
  description:
    "Meet CreatorX Media House, a Dubai-based creative studio combining brand strategy, video production, social media content and performance marketing.",
  alternates: { canonical: pageUrl },
  openGraph: {
    type: "article",
    url: pageUrl,
    siteName: "CreatorX Media House",
    title: "About CreatorX Media House | Dubai Creative Studio",
    description:
      "A Dubai-based creative studio bringing strategy, production, social content and performance marketing together.",
  },
  robots: { index: true, follow: true },
};

const pageSchema = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": `${siteUrl}/#organization`,
      name: "CreatorX Media House",
      alternateName: ["CreatorX", "Creator X", "Creator X Media House"],
      url: `${siteUrl}/`,
      logo: `${siteUrl}/assets/icon-512.png`,
      email: "hello@creatorxmedia.com",
      foundingDate: "2021",
      description:
        "CreatorX Media House is a Dubai-based creative studio combining brand strategy, video production, social media content and performance marketing.",
      slogan: "We build brands that people remember — strategy, film and performance marketing under one roof.",
      address: {
        "@type": "PostalAddress",
        addressLocality: "Dubai",
        addressCountry: "AE",
      },
      areaServed: ["United Arab Emirates", "Worldwide"],
      knowsAbout: [
        "Brand strategy",
        "Video production",
        "Social media content",
        "Performance marketing",
        "Paid advertising",
        "AI content",
        "Podcast production",
        "Search engine optimisation",
        "Web design",
        "Creator campaigns",
        "Event coverage",
      ],
    },
    {
      "@type": "AboutPage",
      name: "About CreatorX Media House",
      url: pageUrl,
      description:
        "About CreatorX Media House, a Dubai-based creative studio for brand strategy, video production, social media content and performance marketing.",
      isPartOf: { "@id": `${siteUrl}/#website` },
      mainEntity: { "@id": `${siteUrl}/#organization` },
    },
  ],
};

const services = [
  {
    title: "Brand Strategy",
    description:
      "Research, positioning and creative direction to help a brand communicate with clarity and consistency.",
  },
  {
    title: "Video Production",
    description:
      "Video concepts and production designed to tell a brand story across digital channels.",
  },
  {
    title: "Social Media Content",
    description:
      "Platform-ready content that gives brands a consistent, recognisable presence.",
  },
  {
    title: "AI Content",
    description:
      "Creative content workflows that use AI as part of the production process.",
  },
  {
    title: "Performance Marketing",
    description:
      "Campaign distribution, measurement and optimisation informed by performance data.",
  },
];

const steps = [
  ["01", "Strategy & Research", "Understand the brand, audience and business objective."],
  ["02", "Creative & Production", "Turn the strategy into a clear creative idea and finished content."],
  ["03", "Distribution & Paid", "Put the work in front of the intended audience through relevant channels."],
  ["04", "Data & Optimisation", "Review performance and use the findings to improve the next cycle."],
];

export default function AboutPage() {
  return (
    <main style={{ minHeight: "100vh", background: "#0d0d0d", color: "#f5f4f2", fontFamily: "Arial, Helvetica, sans-serif" }}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(pageSchema) }}
      />
      <div style={{ maxWidth: 1120, margin: "0 auto", padding: "28px 24px 80px" }}>
        <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 20, borderBottom: "1px solid #343434", paddingBottom: 22 }}>
          <a href="/" style={{ color: "#f5f4f2", textDecoration: "none", fontWeight: 800, letterSpacing: "-0.04em", fontSize: 20 }}>
            CREATORX <span style={{ color: "#f25623" }}>MEDIA HOUSE</span>
          </a>
          <nav aria-label="Main navigation" style={{ display: "flex", gap: 20, flexWrap: "wrap" }}>
            <a href="/" style={{ color: "#d7d5d1", textDecoration: "none" }}>Home</a>
            <a href="/book" style={{ color: "#f25623", textDecoration: "none", fontWeight: 700 }}>Book a Discovery Call</a>
          </nav>
        </header>

        <section style={{ padding: "84px 0 64px", maxWidth: 900 }}>
          <p style={{ color: "#f25623", fontSize: 12, fontWeight: 700, letterSpacing: "0.2em", textTransform: "uppercase" }}>
            About CreatorX Media House
          </p>
          <h1 style={{ fontSize: "clamp(42px, 7vw, 76px)", lineHeight: 1.02, letterSpacing: "-0.055em", margin: "22px 0", maxWidth: 850 }}>
            A Dubai creative studio building brands through strategy, content and performance.
          </h1>
          <p style={{ maxWidth: 760, color: "#c7c4bf", fontSize: 19, lineHeight: 1.75 }}>
            CreatorX Media House brings brand strategy, video production, social media content and performance marketing together. We help brands turn a clear idea into creative work, distribute it to the right audience and learn from the results.
          </p>
        </section>

        <section aria-labelledby="what-we-do" style={{ borderTop: "1px solid #343434", padding: "48px 0" }}>
          <h2 id="what-we-do" style={{ fontSize: 32, letterSpacing: "-0.04em", margin: "0 0 12px" }}>What CreatorX Media House does</h2>
          <p style={{ color: "#aaa7a1", lineHeight: 1.7, maxWidth: 760, marginBottom: 30 }}>
            Our work connects the thinking behind a brand with the content people see and the campaigns that help it reach them.
          </p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 14 }}>
            {services.map((service) => (
              <article key={service.title} style={{ border: "1px solid #343434", borderRadius: 16, padding: 22, background: "#141414" }}>
                <h3 style={{ color: "#f5f4f2", fontSize: 18, margin: "0 0 10px" }}>{service.title}</h3>
                <p style={{ color: "#aaa7a1", lineHeight: 1.65, margin: 0 }}>{service.description}</p>
              </article>
            ))}
          </div>
        </section>

        <section aria-labelledby="approach" style={{ borderTop: "1px solid #343434", padding: "48px 0" }}>
          <h2 id="approach" style={{ fontSize: 32, letterSpacing: "-0.04em", margin: "0 0 24px" }}>One connected creative process</h2>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 24 }}>
            {steps.map(([number, title, description]) => (
              <article key={number}>
                <p style={{ color: "#f25623", fontWeight: 700, letterSpacing: "0.12em" }}>{number}</p>
                <h3 style={{ fontSize: 19, margin: "8px 0" }}>{title}</h3>
                <p style={{ color: "#aaa7a1", lineHeight: 1.65 }}>{description}</p>
              </article>
            ))}
          </div>
        </section>

        <section aria-labelledby="work" style={{ borderTop: "1px solid #343434", padding: "48px 0" }}>
          <h2 id="work" style={{ fontSize: 32, letterSpacing: "-0.04em", margin: "0 0 12px" }}>Creative work across industries</h2>
          <p style={{ color: "#aaa7a1", lineHeight: 1.75, maxWidth: 780 }}>
            The CreatorX Media House portfolio features creative work and concepts across luxury real estate, luxury brand launches, fintech and SaaS. Each brief calls for a different balance of strategy, visual storytelling, production and distribution.
          </p>
        </section>

        <section style={{ borderTop: "1px solid #343434", padding: "48px 0 0", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 24, flexWrap: "wrap" }}>
          <div>
            <h2 style={{ fontSize: 30, letterSpacing: "-0.04em", margin: "0 0 10px" }}>Start a conversation with CreatorX</h2>
            <p style={{ color: "#aaa7a1", margin: 0, lineHeight: 1.6 }}>Tell us about your project or book a discovery call.</p>
            <a href="mailto:hello@creatorxmedia.com" style={{ color: "#f25623", display: "inline-block", marginTop: 14 }}>hello@creatorxmedia.com</a>
          </div>
          <a href="/book" style={{ display: "inline-block", padding: "14px 22px", borderRadius: 999, background: "#f25623", color: "#160b03", fontWeight: 800, textDecoration: "none" }}>
            Book a Discovery Call
          </a>
        </section>

        <footer style={{ borderTop: "1px solid #343434", marginTop: 64, paddingTop: 22, color: "#77736e", fontSize: 13 }}>
          © 2026 CreatorX Media House · Dubai
        </footer>
      </div>
    </main>
  );
}
