import express from "express";
import cors from "cors";
import apiRoutes from "./routes";
import { errorMiddleware, notFoundMiddleware } from "./middlewares/error.middleware";

/**
 * Application Express, sans connexion à la base : server.ts se connecte à
 * MongoDB puis démarre l'écoute ; les tests se connectent à leur propre base.
 */
const app = express();

app.use(cors());
app.use(express.json());

app.use("/api", apiRoutes);
app.use("/api", notFoundMiddleware);

app.use(errorMiddleware);

export default app;
