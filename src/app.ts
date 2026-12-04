import express from "express";
import cors from "cors";
import apiRoutes from "./routes/index.js";
import { errorMiddleware, notFoundMiddleware } from "./middlewares/error.middleware.js";
import {
  requestLogger,
  sanitizeBody,
  securityHeaders,
} from "./middlewares/security.middleware.js";

/**
 * Application Express, sans connexion à la base : server.ts se connecte à
 * MongoDB puis démarre l'écoute ; les tests importent `app` sans ouvrir de port.
 *
 * Les middlewares s'exécutent dans l'ordre où ils sont déclarés :
 *   1. tiers      : helmet (en-têtes de sécurité), morgan (journal), cors ;
 *   2. intégrés   : express.json (corps JSON, 100 ko au plus) ;
 *   3. applicatif : assainissement du corps contre l'injection NoSQL ;
 *   4. routeur    : /api (chaque routeur ajoute ses propres middlewares) ;
 *   5. 404 puis gestion des erreurs (4 paramètres : err, req, res, next).
 */
const app = express();

app.disable("x-powered-by");

app.use(securityHeaders);
app.use(requestLogger);
app.use(cors());
app.use(express.json({ limit: "100kb" }));
app.use(sanitizeBody);

app.use("/api", apiRoutes);
app.use("/api", notFoundMiddleware);

app.use(errorMiddleware);

export default app;
