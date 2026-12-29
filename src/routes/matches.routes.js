import { Router } from 'express';
import {
  createMatch,
  deleteMatch,
  getMatchById,
  getMatches,
  updateMatchScore,
} from '../controllers/matches.controllers.js';

const matchRoutes = Router();

matchRoutes.get('/', getMatches);
matchRoutes.get('/:id', getMatchById);
matchRoutes.post('/', createMatch);
matchRoutes.patch('/:id', updateMatchScore);
matchRoutes.delete('/:id', deleteMatch);

export default matchRoutes;
