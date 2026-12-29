import {callback as notionCallback} from "./notionAuth";
import { OAuth2Client, type TokenPayload } from "google-auth-library";
import session from "express-session";
import MongoStore from "connect-mongo";
import mongoose from "mongoose";
import { randomBytes } from "node:crypto";
import type { Express, Response, Request } from "express";
import { z } from "zod";
import { production, secret, origin, audience, fail } from "./config";
import { User, Workspace, type Owner } from "./models";
declare module "express-session" {
  interface SessionData {
    userId?: string;
    csrf?: string;
    nonce?: string;
    issued?: number;
  }
}
const oauth = new OAuth2Client();
export async function googleVerify(credential: string) {
  const ticket = await oauth.verifyIdToken({ idToken: credential, audience });
  return ticket.getPayload();
}
const token = () => randomBytes(32).toString("base64url");
const cookie = production ? "__Host-clarity" : "clarity.sid";
// onrender.com is a public suffix. Sibling Render services are cross-site.
const renderClient =
  production && new URL(origin).hostname.endsWith(".onrender.com");
const basic = {
  secure: production,
  httpOnly: true,
  sameSite: renderClient ? ("none" as const) : ("lax" as const),
  path: "/",
};
export function owner(res: Response): Owner {
  return res.locals.userId;
}
export async function end(req: Request, res: Response) {
  await new Promise<void>((ok, no) =>
    req.session.destroy((err) => (err ? no(err) : ok())),
  );
  res.clearCookie(cookie, basic).sendStatus(204);
}
export function secure(
  app: Express,
  verify: typeof googleVerify = googleVerify,
) {
  app.use("/auth/google", (req, res, next) => {
    res.locals.authStage = "session_load";
    res.once("finish", () => {
      if (res.statusCode >= 400)
        console.warn("Google sign-in rejected", {
          status: res.statusCode,
          stage: res.locals.authStage,
        });
    });
    next();
  });
  app.use(
    session({
      store: MongoStore.create({
        client: mongoose.connection.getClient(),
        dbName: mongoose.connection.name,
        stringify: false,
      }),
      name: cookie,
      secret,
      resave: false,
      saveUninitialized: false,
      cookie: { ...basic, maxAge: 7 * 86400000 },
    }),
  );
  app.get("/notion/callback",notionCallback);
  app.get("/auth/session", async (req, res) => {
    const user = req.session.userId
      ? await User.findOne({ _id: req.session.userId, deleting: { $ne: true } })
      : null;
    if (!user) {
      req.session.userId = undefined;
      if (
        !req.session.nonce ||
        !req.session.issued ||
        Date.now() - req.session.issued > 600000
      ) {
        req.session.nonce = token();
        req.session.issued = Date.now();
      }
    }
    req.session.csrf ??= token();
    res.json({
      csrf: req.session.csrf,
      nonce: req.session.nonce,
      user: user
        ? {
            id: user.id,
            name: user.name,
            email: user.email,
            picture: user.picture,
          }
        : null,
    });
  });
  app.use((req, res, next) => {
    if (req.method !== "GET" && req.get("origin") !== origin) {
      res.locals.authStage = "origin";
      return res.sendStatus(403);
    }
    if (req.path !== "/auth/google" && !req.session.userId)
      return res.sendStatus(401);
    if (!req.session.csrf || req.get("X-CSRF-Token") !== req.session.csrf) {
      res.locals.authStage = req.session.csrf ? "csrf" : "missing_session";
      if (req.path === "/auth/google" && !req.session.csrf)
        return res.status(403).json({ error: "missing_session" });
      return res.sendStatus(403);
    }
    next();
  });
  app.post("/auth/google", async (req, res) => {
    res.locals.authStage = "credential_format";
    const { credential } = z
      .object({ credential: z.string().min(1).max(12000) })
      .strict()
      .parse(req.body);
    const { nonce, issued } = req.session;
    res.locals.authStage = "challenge";
    if (!nonce || !issued || Date.now() - issued > 600000 || req.session.userId)
      throw fail(401);
    let claims: (TokenPayload & { nonce?: string }) | undefined;
    res.locals.authStage = "google_verification";
    try {
      claims = await verify(credential);
    } catch {
      throw fail(401);
    }
    res.locals.authStage = "claims";
    if (
      !claims ||
      claims.nonce !== nonce ||
      claims.aud !== audience ||
      !claims.sub ||
      !claims.email_verified ||
      !claims.email ||
      !["accounts.google.com", "https://accounts.google.com"].includes(
        claims.iss,
      ) ||
      !(claims.exp > Date.now() / 1000)
    )
      throw fail(401);
    res.locals.authStage = "nonce_consumption";
    const consumed = await mongoose.connection
      .db!.collection<{ _id: string; session: { nonce?: string } }>("sessions")
      .findOneAndUpdate(
        {
          _id: req.sessionID,
          "session.nonce": nonce,
        },
        { $unset: { "session.nonce": "" } },
      );
    if (!consumed) throw fail(401);
    res.locals.authStage = "account";
    const user = await User.findOneAndUpdate(
      { googleSubject: claims.sub },
      {
        $set: {
          email: claims.email,
          name: claims.name || claims.given_name || claims.email.split("@")[0],
          picture: /^https:\/\/[a-z0-9-]+\.googleusercontent\.com\//i.test(
            claims.picture || "",
          )
            ? claims.picture
            : "",
        },
      },
      { upsert: true, returnDocument: "after", runValidators: true },
    );
    if (user.deleting) throw fail(403);
    await Promise.all(
      ["Learning", "Opportunities", "Hackathons", "Projects", "Personal"].map(
        (title, i) =>
          Workspace.updateOne(
            { userId: user._id, space: i + 4 },
            { $setOnInsert: { title } },
            { upsert: true },
          ),
      ),
    );
    res.locals.authStage = "session_rotation";
    await new Promise<void>((ok, no) =>
      req.session.regenerate((err) => (err ? no(err) : ok())),
    );
    req.session.userId = user.id;
    req.session.csrf = token();
    res.sendStatus(204);
  });
  app.use(async (req, res, next) => {
    if (
      !req.session.userId ||
      !(await User.exists({ _id: req.session.userId, deleting: { $ne: true } }))
    )
      return res.sendStatus(401);
    res.locals.userId = new mongoose.Types.ObjectId(req.session.userId);
    next();
  });
  app.post("/auth/logout", end);
}
