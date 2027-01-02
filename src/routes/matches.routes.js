import { Router } from 'express';
import {
  createMatch,
  deleteMatch,
  getMatchById,
  getMatches,
  getMatchScore,
  updateMatchScore,
} from '../controllers/matches.controllers.js';
import commentaryRoutes from './commentary.routes.js';

const matchRoutes = Router();

matchRoutes.get('/', getMatches);
matchRoutes.get('/:id', getMatchById);
matchRoutes.get('/:id/score', getMatchScore);
matchRoutes.post('/', createMatch);
matchRoutes.patch('/:id', updateMatchScore);
matchRoutes.patch('/:id/score', updateMatchScore);
matchRoutes.delete('/:id', deleteMatch);
matchRoutes.use('/:id/commentary', commentaryRoutes);

export default matchRoutes;
