import express, { type Express } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import session from "express-session";
import connectPgSimple from "connect-pg-simple";
import cookieParser from "cookie-parser";
import pg from "pg";
import router from "./routes/index.js";
import { logger } from "./lib/logger.js";
import path from "path";

declare module "express-session" {
  interface SessionData {
    userId: string;
  }
}

const PgStore = connectPgSimple(session);

export const sessionPool = new pg.Pool({ connectionString: process.env["DATABASE_URL"] });

async function ensureSessionTable() {
  await sessionPool.query(`
    CREATE TABLE IF NOT EXISTS session (
      "sid" varchar NOT NULL COLLATE "default",
      "sess" json NOT NULL,
      "expire" timestamp(6) NOT NULL,
      CONSTRAINT session_pkey PRIMARY KEY ("sid") NOT DEFERRABLE INITIALLY IMMEDIATE
    ) WITH (OIDS=FALSE);
    CREATE INDEX IF NOT EXISTS "IDX_session_expire" ON session ("expire");
  `);
}

ensureSessionTable().catch((err) => logger.error({ err }, "Failed to create session table"));

const app: Express = express();

app.set("trust proxy", 1);

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return { id: req.id, method: req.method, url: req.url?.split("?")[0] };
      },
      res(res) {
        return { statusCode: res.statusCode };
      },
    },
  }),
);

app.use(cors({ origin: true, credentials: true }));
app.use(cookieParser(process.env["SESSION_SECRET"] ?? "rizz-secret-2024"));
app.use(
  session({
    store: new PgStore({
      pool: sessionPool,
      createTableIfMissing: false,
    }),
    secret: process.env["SESSION_SECRET"] ?? "rizz-secret-2024",
    resave: false,
    saveUninitialized: false,
    cookie: {
      secure: process.env["NODE_ENV"] === "production",
      httpOnly: true,
      maxAge: 1000 * 60 * 60 * 24 * 30,
      sameSite: process.env["NODE_ENV"] === "production" ? "none" : "lax",
    },
  }),
);

app.use(express.json({ limit: "20mb" }));
app.use(express.urlencoded({ extended: true, limit: "20mb" }));

const uploadsDir = path.resolve("./uploads");
app.use("/api/uploads", express.static(uploadsDir));

app.use("/api", router);

export default app;
