'use strict';

// 新通知必须登记业务失效策略；安全告知与一般公告仍有统一的 30 天上限。
const policies = Object.freeze({
  submission_progress: 'audit', submission_approved: 'audit', submission_rejected: 'audit',
  booking_approved: 'booking', booking_rejected: 'booking', booking_cancelled: 'booking',
  calendar_reminder: 'calendar', score_activity_started: 'scoring', score_deadline_24h: 'scoring',
  score_results_published: 'publication', hr_profile_approved: 'profile', hr_profile_rejected: 'profile',
  hr_profile_migration: 'migration', account_security: 'retention', system: 'retention',
  pending_approval: 'todo'
});

module.exports = { policies };
