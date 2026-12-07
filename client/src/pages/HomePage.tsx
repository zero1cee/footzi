import React from 'react';
import { HeroSection } from '@/components/home/HeroSection';
import { FeaturedCollections } from '@/components/home/FeaturedCollections';
import { NewArrivalsGrid } from '@/components/home/NewArrivalsGrid';
import { AgraHeritageBanner } from '@/components/home/AgraHeritageBanner';
import { CraftsmanshipStory } from '@/components/home/CraftsmanshipStory';
import { TrustFeatures } from '@/components/home/TrustFeatures';
import { useDocumentMeta, DEFAULT_TITLE, DEFAULT_DESCRIPTION } from '@/hooks/useDocumentMeta';
import { SUPPORT_EMAIL } from '@/lib/utils';

export const HomePage: React.FC = () => {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://footzi.in';

  useDocumentMeta({
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
    canonicalUrl: `${origin}/`,
    image: `${origin}/og-image.png`,
    type: 'website',
    jsonLd: {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'Organization',
          '@id': `${origin}/#organization`,
          name: 'Footzi',
          legalName: 'FOOTZI LUXURY FOOTWEAR PRIVATE LIMITED',
          url: `${origin}/`,
          logo: {
            '@type': 'ImageObject',
            url: `${origin}/logo.png`,
            width: 512,
            height: 512,
          },
          description:
            'Footzi is an Indian footwear brand crafting trendy sneakers, loafers, oxfords, boots and slip-ons from full-grain leather in Agra.',
          email: SUPPORT_EMAIL,
          telephone: '+91-562-284-9000',
          address: {
            '@type': 'PostalAddress',
            streetAddress: 'Taj Nagari Phase II, Fatehabad Road',
            addressLocality: 'Agra',
            addressRegion: 'Uttar Pradesh',
            postalCode: '282001',
            addressCountry: 'IN',
          },
          contactPoint: {
            '@type': 'ContactPoint',
            contactType: 'customer service',
            email: SUPPORT_EMAIL,
            telephone: '+91-562-284-9000',
            areaServed: 'IN',
            availableLanguage: ['en'],
          },
        },
        {
          '@type': 'WebSite',
          '@id': `${origin}/#website`,
          name: 'Footzi',
          alternateName: ['Footzi India', 'Footzi Shoes', 'Footzi Sneakers'],
          url: `${origin}/`,
          publisher: { '@id': `${origin}/#organization` },
          potentialAction: {
            '@type': 'SearchAction',
            target: {
              '@type': 'EntryPoint',
              urlTemplate: `${origin}/shop?search={search_term_string}`,
            },
            'query-input': 'required name=search_term_string',
          },
        },
      ],
    },
  });

  return (
    <div className="animate-fade-in">
      <HeroSection />
      <FeaturedCollections />
      <NewArrivalsGrid />
      <AgraHeritageBanner />
      <CraftsmanshipStory />
      <TrustFeatures />
    </div>
  );
};
