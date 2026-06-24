import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

// Simple, dependency-free logo source (Clearbit-style by domain).
const logo = (domain: string) => `https://logo.clearbit.com/${domain}`;

const SYSTEM_CATEGORIES = [
  { name: 'Streaming & Entertainment', icon: 'tv', color: '#6366f1' },
  { name: 'AI & Productivity', icon: 'sparkles', color: '#10b981' },
  { name: 'Software & SaaS', icon: 'code', color: '#3b82f6' },
  { name: 'Domains & Hosting', icon: 'globe', color: '#f59e0b' },
  { name: 'Music & Audio', icon: 'music', color: '#ec4899' },
  { name: 'Cloud & Storage', icon: 'cloud', color: '#0ea5e9' },
  { name: 'News & Reading', icon: 'newspaper', color: '#8b5cf6' },
  { name: 'Utilities & Mobile', icon: 'smartphone', color: '#14b8a6' },
  { name: 'Finance & Insurance', icon: 'wallet', color: '#22c55e' },
  { name: 'Health & Fitness', icon: 'heart', color: '#ef4444' },
  { name: 'Other', icon: 'tag', color: '#64748b' },
];

// catalog: vendor -> { domain, category, alternativesBySlug, avgUsd }
const VENDORS: Array<{
  name: string;
  slug: string;
  domain: string;
  category: string;
  website?: string;
  averageMonthlyUsd?: number;
  alternatives?: string[];
}> = [
  // Streaming
  { name: 'Netflix', slug: 'netflix', domain: 'netflix.com', category: 'Streaming & Entertainment', averageMonthlyUsd: 15.49, alternatives: ['hulu', 'disney-plus', 'prime-video'] },
  { name: 'Disney+', slug: 'disney-plus', domain: 'disneyplus.com', category: 'Streaming & Entertainment', averageMonthlyUsd: 13.99, alternatives: ['netflix', 'hulu'] },
  { name: 'Hulu', slug: 'hulu', domain: 'hulu.com', category: 'Streaming & Entertainment', averageMonthlyUsd: 7.99, alternatives: ['netflix', 'disney-plus'] },
  { name: 'Amazon Prime Video', slug: 'prime-video', domain: 'primevideo.com', category: 'Streaming & Entertainment', averageMonthlyUsd: 8.99, alternatives: ['netflix', 'hulu'] },
  { name: 'YouTube Premium', slug: 'youtube-premium', domain: 'youtube.com', category: 'Streaming & Entertainment', averageMonthlyUsd: 13.99, alternatives: ['spotify'] },
  { name: 'HBO Max', slug: 'hbo-max', domain: 'max.com', category: 'Streaming & Entertainment', averageMonthlyUsd: 15.99, alternatives: ['netflix', 'hulu'] },
  // AI & Productivity
  { name: 'Claude (Anthropic)', slug: 'claude', domain: 'anthropic.com', category: 'AI & Productivity', averageMonthlyUsd: 20, alternatives: ['chatgpt', 'gemini'] },
  { name: 'ChatGPT (OpenAI)', slug: 'chatgpt', domain: 'openai.com', category: 'AI & Productivity', averageMonthlyUsd: 20, alternatives: ['claude', 'gemini'] },
  { name: 'Google Gemini', slug: 'gemini', domain: 'gemini.google.com', category: 'AI & Productivity', averageMonthlyUsd: 19.99, alternatives: ['claude', 'chatgpt'] },
  { name: 'GitHub Copilot', slug: 'github-copilot', domain: 'github.com', category: 'AI & Productivity', averageMonthlyUsd: 10, alternatives: ['claude'] },
  { name: 'Notion', slug: 'notion', domain: 'notion.so', category: 'AI & Productivity', averageMonthlyUsd: 10, alternatives: ['notion'] },
  // Software / SaaS
  { name: 'Adobe Creative Cloud', slug: 'adobe-cc', domain: 'adobe.com', category: 'Software & SaaS', averageMonthlyUsd: 59.99, alternatives: ['figma'] },
  { name: 'Figma', slug: 'figma', domain: 'figma.com', category: 'Software & SaaS', averageMonthlyUsd: 15 },
  { name: 'Microsoft 365', slug: 'microsoft-365', domain: 'microsoft.com', category: 'Software & SaaS', averageMonthlyUsd: 9.99, alternatives: ['google-workspace'] },
  { name: 'Google Workspace', slug: 'google-workspace', domain: 'workspace.google.com', category: 'Software & SaaS', averageMonthlyUsd: 7.2, alternatives: ['microsoft-365'] },
  { name: 'Slack', slug: 'slack', domain: 'slack.com', category: 'Software & SaaS', averageMonthlyUsd: 8.75 },
  { name: 'Vercel', slug: 'vercel', domain: 'vercel.com', category: 'Software & SaaS', averageMonthlyUsd: 20 },
  // Domains & Hosting
  { name: 'Namecheap', slug: 'namecheap', domain: 'namecheap.com', category: 'Domains & Hosting', averageMonthlyUsd: 1.5, alternatives: ['cloudflare', 'godaddy'] },
  { name: 'GoDaddy', slug: 'godaddy', domain: 'godaddy.com', category: 'Domains & Hosting', averageMonthlyUsd: 1.99, alternatives: ['namecheap', 'cloudflare'] },
  { name: 'Cloudflare', slug: 'cloudflare', domain: 'cloudflare.com', category: 'Domains & Hosting', averageMonthlyUsd: 1.25, alternatives: ['namecheap', 'godaddy'] },
  { name: 'DigitalOcean', slug: 'digitalocean', domain: 'digitalocean.com', category: 'Domains & Hosting', averageMonthlyUsd: 12 },
  // Music
  { name: 'Spotify', slug: 'spotify', domain: 'spotify.com', category: 'Music & Audio', averageMonthlyUsd: 11.99, alternatives: ['apple-music', 'youtube-premium'] },
  { name: 'Apple Music', slug: 'apple-music', domain: 'music.apple.com', category: 'Music & Audio', averageMonthlyUsd: 10.99, alternatives: ['spotify'] },
  // Cloud & Storage
  { name: 'Google One', slug: 'google-one', domain: 'one.google.com', category: 'Cloud & Storage', averageMonthlyUsd: 1.99, alternatives: ['dropbox', 'icloud'] },
  { name: 'Dropbox', slug: 'dropbox', domain: 'dropbox.com', category: 'Cloud & Storage', averageMonthlyUsd: 11.99, alternatives: ['google-one', 'icloud'] },
  { name: 'iCloud+', slug: 'icloud', domain: 'icloud.com', category: 'Cloud & Storage', averageMonthlyUsd: 2.99, alternatives: ['google-one', 'dropbox'] },
  // News
  { name: 'The New York Times', slug: 'nyt', domain: 'nytimes.com', category: 'News & Reading', averageMonthlyUsd: 17 },
  { name: 'Medium', slug: 'medium', domain: 'medium.com', category: 'News & Reading', averageMonthlyUsd: 5 },
];

