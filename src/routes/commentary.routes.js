import { Router } from 'express';
import {
  createCommentary,
  deleteCommentary,
  listCommentary,
} from '../controllers/commentary.controllers.js';

const commentaryRoutes = Router({ mergeParams: true });

commentaryRoutes.get('/', listCommentary);
commentaryRoutes.post('/', createCommentary);
commentaryRoutes.delete('/:commentaryId', deleteCommentary);

export default commentaryRoutes;
