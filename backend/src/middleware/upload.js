const path = require('path');
const fs = require('fs');
const { randomUUID } = require('crypto');
const multer = require('multer');

const uploadDir = process.env.UPLOAD_DIR || path.join(__dirname, '..', '..', 'uploads');
const privateUploadDir = path.join(uploadDir, 'private');

fs.mkdirSync(uploadDir, { recursive: true });
fs.mkdirSync(privateUploadDir, { recursive: true });

const IMAGE_EXTS = ['.jpg', '.jpeg', '.png', '.webp', '.gif'];
const DOC_EXTS = [...IMAGE_EXTS, '.pdf'];

const imageStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase() || '.jpg';
    const safeExt = IMAGE_EXTS.includes(ext) ? ext : '.jpg';
    cb(null, `${Date.now()}-${randomUUID().slice(0, 8)}${safeExt}`);
  },
});

/** Private filenames start with the uploader id so unlinked files stay owner-only. */
const privateStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, privateUploadDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase() || '.bin';
    const safeExt = DOC_EXTS.includes(ext) ? ext : '.bin';
    cb(null, `${req.user.id}-${Date.now()}-${randomUUID()}${safeExt}`);
  },
});

function imageFilter(_req, file, cb) {
  if (!file.mimetype?.startsWith('image/')) {
    return cb(new Error('Only image uploads are allowed'));
  }
  return cb(null, true);
}

function documentFilter(_req, file, cb) {
  const allowed =
    file.mimetype?.startsWith('image/') || file.mimetype === 'application/pdf';
  if (!allowed) {
    return cb(new Error('Only image or PDF files are allowed'));
  }
  return cb(null, true);
}

const upload = multer({
  storage: imageStorage,
  fileFilter: imageFilter,
  limits: { fileSize: 8 * 1024 * 1024 },
});

const uploadPrivateDocument = multer({
  storage: privateStorage,
  fileFilter: documentFilter,
  limits: { fileSize: 4 * 1024 * 1024 },
});

const SIGNATURES = [
  { kind: 'image', test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { kind: 'image', test: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { kind: 'image', test: (b) => b.subarray(0, 4).toString('latin1') === 'GIF8' },
  {
    kind: 'image',
    test: (b) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP',
  },
  { kind: 'pdf', test: (b) => b.subarray(0, 5).toString('latin1') === '%PDF-' },
];

/**
 * The declared mimetype comes from the client; check the stored bytes really are an
 * image (or PDF when allowed). Rejected files are deleted.
 */
async function verifyStoredFile(file, { allowPdf = false } = {}) {
  const handle = await fs.promises.open(file.path, 'r');
  let header;
  try {
    header = Buffer.alloc(12);
    await handle.read(header, 0, 12, 0);
  } finally {
    await handle.close();
  }
  const match = SIGNATURES.find((s) => s.test(header));
  const ok = match && (match.kind === 'image' || (allowPdf && match.kind === 'pdf'));
  if (!ok) await fs.promises.unlink(file.path).catch(() => {});
  return Boolean(ok);
}

module.exports = { upload, uploadPrivateDocument, uploadDir, privateUploadDir, verifyStoredFile };
