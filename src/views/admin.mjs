/** The admin app is a single static shell; all data comes from authenticated /api/admin calls. */
export const adminShell = () => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Kyrox PPF · Admin</title><meta name="robots" content="noindex,nofollow,noarchive"><meta name="theme-color" content="#0c0d0f">
<link rel="icon" href="/assets/mark.svg" type="image/svg+xml"><link rel="stylesheet" href="/assets/admin/admin.css"><script type="module" src="/assets/admin/admin.js"></script></head>
<body><div id="app" class="boot"><noscript>JavaScript is required for the admin dashboard.</noscript></div><div id="toasts" role="status" aria-live="polite"></div></body></html>`
