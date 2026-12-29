import { Router, type Response } from "express";
import { createHash } from "node:crypto";
import { z } from "zod";
import type {
  BlockObjectRequest,
  PageObjectResponse,
  RichTextItemResponse,
} from "@notionhq/client/build/src/api-endpoints";
import { owner } from "./auth";
import { ownedEntry } from "./entries";
import {
  NotionConnection,
  NotionExport,
  ProcessingJob,
  TranscriptSegment,
} from "./models";
import {
  access,
  authorize,
  disconnect,
  enabled,
  NotionProblem,
  statusCode,
} from "./notionAuth";
import { schema as analysisSchema } from "./providers";

export const notion = Router();

const MAX_TEXT = 1900;
const MAX_BLOCKS_BATCH = 100;
const MAX_TOTAL_BLOCKS = 400;

type RichText = Extract<
  BlockObjectRequest,
  { type?: "paragraph" }
>["paragraph"]["rich_text"][number];

function chunkText(text: string, max = MAX_TEXT): string[] {
  if (!text) return [];
  const out: string[] = [];
  for (let i = 0; i < text.length; i += max) {
    out.push(text.slice(i, i + max));
  }
  return out;
}

function safeUrl(url: string): string | undefined {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:"
      ? parsed.href
      : undefined;
  } catch {
    return undefined;
  }
}

