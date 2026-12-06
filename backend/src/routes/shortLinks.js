const express = require('express');
const { resolveShortLink } = require('../utils/shortLinks');

const router = express.Router();

/** Resolve a short code to the long web-app path it stands for. */
router.get('/:code', async (req, res) => {
  const path = await resolveShortLink(req.params.code);
  res.set('Cache-Control', 'no-store');
  if (!path) return res.status(404).json({ error: 'Link not found' });
  return res.json({ path });
});

module.exports = router;
