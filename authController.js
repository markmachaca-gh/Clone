import { readPublicConfig } from '../config/publicConfig.js';

export const publicConfig = (req, res) => res.json(readPublicConfig());

export const me = (req, res) => {
  const { id, name, email, role } = req.user;
  res.json({ user: { id, name, email, role } });
};
