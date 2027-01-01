import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db/index.js";
import { commentary, matches } from "../db/schema.js";
import {
  createCommentarySchema,
  listCommentaryQuerySchema,
} from "../validation/commentary.js";
import { matchIdParamSchema } from "../validation/matches.js";
import { formatZodErrors } from "../utils/formatZodErrors.js";

const DEFAULT_LIMIT = 50;

const commentaryIdParamSchema = z.object({
  id: z.coerce.number().int().positive(),
  commentaryId: z.coerce.number().int().positive(),
});

function parseInput(schema, input, res) {
  const result = schema.safeParse(input, { reportInput: true });
  if (!result.success) {
    res.status(400).json({
      error: "Validation failed",
      details: formatZodErrors(result.error),
    });
    return null;
  }
  return result.data;
}

export async function listCommentary(req, res) {
  const params = parseInput(matchIdParamSchema, req.params, res);
  if (!params) return;

  const query = parseInput(listCommentaryQuerySchema, req.query, res);
  if (!query) return;

  const limit = query.limit ?? DEFAULT_LIMIT;

  try {
    const [match] = await db
      .select({ id: matches.id })
      .from(matches)
      .where(eq(matches.id, params.id))
      .limit(1);

    if (!match) {
      return res.status(404).json({ error: "Match not found" });
    }

    const rows = await db
      .select()
      .from(commentary)
      .where(eq(commentary.matchId, params.id))
      .orderBy(desc(commentary.createdAt), desc(commentary.sequence))
      .limit(limit);

    return res.status(200).json({ data: rows });
  } catch (error) {
    console.error("Failed to list commentary:", error);
    return res.status(500).json({ error: "Failed to list commentary" });
  }
}

export async function createCommentary(req, res) {
  const params = parseInput(matchIdParamSchema, req.params, res);
  if (!params) return;

  const body = parseInput(createCommentarySchema, req.body, res);
  if (!body) return;

  try {
    const [match] = await db
      .select({ id: matches.id })
      .from(matches)
      .where(eq(matches.id, params.id))
      .limit(1);

    if (!match) {
      return res.status(404).json({ error: "Match not found" });
    }

    const [created] = await db
      .insert(commentary)
      .values({
        matchId: params.id,
        minute: body.minute,
        sequence: body.sequence,
        period: body.period,
        eventType: body.eventType,
        actor: body.actor,
        team: body.team,
        message: body.message,
        metadata: body.metadata,
        tags: body.tags,
      })
      .returning();

    if (created) {
      await req.app?.locals?.broadcastCommentaryCreated?.(
        created.matchId,
        created,
      );
    }

    return res.status(201).json({ data: created });
  } catch (error) {
    console.error("Failed to create commentary:", error);
    return res.status(500).json({ error: "Failed to create commentary" });
  }
}

export async function deleteCommentary(req, res) {
  const params = parseInput(commentaryIdParamSchema, req.params, res);
  if (!params) return;

  try {
    const [deleted] = await db
      .delete(commentary)
      .where(
        and(
          eq(commentary.id, params.commentaryId),
          eq(commentary.matchId, params.id),
        ),
      )
      .returning();

    if (!deleted) {
      return res.status(404).json({ error: "Commentary not found" });
    }

    return res.status(200).json({ data: deleted });
  } catch (error) {
    console.error("Failed to delete commentary:", error);
    return res.status(500).json({ error: "Failed to delete commentary" });
  }
}
