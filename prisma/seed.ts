/**
 * Données de démonstration : `npm run seed`.
 * Idempotent : les comptes sont créés ou mis à jour par email.
 * Mot de passe commun : BookLoop123!
 */
import bcrypt from "bcrypt";
import { prisma } from "../src/config/prisma";

const PASSWORD = "BookLoop123!";

const users = [
  { name: "Admin BookLoop", email: "admin@bookloop.test", role: "ADMIN" as const, location: "Paris" },
  { name: "Alice Martin", email: "alice@bookloop.test", role: "USER" as const, location: "Paris" },
  { name: "Bob Durand", email: "bob@bookloop.test", role: "USER" as const, location: "Paris" },
  { name: "Chloé Petit", email: "chloe@bookloop.test", role: "USER" as const, location: "Courbevoie" },
];

const books: Record<string, { title: string; author: string; genre: string; condition: string }[]> = {
  "alice@bookloop.test": [
    { title: "L'Étranger", author: "Albert Camus", genre: "Roman", condition: "Bon état" },
    { title: "Dune", author: "Frank Herbert", genre: "Science-fiction", condition: "Très bon état" },
    { title: "Sapiens", author: "Yuval Noah Harari", genre: "Essai", condition: "Bon état" },
  ],
  "bob@bookloop.test": [
    { title: "Le Petit Prince", author: "Antoine de Saint-Exupéry", genre: "Jeunesse", condition: "Comme neuf" },
    { title: "1984", author: "George Orwell", genre: "Roman", condition: "Usé" },
  ],
  "chloe@bookloop.test": [
    { title: "Clean Code", author: "Robert C. Martin", genre: "Informatique", condition: "Très bon état" },
    { title: "Fondation", author: "Isaac Asimov", genre: "Science-fiction", condition: "Bon état" },
  ],
};

async function main() {
  const passwordHash = await bcrypt.hash(PASSWORD, 12);

  for (const data of users) {
    const user = await prisma.user.upsert({
      where: { email: data.email },
      update: { role: data.role, location: data.location, isSuspended: false },
      create: { ...data, passwordHash },
    });

    for (const book of books[data.email] ?? []) {
      const exists = await prisma.book.findFirst({
        where: { ownerId: user.id, title: book.title },
      });
      if (!exists) {
        await prisma.book.create({ data: { ...book, ownerId: user.id } });
      }
    }
  }

  console.log(`Seed OK — ${users.length} comptes (mot de passe : ${PASSWORD})`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
