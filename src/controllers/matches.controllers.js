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

function getInitialMatchStatus(startTime, endTime) {
  const now = Date.now();
  if (now >= endTime.getTime()) return MATCH_STATUS.FINISHED;
  if (now >= startTime.getTime()) return MATCH_STATUS.LIVE;
  return MATCH_STATUS.SCHEDULED;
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
        status: getInitialMatchStatus(startTime, endTime),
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

export async function updateMatchScore(req, res) {
  const params = parseInput(matchIdParamSchema, req.params, res);
  if (!params) return;

  const body = parseInput(updateScoreSchema, req.body, res);
  if (!body) return;

  try {
    const [updated] = await db
      .update(matches)
      .set({
        homeScore: body.homeScore,
        awayScore: body.awayScore,
      })
      .where(eq(matches.id, params.id))
      .returning();

    if (!updated) {
      return res.status(404).json({ error: "Match not found" });
    }

    return res.status(200).json({ data: updated });
  } catch (error) {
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
