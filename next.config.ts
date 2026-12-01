import type { NextConfig } from 'next';

const config: NextConfig = {
  outputFileTracingIncludes: {'/': ['./site/studio.html']},
  async redirects() {
    return ['/index.html', '/studio.html', '/CreatorX%20Media%20House%20v2.dc.html'].map(source => ({
      source, destination: '/', statusCode: 301
    }));
  }
};
export default config;
