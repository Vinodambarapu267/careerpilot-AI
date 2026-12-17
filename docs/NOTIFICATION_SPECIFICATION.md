# Notification Specification

1. **Channels:** In-app (`Notification` table via `GET /notifications` & `PATCH /notifications/:id/read`) and Email (`EMAIL_PROVIDER=console` in dev, `resend` in production).
2. **Preferences (`GET /notifications/preferences`, `PATCH /notifications/preferences`):**
   - `notifyEmailEnabled` (boolean): controls optional email notifications (job digests, tailoring completion, application reminders).
   - `notifyInAppEnabled` (boolean): controls optional in-app notifications.
   - `essentialSecurityEmailsAlwaysEnabled` (`true`): account verification, password reset, and critical security alerts cannot be opted out of.
3. **Auditability:** Preference updates write `NOTIFICATION_PREFERENCES_UPDATED` to `AuditLog`.
