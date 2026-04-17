import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  // Clear failed login record for admin
  await prisma.failedLogin.deleteMany({
    where: { user: { email: 'joel@gmail.com' } },
  });
  console.log('Admin account unlocked');
}

main().catch(console.error).finally(() => prisma.$disconnect());
