export function timeAgo(dateValue, t) {
  if (!dateValue) return '';
  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) return '';

  const seconds = Math.round((Date.now() - date.getTime()) / 1000);
  if (seconds < 45) return t('time.justNow');
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return t('time.minutesAgo', { count: minutes });
  const hours = Math.round(minutes / 60);
  if (hours < 24) return t('time.hoursAgo', { count: hours });
  const days = Math.round(hours / 24);
  if (days < 30) return t('time.daysAgo', { count: days });
  const months = Math.round(days / 30);
  if (months < 12) return t('time.monthsAgo', { count: months });
  const years = Math.round(months / 12);
  return t('time.yearsAgo', { count: years });
}

/** Short relative time for dense lists, e.g. "32 mins", "1 hr" */
export function timeAgoShort(dateValue, t) {
  if (!dateValue) return '';
  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) return '';

  const seconds = Math.round((Date.now() - date.getTime()) / 1000);
  if (seconds < 45) return t('time.justNow');
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return t('time.minutesShort', { count: minutes });
  const hours = Math.round(minutes / 60);
  if (hours < 24) return t('time.hoursShort', { count: hours });
  const days = Math.round(hours / 24);
  if (days < 30) return t('time.daysShort', { count: days });
  const months = Math.round(days / 30);
  if (months < 12) return t('time.monthsShort', { count: months });
  const years = Math.round(months / 12);
  return t('time.yearsShort', { count: years });
}
