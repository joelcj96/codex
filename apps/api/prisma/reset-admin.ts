import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcrypt';

const prisma = new PrismaClient();

async function main() {
  const hash = await bcrypt.hash('joelantita1996', 10);
  
  const admin = await prisma.user.upsert({
    where: { email: 'joel@gmail.com' },
    update: { passwordHash: hash, role: 'ADMIN' },
    create: {
      email: 'joel@gmail.com',
      displayName: 'Joel Admin',
      passwordHash: hash,
      role: 'ADMIN',
    },
  });
  
  // Also clear any lockout
  await prisma.failedLogin.deleteMany({
    where: { userId: admin.id },
  });
  
  console.log(`Admin ready: ${admin.email}`);
  console.log('Password: joelantita1996');
}

main().catch(console.error).finally(() => prisma.$disconnect());
