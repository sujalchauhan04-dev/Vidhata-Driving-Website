import type { Metadata } from "next";
import "./globals.css";
import { SITE_NAME, SITE_URL, PHONE } from "./site";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "Vidhata Motor Driving School Porbandar | Car Driving Classes, RTO Licence Training",
    template: "%s | Vidhata Driving School Porbandar",
  },
  description:
    "Learn car driving in Porbandar with Vidhata Motor Driving School (RTO-recognized). 15-day course, 10 km driving every day, highway, traffic and parking practice, RTO test preparation. Call 9898748020.",
  keywords: [
    "driving school Porbandar",
    "car driving classes Porbandar",
    "Vidhata Motor Driving School",
    "learn car driving Porbandar",
    "RTO recognized driving school",
    "driving licence training Porbandar",
    "Rajesh Chauhan driving instructor",
  ],
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    url: "/",
    siteName: SITE_NAME,
    locale: "en_IN",
    title: "Vidhata Motor Driving School, Porbandar",
    description: "RTO-recognized car driving course in Porbandar: 15 days, 10 km every day, highway, traffic and parking practice.",
    images: [{ url: "/car-front.jpg", width: 1040, height: 780, alt: "Vidhata Motor Driving School training car" }],
  },
  twitter: { card: "summary_large_image", title: "Vidhata Motor Driving School, Porbandar", images: ["/car-front.jpg"] },
  robots: { index: true, follow: true },
  // Set GOOGLE_SITE_VERIFICATION in Vercel (Search Console "HTML tag" content value) to verify ownership.
  verification: { google: process.env.GOOGLE_SITE_VERIFICATION },
};

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "LocalBusiness",
  name: SITE_NAME,
  url: SITE_URL,
  image: `${SITE_URL}/car-front.jpg`,
  telephone: PHONE,
  description: "RTO-recognized car driving school in Porbandar, Gujarat. 15-day course with 10 km of driving every day.",
  areaServed: "Porbandar",
  address: { "@type": "PostalAddress", addressLocality: "Porbandar", addressRegion: "Gujarat", addressCountry: "IN" },
  employee: { "@type": "Person", name: "Rajesh Chauhan", jobTitle: "Driving instructor" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN">
      <body>
        {children}
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      </body>
    </html>
  );
}
