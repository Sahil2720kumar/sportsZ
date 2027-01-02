import { desc, eq } from "drizzle-orm";
import { db } from "../db/index.js";
import { matches } from "../db/schema.js";
import {
  MATCH_STATUS,
  createMatchSchema,
  listMatchesQuerySchema,
  matchIdParamSchema,
  updateScoreSchema,
} from "../validation/matches.js";
import { formatZodErrors } from "../utils/formatZodErrors.js";
import { getMatchStatus, syncMatchStatus } from "../utils/matchStatus.js";

const DEFAULT_LIMIT = 50;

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

export async function getMatches(req, res) {
  const query = parseInput(listMatchesQuerySchema, req.query, res);
  if (!query) return;

  const limit = query.limit ?? DEFAULT_LIMIT;

  try {
    const rows = await db
      .select()
      .from(matches)
      .orderBy(desc(matches.createdAt))
      .limit(limit);

    return res.status(200).json({ data: rows });
  } catch (error) {
    console.error("Failed to list matches:", error);
    return res.status(500).json({ error: "Failed to list matches" });
  }
}

export async function getMatchById(req, res) {
  const params = parseInput(matchIdParamSchema, req.params, res);
  if (!params) return;

  try {
    const [match] = await db
      .select()
      .from(matches)
      .where(eq(matches.id, params.id))
      .limit(1);

    if (!match) {
      return res.status(404).json({ error: "Match not found" });
    }

    return res.status(200).json({ data: match });
  } catch (error) {
    console.error("Failed to fetch match:", error);
    return res.status(500).json({ error: "Failed to fetch match" });
  }
}

export async function createMatch(req, res) {
  const body = parseInput(createMatchSchema, req.body, res);
  if (!body) return;

  const startTime = new Date(body.startTime);
  const endTime = new Date(body.endTime);

  try {
    const [created] = await db
      .insert(matches)
      .values({
        sport: body.sport,
        homeTeam: body.homeTeam,
        awayTeam: body.awayTeam,
        startTime,
        endTime,
        homeScore: body.homeScore ?? 0,
        awayScore: body.awayScore ?? 0,
        status: getMatchStatus(startTime, endTime) ?? MATCH_STATUS.SCHEDULED,
      })
      .returning();

    if (created) {
      // broadcast match created
      await req.app.locals.broadcastMatchCreated(created);
    }

    return res.status(201).json({ data: created });
  } catch (error) {
    console.error("Failed to create match:", error);
    return res.status(500).json({ error: "Failed to create match" });
  }
}

export async function getMatchScore(req, res) {
  const params = parseInput(matchIdParamSchema, req.params, res);
  if (!params) return;

  try {
    const [score] = await db
      .select({
        id: matches.id,
        homeTeam: matches.homeTeam,
        awayTeam: matches.awayTeam,
        homeScore: matches.homeScore,
        awayScore: matches.awayScore,
        status: matches.status,
      })
      .from(matches)
      .where(eq(matches.id, params.id))
      .limit(1);

    if (!score) {
      return res.status(404).json({ error: "Match not found" });
    }

    return res.status(200).json({ data: score });
  } catch (error) {
    console.error("Failed to fetch match score:", error);
    return res.status(500).json({ error: "Failed to fetch match score" });
  }
}

export async function updateMatchScore(req, res) {
  const params = parseInput(matchIdParamSchema, req.params, res);
  if (!params) return;

  const body = parseInput(updateScoreSchema, req.body, res);
  if (!body) return;

  try {
    const updated = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(matches)
        .where(eq(matches.id, params.id))
        .limit(1);

      if (!existing) {
        const error = new Error("Match not found");
        error.statusCode = 404;
        throw error;
      }

      // Synchronize match status inside the transaction
      await syncMatchStatus(existing, async (nextStatus) => {
        return await tx
          .update(matches)
          .set({ status: nextStatus })
          .where(eq(matches.id, existing.id));
      });

      // Update match score inside the same transaction
      const [updated] = await tx
        .update(matches)
        .set({
          homeScore: body.homeScore,
          awayScore: body.awayScore,
        })
        .where(eq(matches.id, params.id))
        .returning();

      return updated;
    });

    // Broadcast only after successful transaction commit
    await req.app?.locals?.broadcastScoreUpdated?.(updated.id, updated);

    return res.status(200).json({ data: updated });
  } catch (error) {
    if (error.statusCode === 404) {
      return res.status(404).json({ error: error.message });
    }

    console.error("Failed to update match score:", error);
    return res.status(500).json({ error: "Failed to update match score" });
  }
}

export async function deleteMatch(req, res) {
  const params = parseInput(matchIdParamSchema, req.params, res);
  if (!params) return;

  try {
    const [deleted] = await db
      .delete(matches)
      .where(eq(matches.id, params.id))
      .returning();

    if (!deleted) {
      return res.status(404).json({ error: "Match not found" });
    }

    return res.status(200).json({ data: deleted });
  } catch (error) {
    console.error("Failed to delete match:", error);
    return res.status(500).json({ error: "Failed to delete match" });
  }
}
