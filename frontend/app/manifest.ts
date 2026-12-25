import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Weave — A world of your own',
    short_name: 'Weave',
    description: 'A little planet for everything you learn, build, and remember.',
    // No start_url on purpose: a home-screen icon then opens the page it was saved from.
    // scope keeps every page inside the installed app; without it, it would default to that page's folder.
    scope: '/',
    display: 'standalone',
    background_color: '#0b1020',
    theme_color: '#0b1020',
    icons: [{ src: '/icon', sizes: '512x512', type: 'image/png', purpose: 'any' }],
  };
}
