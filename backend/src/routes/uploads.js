const path = require('path');
const fs = require('fs');
const express = require('express');
const db = require('../config/db');
const { authRequired, authRequiredAllowQuery } = require('../middleware/auth');
const { isStaffRole } = require('../middleware/staff');
const {
  upload,
  uploadPrivateDocument,
  privateUploadDir,
  verifyStoredFile,
} = require('../middleware/upload');
const { limits } = require('../middleware/rateLimit');

const router = express.Router();

/** Run a multer middleware as a promise; resolves with the multer error (if any). */
function receiveUpload(middleware, req, res) {
  return new Promise((resolve) => {
    middleware(req, res, (err) => resolve(err || null));
  });
}

router.post('/image', authRequired, limits.upload, async (req, res) => {
  const err = await receiveUpload(upload.single('image'), req, res);
  if (err) {
    const status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    return res.status(status).json({ error: err.message || 'Upload failed' });
  }
  if (!req.file) {
    return res.status(400).json({ error: 'No image file provided' });
  }
  if (!(await verifyStoredFile(req.file))) {
    return res.status(400).json({ error: 'Only image uploads are allowed' });
  }

  const url = `/uploads/${req.file.filename}`;
  return res.status(201).json({
    url,
    filename: req.file.filename,
    size: req.file.size,
    mimeType: req.file.mimetype,
    originalName: req.file.originalname,
  });
});

router.post('/document', authRequired, limits.upload, async (req, res) => {
  const err = await receiveUpload(uploadPrivateDocument.single('document'), req, res);
  if (err) {
    const status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    const message =
      err.code === 'LIMIT_FILE_SIZE' ? 'File must be 4MB or smaller' : err.message || 'Upload failed';
    return res.status(status).json({ error: message });
  }
  if (!req.file) {
    return res.status(400).json({ error: 'No document file provided' });
  }
  if (!(await verifyStoredFile(req.file, { allowPdf: true }))) {
    return res.status(400).json({ error: 'Only image or PDF files are allowed' });
  }

  const url = `/api/uploads/private/${req.file.filename}`;
  return res.status(201).json({
    url,
    filename: req.file.filename,
    size: req.file.size,
    mimeType: req.file.mimetype,
    originalName: req.file.originalname,
    private: true,
  });
});

router.get('/private/:filename', authRequiredAllowQuery, async (req, res) => {
  const filename = path.basename(req.params.filename || '');
  if (!filename || filename.includes('..')) {
    return res.status(400).json({ error: 'Invalid file' });
  }

  const filePath = path.join(privateUploadDir, filename);
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'File not found' });
  }

  if (isStaffRole(req.user.role)) {
    return res.sendFile(filePath);
  }

  const fileUrl = `/api/uploads/private/${filename}`;
  const owners = await db.query(
    `SELECT c.organizer_id AS owner_id
     FROM campaign_verification_docs d
     JOIN campaigns c ON c.id = d.campaign_id
     WHERE d.file_url = $1
     UNION
     SELECT k.user_id AS owner_id
     FROM kyc_verifications k
     WHERE $1 IN (k.id_document_front_url, k.id_document_back_url, k.selfie_url)`,
    [fileUrl]
  );

  const allowed = owners.rows.length
    ? owners.rows.some((row) => row.owner_id === req.user.id)
    : filename.startsWith(`${req.user.id}-`);
  if (!allowed) {
    return res.status(403).json({ error: 'Forbidden' });
  }

  return res.sendFile(filePath);
});

module.exports = router;
