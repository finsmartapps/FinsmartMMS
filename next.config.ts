import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Mailbox libraries use Node-only APIs and dynamic requires; keep them out of the bundle.
  serverExternalPackages: ['imapflow', 'mailparser', 'nodemailer'],
  // The "Allow" page for Claude must never be shown inside another site.
  headers: async () => [{ source: '/oauth/consent', headers: [{ key: 'Content-Security-Policy', value: "frame-ancestors 'none'" }, { key: 'X-Frame-Options', value: 'DENY' }, { key: 'Referrer-Policy', value: 'no-referrer' }] }],
};

export default nextConfig;
