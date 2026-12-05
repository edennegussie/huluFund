const db = require('../config/db');

async function describeReportTarget(report) {
  if (
    (report.target_type === 'fundraiser' || report.target_type === 'campaign') &&
    report.campaign_id
  ) {
    const result = await db.query(`SELECT title FROM campaigns WHERE id = $1`, [
      report.campaign_id,
    ]);
    const title = result.rows[0]?.title?.trim();
    return title ? `the fundraiser “${title}”` : 'a fundraiser you reported';
  }

  if (report.target_type === 'comment') {
    return 'a comment you reported';
  }

  return 'content you reported';
}

function buildReporterMessage({ subject, nextStatus, previousStatus, hideTarget }) {
  const intro = `We've reviewed your report about ${subject}.`;
  const statusChanged = nextStatus !== previousStatus;

  if (hideTarget === false && !statusChanged) {
    return [
      'Hello,',
      '',
      `${intro} After a further look, the reported content has been restored.`,
      '',
      'Thank you for helping keep huluFund safe.',
      '',
      '— huluFund',
    ].join('\n');
  }

  if (nextStatus === 'under_review') {
    return [
      'Hello,',
      '',
      `We've received your report about ${subject} and our team is looking into it now.`,
      "We'll message you again when there's an update.",
      '',
      'Thank you for helping keep huluFund safe.',
      '',
      '— huluFund',
    ].join('\n');
  }

  if (nextStatus === 'resolved' && hideTarget === true) {
    return [
      'Hello,',
      '',
      `${intro} After investigation, we took action and removed or hid the reported content.`,
      '',
      'Thank you for helping keep huluFund safe.',
      '',
      '— huluFund',
    ].join('\n');
  }

  if (nextStatus === 'resolved') {
    return [
      'Hello,',
      '',
      `${intro} We've completed our review and marked your report as resolved.`,
      '',
      'Thank you for bringing this to our attention.',
      '',
      '— huluFund',
    ].join('\n');
  }

  if (nextStatus === 'dismissed') {
    return [
      'Hello,',
      '',
      `${intro} After careful review, we determined that no further action is needed at this time.`,
      '',
      'Thank you for helping keep our community safe.',
      '',
      '— huluFund',
    ].join('\n');
  }

  if (nextStatus === 'pending') {
    return [
      'Hello,',
      '',
      `Your report about ${subject} has been moved back to pending. Our team will continue to monitor it.`,
      '',
      '— huluFund',
    ].join('\n');
  }

  return [
    'Hello,',
    '',
    `${intro} The status of your report was updated to ${String(nextStatus).replace(/_/g, ' ')}.`,
    '',
    '— huluFund',
  ].join('\n');
}

/**
 * Sends an inbox message (Messages) to the reporter from huluFund
 * whenever a report status (or take-down action) changes.
 */
async function notifyReporterOfReportChange({
  report,
  nextStatus,
  previousStatus,
  hideTarget,
}) {
  if (!report?.reporter_id) return null;

  const statusChanged = nextStatus !== previousStatus;
  const actionTaken = hideTarget === true || hideTarget === false;
  if (!statusChanged && !actionTaken) return null;

  const reporterResult = await db.query(
    `SELECT id, first_name, last_name, email, phone
     FROM users
     WHERE id = $1 AND is_active = TRUE`,
    [report.reporter_id]
  );
  const reporter = reporterResult.rows[0];
  if (!reporter) return null;

  const subject = await describeReportTarget(report);
  const body = buildReporterMessage({
    subject,
    nextStatus,
    previousStatus,
    hideTarget,
  });

  return sendUserNotice({ user: reporter, body, relatedReportId: report.id });
}

/** Read-only huluFund notice in the member's Messages inbox (not editable by staff afterwards). */
async function sendUserNotice({ user, body, relatedReportId = null }) {
  const phone =
    (user.phone && String(user.phone).trim()) ||
    (user.email && String(user.email).trim()) ||
    'n/a';

  const inserted = await db.query(
    `INSERT INTO contact_messages
       (user_id, name, phone, message, status, origin, related_report_id, unread_for_user)
     VALUES ($1, $2, $3, $4, 'replied', 'admin_notice', $5, TRUE)
     RETURNING id`,
    [user.id, 'huluFund', phone, body, relatedReportId]
  );

  return inserted.rows[0]?.id || null;
}

/**
 * When a fundraiser is taken down, every other open report about it is resolved
 * and its reporter notified.
 */
async function resolveOpenCampaignReports({ campaignId, staffId, excludeReportId = null }) {
  const resolved = await db.query(
    `UPDATE content_reports SET
       status = 'resolved',
       resolution_notes = COALESCE(resolution_notes, 'Resolved automatically: the fundraiser was removed.'),
       reviewed_by = $2,
       reviewed_at = NOW()
     WHERE target_type IN ('fundraiser', 'campaign')
       AND campaign_id = $1
       AND status IN ('pending', 'under_review')
       AND ($3::uuid IS NULL OR id <> $3)
     RETURNING *`,
    [campaignId, staffId, excludeReportId]
  );
  for (const report of resolved.rows) {
    try {
      await notifyReporterOfReportChange({
        report,
        nextStatus: 'resolved',
        previousStatus: 'pending',
        hideTarget: true,
      });
    } catch (err) {
      console.error('Failed to notify reporter of auto-resolved report:', err.message);
    }
  }
  return resolved.rows.length;
}

module.exports = {
  notifyReporterOfReportChange,
  buildReporterMessage,
  sendUserNotice,
  resolveOpenCampaignReports,
};
