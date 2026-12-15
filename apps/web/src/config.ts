/** Brand + business constants. Placeholders are marked TODO (see docs/07-roadmap.md → Open questions). */
export const SITE = {
  name: 'FutureWeb3D', // TODO: final brand name
  tagline: '3D sections for the modern web',
  description:
    'Production-ready 3D website sections for React (hero scenes, product showcases, interactive backgrounds). Install with one command, an AI prompt, or a download.',
  cli: 'npx fw3d@latest',
  email: 'support@futureweb3d.com', // TODO: real support inbox
  legalEntity: '[Legal entity name]', // TODO: registered business name (shown in legal pages)
  address: '[Registered address, India]', // TODO
  jurisdiction: 'India',
} as const;

export const PLANS = {
  free: { name: 'Free', price: '₹0', period: 'forever' },
  // TODO: confirm price. Must match the Razorpay plan amount.
  pro: { name: 'Pro', price: '₹799', period: 'month' }, // plan id lives in the Edge Function secret RAZORPAY_PLAN_PRO_MONTHLY
} as const;

export const NAV = [
  { href: '/items', label: 'Components' },
  { href: '/docs', label: 'Docs' },
  { href: '/pricing', label: 'Pricing' },
] as const;