async function main() {
  console.log('Seeding system categories…');
  const categoryByName = new Map<string, string>();
  for (const c of SYSTEM_CATEGORIES) {
    // Compound unique (userId, name) with a null userId is not reliably
    // matchable via upsert, so find-or-create explicitly.
    const existing = await prisma.category.findFirst({
      where: { name: c.name, isSystem: true, userId: null },
    });
    const cat =
      existing ??
      (await prisma.category.create({ data: { ...c, isSystem: true } }));
    categoryByName.set(c.name, cat.id);
  }

  console.log('Seeding vendor catalog…');
  // First pass: upsert vendors without alternatives.
  for (const v of VENDORS) {
    await prisma.vendor.upsert({
      where: { slug: v.slug },
      update: {
        name: v.name,
        logoUrl: logo(v.domain),
        website: v.website ?? `https://${v.domain}`,
        defaultCategoryId: categoryByName.get(v.category) ?? null,
        averageMonthlyUsd: v.averageMonthlyUsd ?? null,
      },
      create: {
        name: v.name,
        slug: v.slug,
        logoUrl: logo(v.domain),
        website: v.website ?? `https://${v.domain}`,
        defaultCategoryId: categoryByName.get(v.category) ?? null,
        averageMonthlyUsd: v.averageMonthlyUsd ?? null,
      },
    });
  }

  // Second pass: connect alternatives now that all vendors exist.
  for (const v of VENDORS) {
    if (!v.alternatives?.length) continue;
    const alts = v.alternatives.filter((slug) => slug !== v.slug);
    await prisma.vendor.update({
      where: { slug: v.slug },
      data: { alternatives: { set: alts.map((slug) => ({ slug })) } },
    });
  }

  console.log(`Seeded ${SYSTEM_CATEGORIES.length} categories and ${VENDORS.length} vendors.`);

  const defaultModelId =
    process.env.AI_MODEL ?? 'anthropic/claude-haiku-4.5';
  const existingModel = await prisma.aiModel.findUnique({
    where: { providerModelId: defaultModelId },
  });
  if (!existingModel) {
    await prisma.aiModel.updateMany({ data: { isActive: false } });
    await prisma.aiModel.create({
      data: {
        providerModelId: defaultModelId,
        displayName: 'Claude Haiku 4.5',
        inputPricePerMillion: 1.0,
        outputPricePerMillion: 5.0,
        cacheReadPricePerMillion: 0.1,
        cacheWritePricePerMillion: 1.25,
        isActive: true,
      },
    });
    console.log(`Seeded active AI model: ${defaultModelId}`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
