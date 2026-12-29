import { execFile } from "node:child_process";
import { resolveSrv, resolveTxt } from "node:dns/promises";
import { promisify } from "node:util";
import { z } from "zod";

const host = "clarity.ytsavex.mongodb.net";
export function atlasTarget(uri: string) {
  let parsed: URL;
  try {
    parsed = new URL(uri);
  } catch {
    throw Error("Missing or invalid MongoDB settings");
  }
  if (
    parsed.protocol !== "mongodb+srv:" ||
    parsed.hostname !== host ||
    parsed.pathname !== "/clarity" ||
    !parsed.username ||
    !parsed.password ||
    parsed.username === "YOUR_USERNAME" ||
    parsed.password === "YOUR_NEW_PASSWORD" ||
    parsed.hash ||
    parsed.port ||
    [...parsed.searchParams.keys()].some(
      (k) => !["retryWrites", "w", "appName"].includes(k),
    )
  ) {
    throw Error("Check the Atlas host, database and credential placeholders");
  }
  return parsed;
}

export async function connectionString(uri: string) {
  if (!uri.startsWith("mongodb+srv://")) return uri;
  const target = atlasTarget(uri);
  if (process.platform !== "win32") return uri;
  try {
    await Promise.all([resolveSrv("_mongodb._tcp." + host), resolveTxt(host)]);
    return uri;
  } catch {
    // Some Windows resolvers work via the OS but reject Node's SRV requests.
    // Only public DNS names are sent to PowerShell, never the URI.
    const script = `
      $ErrorActionPreference = 'Stop'
      $srv = @(Resolve-DnsName '_mongodb._tcp.clarity.ytsavex.mongodb.net' -Type SRV -DnsOnly | Where-Object Type -eq SRV | Select-Object NameTarget,Port)
      $txt = (Resolve-DnsName 'clarity.ytsavex.mongodb.net' -Type TXT -DnsOnly | Where-Object Type -eq TXT).Strings -join ''
      @{srv=$srv;txt=$txt} | ConvertTo-Json -Compress
    `;
    const { stdout } = await promisify(execFile)(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", script],
      { windowsHide: true, timeout: 15000 },
    );
    const { srv, txt } = z
      .object({
        srv: z
          .array(
            z.object({
              NameTarget: z
                .string()
                .regex(/^[a-z0-9-]+\.ytsavex\.mongodb\.net\.?$/i),
              Port: z.literal(27017),
            }),
          )
          .min(1),
        txt: z.string(),
      })
      .parse(JSON.parse(stdout));
    const options = new URLSearchParams(txt);
    const replica = z
      .string()
      .regex(/^atlas-[a-z0-9-]+$/i)
      .parse(options.get("replicaSet"));
    if (options.get("authSource") !== "admin")
      throw Error("Invalid Atlas TXT options");
    const hosts = srv
      .map((r) => r.NameTarget.replace(/\.$/, "") + ":" + r.Port)
      .join(",");
    target.searchParams.set("tls", "true");
    target.searchParams.set("replicaSet", replica);
    target.searchParams.set("authSource", "admin");
    return (
      "mongodb://" +
      target.username +
      ":" +
      target.password +
      "@" +
      hosts +
      "/clarity" +
      target.search
    );
  }
}
