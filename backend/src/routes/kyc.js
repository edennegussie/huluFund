const express = require('express');
const { body, validationResult } = require('express-validator');
const db = require('../config/db');
const { authRequired } = require('../middleware/auth');

const router = express.Router();

/**
 * Must be a private upload made by the submitting user (see middleware/upload.js),
 * or a file already on their own submission (resubmitting without re-uploading).
 */
async function isOwnPrivateUpload(value, { req }) {
  if (typeof value !== 'string' || !value.startsWith('/api/uploads/private/')) return false;
  if (value.startsWith(`/api/uploads/private/${req.user.id}-`)) return true;
  const existing = await db.query(
    `SELECT 1 FROM kyc_verifications
     WHERE user_id = $1 AND $2 IN (id_document_front_url, id_document_back_url, selfie_url)`,
    [req.user.id, value]
  );
  if (!existing.rows.length) throw new Error('Upload your own government ID');
  return true;
}

async function setUserVerified(userId, isVerified) {
  await db.query(`UPDATE users SET is_verified = $1 WHERE id = $2`, [Boolean(isVerified), userId]);
}

router.get('/me', authRequired, async (req, res) => {
  const result = await db.query('SELECT * FROM kyc_verifications WHERE user_id = $1', [req.user.id]);
  if (!result.rows[0]) {
    const created = await db.query(
      `INSERT INTO kyc_verifications (user_id) VALUES ($1) RETURNING *`,
      [req.user.id]
    );
    return res.json({ kyc: mapKyc(created.rows[0]) });
  }
  return res.json({ kyc: mapKyc(result.rows[0]) });
});

router.post(
  '/submit',
  authRequired,
  [
    body('legalFirstName').trim().isLength({ min: 1, max: 100 }).withMessage('Legal first name is required'),
    body('legalLastName').trim().isLength({ min: 1, max: 100 }).withMessage('Legal last name is required'),
    body('dateOfBirth')
      .isISO8601({ strict: true })
      .withMessage('Enter a valid date of birth')
      .bail()
      .custom((value) => new Date(value) < new Date())
      .withMessage('Date of birth must be in the past'),
    body('nationality')
      .trim()
      .isAlpha()
      .isLength({ min: 2, max: 2 })
      .withMessage('Nationality must be a 2-letter country code (e.g. ET)'),
    body('addressLine1').trim().isLength({ min: 1, max: 500 }).withMessage('Address is required'),
    body('city').trim().isLength({ min: 1, max: 100 }).withMessage('City is required'),
    body('region').optional({ values: 'falsy' }).trim().isLength({ max: 100 }),
    body('postalCode').optional({ values: 'falsy' }).trim().isLength({ max: 30 }),
    body('countryCode').optional().isAlpha().isLength({ min: 2, max: 2 }),
    body('idDocumentType').optional().isIn(['passport', 'national_id', 'drivers_license', 'residence_permit']),
    body('idDocumentNumber').optional({ values: 'falsy' }).trim().isLength({ max: 100 }),
    body('idDocumentFrontUrl')
      .trim()
      .custom(isOwnPrivateUpload)
      .withMessage('Government ID upload is required'),
    body('idDocumentBackUrl').optional({ values: 'falsy' }).custom(isOwnPrivateUpload),
    body('selfieUrl').optional({ values: 'falsy' }).custom(isOwnPrivateUpload),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        error: errors.array().map((e) => e.msg).join(' · '),
        errors: errors.array(),
      });
    }

    const {
      legalFirstName,
      legalLastName,
      dateOfBirth,
      nationality,
      addressLine1,
      addressLine2,
      city,
      region,
      postalCode,
      countryCode = 'ET',
      idDocumentType = 'national_id',
      idDocumentNumber,
      idDocumentFrontUrl,
      idDocumentBackUrl,
      selfieUrl,
    } = req.body;

    const result = await db.query(
      `INSERT INTO kyc_verifications (
         user_id, status, legal_first_name, legal_last_name, date_of_birth, nationality,
         address_line1, address_line2, city, region, postal_code, country_code,
         id_document_type, id_document_number, id_document_front_url, id_document_back_url,
         selfie_url, submitted_at, rejection_reason
       ) VALUES (
         $1, 'pending', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, NOW(), NULL
       )
       ON CONFLICT (user_id) DO UPDATE SET
         status = 'pending',
         legal_first_name = EXCLUDED.legal_first_name,
         legal_last_name = EXCLUDED.legal_last_name,
         date_of_birth = EXCLUDED.date_of_birth,
         nationality = EXCLUDED.nationality,
         address_line1 = EXCLUDED.address_line1,
         address_line2 = EXCLUDED.address_line2,
         city = EXCLUDED.city,
         region = EXCLUDED.region,
         postal_code = EXCLUDED.postal_code,
         country_code = EXCLUDED.country_code,
         id_document_type = EXCLUDED.id_document_type,
         id_document_number = COALESCE(EXCLUDED.id_document_number, kyc_verifications.id_document_number),
         id_document_front_url = EXCLUDED.id_document_front_url,
         id_document_back_url = EXCLUDED.id_document_back_url,
         selfie_url = EXCLUDED.selfie_url,
         submitted_at = NOW(),
         rejection_reason = NULL,
         reviewed_at = NULL,
         reviewed_by = NULL
       RETURNING *`,
      [
        req.user.id,
        legalFirstName,
        legalLastName,
        dateOfBirth,
        String(nationality).trim().toUpperCase(),
        addressLine1,
        addressLine2 || null,
        city,
        region || null,
        postalCode || null,
        countryCode.toUpperCase(),
        idDocumentType || 'national_id',
        idDocumentNumber || null,
        idDocumentFrontUrl,
        idDocumentBackUrl || null,
        selfieUrl || null,
      ]
    );

    // Resubmission clears verified until staff approves again.
    await setUserVerified(req.user.id, false);

    return res.json({
      kyc: mapKyc(result.rows[0]),
      message: 'Identity verification submitted. Staff will review and mark you verified if approved.',
    });
  }
);

function mapKyc(row) {
  return {
    id: row.id,
    ref: row.ref || null,
    userId: row.user_id,
    status: row.status,
    legalFirstName: row.legal_first_name,
    legalLastName: row.legal_last_name,
    dateOfBirth: row.date_of_birth,
    nationality: row.nationality,
    addressLine1: row.address_line1,
    addressLine2: row.address_line2,
    city: row.city,
    region: row.region,
    postalCode: row.postal_code,
    countryCode: row.country_code,
    idDocumentType: row.id_document_type,
    idDocumentNumber: row.id_document_number
      ? `****${String(row.id_document_number).slice(-4)}`
      : null,
    idDocumentFrontUrl: row.id_document_front_url,
    idDocumentBackUrl: row.id_document_back_url,
    selfieUrl: row.selfie_url,
    rejectionReason: row.rejection_reason,
    submittedAt: row.submitted_at,
    reviewedAt: row.reviewed_at,
  };
}

module.exports = router;
