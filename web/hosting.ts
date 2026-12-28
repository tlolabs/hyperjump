// Link preview crawlers need an absolute URL before any JavaScript runs.
// The portable ZIP can be served anywhere without sending players to another edition.
const archive = 'https://raw.githubusercontent.com/tlolabs/hyperjump/refs/heads/archive/v1/packaging/web/';

export function shareMetadata(html: string, publicUrl = ''): string {
  let base = archive;
  if (publicUrl) {
    const url = new URL(publicUrl);
    if (!/^https?:\/\/[^/]/i.test(publicUrl) || publicUrl.split('/')[2].endsWith(':') ||
        /[?#\\\s\x00-\x1f]/.test(publicUrl) ||
        url.username || url.password || url.port === '0') {
      throw new Error('HYPER_JUMP_PUBLIC_URL must be an HTTP(S) directory without credentials, query or fragment');
    }
    url.pathname = url.pathname.replace(/\/*$/, '/');
    base = url.href.replaceAll('&', '&amp;');
    html = html.replace('</head>', () => `  <link rel="canonical" href="${base}" />\n` +
      `    <meta property="og:url" content="${base}" />\n  </head>`);
  }
  return html.replaceAll('content="share-card.png"', () => `content="${base}share-card.png"`);
}