function parseInline(line: string): RichText[] {
  const parts: RichText[] = [];
  const pattern =
    /(\*\*([^*]+)\*\*|`([^`]+)`|\*([^*]+)\*|\[([^\]]+)\]\(([^)\s]+)\))/g;
  let last = 0;
  let match: RegExpExecArray | null;

  const pushPlain = (content: string) => {
    for (const chunk of chunkText(content)) {
      parts.push({ type: "text", text: { content: chunk } });
    }
  };

  while ((match = pattern.exec(line)) !== null) {
    if (match.index > last) pushPlain(line.slice(last, match.index));
    if (match[2] !== undefined) {
      for (const chunk of chunkText(match[2])) {
        parts.push({
          type: "text",
          text: { content: chunk },
          annotations: { bold: true },
        });
      }
    } else if (match[3] !== undefined) {
      for (const chunk of chunkText(match[3])) {
        parts.push({
          type: "text",
          text: { content: chunk },
          annotations: { code: true },
        });
      }
    } else if (match[4] !== undefined) {
      for (const chunk of chunkText(match[4])) {
        parts.push({
          type: "text",
          text: { content: chunk },
          annotations: { italic: true },
        });
      }
    } else if (match[5] !== undefined && match[6] !== undefined) {
      const link = safeUrl(match[6]);
      for (const chunk of chunkText(match[5])) {
        parts.push({
          type: "text",
          text: link ? { content: chunk, link: { url: link } } : { content: chunk },
        });
      }
    }
    last = pattern.lastIndex;
  }
  if (last < line.length) pushPlain(line.slice(last));
  return parts.length
    ? parts
    : [{ type: "text", text: { content: "" } }];
}

function paragraph(text: string): BlockObjectRequest {
  return {
    object: "block",
    type: "paragraph",
    paragraph: { rich_text: parseInline(text) },
  };
}

function heading(level: 1 | 2 | 3, text: string): BlockObjectRequest {
  const rich_text = parseInline(text);
  if (level === 1) {
    return { object: "block", type: "heading_1", heading_1: { rich_text } };
  }
  if (level === 2) {
    return { object: "block", type: "heading_2", heading_2: { rich_text } };
  }
  return { object: "block", type: "heading_3", heading_3: { rich_text } };
}

function bullet(text: string): BlockObjectRequest {
  return {
    object: "block",
    type: "bulleted_list_item",
    bulleted_list_item: { rich_text: parseInline(text) },
  };
}

function numbered(text: string): BlockObjectRequest {
  return {
    object: "block",
    type: "numbered_list_item",
    numbered_list_item: { rich_text: parseInline(text) },
  };
}

function todo(text: string, checked: boolean): BlockObjectRequest {
  return {
    object: "block",
    type: "to_do",
    to_do: { rich_text: parseInline(text), checked },
  };
}

function quote(text: string): BlockObjectRequest {
  return {
    object: "block",
    type: "quote",
    quote: { rich_text: parseInline(text) },
  };
}

function codeBlock(content: string): BlockObjectRequest {
  return {
    object: "block",
    type: "code",
    code: {
      language: "plain text",
      rich_text: chunkText(content).map((c) => ({
        type: "text" as const,
        text: { content: c },
      })),
    },
  };
}

function markdownToBlocks(markdown: string): BlockObjectRequest[] {
  const blocks: BlockObjectRequest[] = [];
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  let inCode = false;
  let codeLines: string[] = [];

  for (const raw of lines) {
    if (blocks.length >= MAX_TOTAL_BLOCKS) break;
    if (/^\s*```/.test(raw)) {
      if (inCode) {
        blocks.push(codeBlock(codeLines.join("\n")));
        codeLines = [];
        inCode = false;
      } else {
        inCode = true;
      }
      continue;
    }
    if (inCode) {
      codeLines.push(raw);
      continue;
    }
    const line = raw.trimEnd();
    if (!line.trim()) continue;

    if (/^###\s+/.test(line)) {
      blocks.push(heading(3, line.replace(/^###\s+/, "")));
    } else if (/^##\s+/.test(line)) {
      blocks.push(heading(2, line.replace(/^##\s+/, "")));
    } else if (/^#\s+/.test(line)) {
      blocks.push(heading(1, line.replace(/^#\s+/, "")));
    } else if (/^\s*[-*]\s+\[([ xX])\]\s+/.test(line)) {
      const m = line.match(/^\s*[-*]\s+\[([ xX])\]\s+(.*)$/)!;
      blocks.push(todo(m[2], m[1].toLowerCase() === "x"));
    } else if (/^\s*[-*]\s+/.test(line)) {
      blocks.push(bullet(line.replace(/^\s*[-*]\s+/, "")));
    } else if (/^\s*\d+\.\s+/.test(line)) {
      blocks.push(numbered(line.replace(/^\s*\d+\.\s+/, "")));
    } else if (/^\s*>\s?/.test(line)) {
      blocks.push(quote(line.replace(/^\s*>\s?/, "")));
    } else if (/^---+$/.test(line.trim())) {
      blocks.push({ object: "block", type: "divider", divider: {} });
    } else {
      for (const part of chunkText(line)) {
        if (blocks.length >= MAX_TOTAL_BLOCKS) break;
        blocks.push(paragraph(part));
      }
    }
  }
  if (inCode && codeLines.length && blocks.length < MAX_TOTAL_BLOCKS) {
    blocks.push(codeBlock(codeLines.join("\n")));
  }
  return blocks;
}

function pageTitle(page: PageObjectResponse): string {
  for (const prop of Object.values(page.properties || {})) {
    if (prop.type === "title") {
      const text = (prop.title as RichTextItemResponse[])
        .map((t) => t.plain_text)
        .join("")
        .trim();
      if (text) return text;
    }
  }
  return "Untitled page";
}

function stamp(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
}

function safeBack(value: unknown): string {
  if (typeof value !== "string") return "/settings";
  return /^\/(?!\/)[a-zA-Z0-9/_-]*$/.test(value) ? value : "/settings";
}

function handleNotionError(res: Response, err: unknown) {
  if (err instanceof NotionProblem) {
    const code = /not configured/i.test(err.message) ? 503 : 409;
    return res.status(code).json({ error: err.message });
  }
  if (err instanceof z.ZodError) {
    return res.status(400).json({ error: "Invalid Notion request parameters." });
  }
  const code = statusCode(err);
  if (code === 401 || code === 403) {
    return res.status(403).json({
      error:
        "Notion denied access to that page. Make sure the page is shared with your Clarity Notion connection.",
    });
  }
  if (code === 404) {
    return res.status(404).json({
      error: "The selected Notion page was not found or is no longer shared.",
    });
  }
  if (code === 429) {
    return res
      .status(429)
      .json({ error: "Notion rate limit reached. Please try again shortly." });
  }
  return res.status(502).json({
    error: "Could not complete the Notion request. Please retry.",
  });
}

notion.get("/notion/status", async (_, res) => {
  const userId = owner(res);
  const connection = await NotionConnection.findOne({ userId })
    .select("workspace label invalid")
    .lean();
  res.json({
    configured: enabled,
    connected: !!connection && !connection.invalid,
    reconnectRequired: !!connection?.invalid,
    workspaceName: connection?.label || undefined,
  });
});

notion.post("/notion/connect", async (req, res) => {
  if (!enabled) {
    return res.status(503).json({
      error:
        "Notion integration is not configured on the server. Check your environment variables.",
    });
  }
  const body = z
    .object({ back: z.string().max(200).optional() })
    .strict()
    .parse(req.body ?? {});
  const url = authorize(req, safeBack(body.back));
  await new Promise<void>((resolve, reject) =>
    req.session.save((err) => (err ? reject(err) : resolve())),
  );
  res.json({ url });
});

notion.post("/notion/disconnect", async (_, res) => {
  const revoked = await disconnect(owner(res));
  res.json({ disconnected: true, revoked });
});

notion.get("/notion/pages", async (req, res) => {
  try {
    const userId = owner(res);
    const query = z.string().max(100).optional().parse(req.query.q);
    const client = await access(userId);
    const result = await client.call((api) =>
      api.search({
        query: query?.trim() || undefined,
        filter: { property: "object", value: "page" },
        sort: { timestamp: "last_edited_time", direction: "descending" },
        page_size: 50,
      }),
    );
    const pages = result.results
      .filter(
        (r): r is PageObjectResponse =>
          r.object === "page" &&
          "properties" in r &&
          !("archived" in r && r.archived) &&
          !("in_trash" in r && r.in_trash),
      )
      .map((p) => ({
        id: p.id,
        title: pageTitle(p),
        url: p.url,
      }));
    res.json({ pages });
  } catch (err) {
    handleNotionError(res, err);
  }
});

notion.get("/notion/exports/:id", async (req, res) => {
  try {
    const userId = owner(res);
    const row = await ownedEntry(userId, req.params.id);
    const exports = await NotionExport.find({ userId, entry: row._id })
      .sort({ exportedAt: -1 })
      .limit(10)
      .select("destination pageId url state exportedAt transcript")
      .lean();
    res.json({ exports });
  } catch (err) {
    handleNotionError(res, err);
  }
});

const exportRequest = z
  .object({
    entryId: z.coerce.number().int().nonnegative(),
    parentId: z.string().trim().min(1).max(100),
    includeTranscript: z.boolean().optional(),
  })
  .strict();

notion.post("/notion/export", async (req, res) => {
  try {
    const userId = owner(res);
    const { entryId, parentId, includeTranscript = false } =
      exportRequest.parse(req.body);
    const row = await ownedEntry(userId, entryId);
    if (![9, 10].includes(row.payload.page)) {
      return res.status(400).json({
        error: "Only Recording Studio sessions and Knowledge Vault notes can be sent to Notion.",
      });
    }

    const title = row.payload.title.trim().slice(0, 200) || "Untitled note";
    const blocks: BlockObjectRequest[] = [];
    const fields = row.payload.fields || {};

    if (row.payload.page === 10) {
      const meta: string[] = ["Exported from Clarity · Knowledge Vault"];
      if (fields.Collection) meta.push("Collection: " + fields.Collection);
      if (fields.Tags) meta.push("Tags: " + fields.Tags);
      blocks.push({
        object: "block",
        type: "callout",
        callout: {
          rich_text: [{ type: "text", text: { content: meta.join(" · ") } }],
        },
      });
      if (row.payload.body?.trim()) {
        blocks.push(...markdownToBlocks(row.payload.body));
      } else {
        blocks.push(paragraph("No note content yet."));
      }
    } else {
      const job = await ProcessingJob.findOne({
        userId,
        recording: row._id,
      }).lean();
      const result = job?.result as
        | { notes?: unknown; segments?: { start: number; text: string }[] }
        | undefined;
      const parsedNotes = result?.notes
        ? analysisSchema.safeParse(result.notes)
        : undefined;
      const notes = parsedNotes?.success ? parsedNotes.data : undefined;
      const highlights =
        result?.notes &&
        typeof result.notes === "object" &&
        "highlights" in result.notes &&
        Array.isArray((result.notes as { highlights?: unknown }).highlights)
          ? (result.notes as { highlights: unknown[] }).highlights.filter(
              (h): h is string => typeof h === "string" && !!h.trim(),
            )
          : [];

      const meta: string[] = ["Exported from Clarity · Recording Studio"];
      if (fields.Category) meta.push("Category: " + fields.Category);
      if (notes?.tags?.length) meta.push("Tags: " + notes.tags.join(", "));
      blocks.push({
        object: "block",
        type: "callout",
        callout: {
          rich_text: [{ type: "text", text: { content: meta.join(" · ") } }],
        },
      });

      if (notes) {
        if (notes.summary?.trim()) {
          blocks.push(heading(2, "Summary"));
          blocks.push(...markdownToBlocks(notes.summary));
        }
        if (highlights.length) {
          blocks.push(heading(2, "Highlights"));
          for (const h of highlights) {
            if (blocks.length >= MAX_TOTAL_BLOCKS) break;
            blocks.push(quote(h));
          }
        }
        if (notes.requirements?.length) {
          blocks.push(heading(2, "Requirements"));
          for (const r of notes.requirements) {
            if (blocks.length >= MAX_TOTAL_BLOCKS) break;
            blocks.push(bullet(r));
          }
        }
        if (notes.recommendations?.length) {
          blocks.push(heading(2, "Suggestions"));
          for (const rec of notes.recommendations) {
            if (blocks.length >= MAX_TOTAL_BLOCKS) break;
            blocks.push(bullet(rec));
          }
        }
        if (notes.actions?.length) {
          blocks.push(heading(2, "Action Items"));
          for (const a of notes.actions) {
            if (blocks.length >= MAX_TOTAL_BLOCKS) break;
            const detail = [a.title, a.deadline ? `(Due ${a.deadline})` : ""]
              .filter(Boolean)
              .join(" ");
            blocks.push(todo(detail, false));
          }
        }
      } else if (row.payload.body?.trim()) {
        blocks.push(...markdownToBlocks(row.payload.body));
      } else {
        return res.status(400).json({
          error: "No generated notes are available for this recording yet.",
        });
      }

      if (includeTranscript && blocks.length < MAX_TOTAL_BLOCKS) {
        let segments = result?.segments || [];
        if (!segments.length) {
          const rows = await TranscriptSegment.find({
            userId,
            recording: row._id,
          })
            .sort({ part: 1 })
            .lean();
          segments = rows.flatMap((r) =>
            (r.segments || []).map((s) => ({
              start: s.start ?? 0,
              text: s.text ?? "",
            })),
          );
        }
        if (segments.length) {
          blocks.push(heading(2, "Transcript"));
          for (const seg of segments) {
            if (blocks.length >= MAX_TOTAL_BLOCKS) break;
            blocks.push(paragraph(`${stamp(seg.start)} · ${seg.text}`));
          }
        }
      }
    }

    const capped = blocks.slice(0, MAX_TOTAL_BLOCKS);
    const hash = createHash("sha256")
      .update(JSON.stringify({ title, capped }))
      .digest("hex");

    const client = await access(userId);
    const firstBatch = capped.slice(0, MAX_BLOCKS_BATCH);
    const created = (await client.call((api) =>
      api.pages.create({
        parent: { page_id: parentId },
        properties: {
          title: {
            title: [{ type: "text", text: { content: title } }],
          },
        },
        children: firstBatch,
      }),
    )) as PageObjectResponse;

    for (let i = MAX_BLOCKS_BATCH; i < capped.length; i += MAX_BLOCKS_BATCH) {
      const batch = capped.slice(i, i + MAX_BLOCKS_BATCH);
      await client.call((api) =>
        api.blocks.children.append({
          block_id: created.id,
          children: batch,
        }),
      );
    }

    const exportedAt = new Date();
    await NotionExport.findOneAndUpdate(
      {
        userId,
        entry: row._id,
        workspace: client.workspace,
        destination: parentId,
      },
      {
        $set: {
          state: "exported",
          pageId: created.id,
          url: created.url,
          hash,
          exportedAt,
          transcript: includeTranscript,
        },
      },
      { upsert: true },
    );

    res.json({
      pageId: created.id,
      url: created.url,
      title,
      exportedAt,
    });
  } catch (err) {
    handleNotionError(res, err);
  }
});
