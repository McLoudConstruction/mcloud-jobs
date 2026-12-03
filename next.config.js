/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // PDF libraries used by /api/plans/*. Loaded from node_modules at runtime instead of being
  // bundled, which is how they are designed to run on a server.
  experimental: { serverComponentsExternalPackages: ['pdf-lib', 'unpdf'] },
  // The app does not use next/image, so the image optimizer stays switched off.
  images: { unoptimized: true },
  poweredByHeader: false,
};

// Only this site may put its pages in a frame, browsers may not guess file
// types, and other sites only learn the domain a visitor came from.
nextConfig.headers = async () => [
  {
    source: '/:path*',
    headers: [
      { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
      { key: 'Content-Security-Policy', value: "frame-ancestors 'self'; object-src 'none'; base-uri 'self'" },
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    ],
  },
];

// The old standalone customer portal (/portal and /portal/dashboard) was retired
// in favour of /customerportal. Old bookmarks and emails land there instead of a 404.
nextConfig.redirects = async () => [
  { source: '/customerportal/dashboard', destination: '/customerportal/projects', permanent: false },
  { source: '/portal', destination: '/customerportal', permanent: true },
  { source: '/portal/:path*', destination: '/customerportal', permanent: true },
  // Pages removed in favour of Projects. Exact paths only: the price book, job
  // kits, sales routes and the sketch tool under these addresses stay.
  { source: '/sales', destination: '/jobs/leads', permanent: false },
  { source: '/estimating', destination: '/jobs?view=estimating', permanent: false },
  { source: '/material-selections', destination: '/jobs', permanent: false },
  { source: '/floorplan', destination: '/jobs', permanent: false },
];

module.exports = nextConfig;
