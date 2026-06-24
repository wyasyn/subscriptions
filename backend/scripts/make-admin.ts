/**
 * Promote (or demote) a user to ADMIN by email.
 *
 *   npm run make:admin -- you@example.com          # promote to ADMIN
 *   npm run make:admin -- you@example.com USER      # demote to USER
 *
 * Admin API routes (GET /users, PATCH /users/:id/role) enforce the live DB
 * role instantly via RolesGuard — no re-login needed for those endpoints.
 * The JWT role claim (and /users/me) still updates on next login or token
 * refresh (~15 min), which only affects non-guarded behavior (e.g. activity).
 */
import { PrismaClient, UserRole } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const email = process.argv[2]?.toLowerCase();
  const role = (process.argv[3]?.toUpperCase() as UserRole) ?? UserRole.ADMIN;

  if (!email) {
    console.error('Usage: npm run make:admin -- <email> [USER|ADMIN]');
    process.exit(1);
  }
  if (!Object.values(UserRole).includes(role)) {
    console.error(`Invalid role "${role}". Use USER or ADMIN.`);
    process.exit(1);
  }

  const user = await prisma.user.update({
    where: { email },
    data: { role },
    select: { id: true, email: true, role: true },
  });

  console.log(`✔ ${user.email} is now ${user.role}. Admin routes take effect immediately.`);
}

main()
  .catch((e) => {
    console.error(e.message ?? e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
