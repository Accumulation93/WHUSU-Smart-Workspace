import accountCopy from '@/locales/zh-CN/shared/generated/subpackages/scoring/pages/admin/modules/authPersonnelBehavior.js';

export function accountState(row) {
  switch (row.auth?.status) {
    case 'verified': return accountCopy.copy_8e4abe3d58;
    case 'frozen': return accountCopy.copy_f6eb285e87;
    case 'recovery_required': return accountCopy.copy_16399ef078;
    case 'pending_verification':
      if (row.accountId === '') return accountCopy.accountNotCreated;
      return typeof row.accountId === 'string' && row.accountId.trim()
        ? accountCopy.accountPendingVerification : accountCopy.accountStateUnknown;
    default: return accountCopy.accountStateUnknown;
  }
}
