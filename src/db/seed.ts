/**
 * Données de démonstration : `npm run seed`.
 * Idempotent : les comptes sont créés une fois (par email), les livres une fois (par titre).
 * Mot de passe commun : BookLoop123!
 */
import "dotenv/config";
import { connectToDb, disconnectFromDb } from "./mongo.js";
import { Book } from "../models/book.model.js";
import { User, type UserRole } from "../models/user.model.js";

const PASSWORD = "BookLoop123!";

const users: { name: string; email: string; role: UserRole; location: string }[] = [
  { name: "Admin BookLoop", email: "admin@bookloop.test", role: "ADMIN", location: "Paris" },
  { name: "Alice Martin", email: "alice@bookloop.test", role: "USER", location: "Paris" },
  { name: "Bob Durand", email: "bob@bookloop.test", role: "USER", location: "Paris" },
  { name: "Chloé Petit", email: "chloe@bookloop.test", role: "USER", location: "Courbevoie" },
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
  await connectToDb();

  for (const data of users) {
    let user = await User.findOne({ email: data.email });

    if (!user) {
      user = new User(data);
      user.set("password", PASSWORD);
    } else {
      user.set({ role: data.role, location: data.location, isSuspended: false });
    }

    await user.save();

    for (const book of books[data.email] ?? []) {
      if (!(await Book.exists({ ownerId: user._id, title: book.title }))) {
        await Book.create({ ...book, ownerId: user._id });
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
  .finally(() => disconnectFromDb());
