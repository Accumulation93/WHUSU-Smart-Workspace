// 由 scripts/locale-align.js 从共享语言库生成，请勿直接修改。
// 唯一来源：shared/locales/zh-CN/**；改文案请改共享语言库后重新运行本脚本。
import src_fileIO from './shared/fileIO.js';
import src_submissionDetail from './shared/generated/subpackages/audit/pages/submissionDetail/submissionDetail.js';
import src_verification from './shared/generated/subpackages/audit/pages/verification/verification.js';
import src_signingEvidence from './shared/signingEvidence.js';
import src_web from './shared/web.js';

export default Object.freeze({
  navigationTitle: src_web.verify.navigationTitle,
  reportTitle: src_signingEvidence.reportTitle,
  title: src_web.verify.title,
  pageName: src_web.verify.pageName,
  formTitle: src_verification.copy_2592864779,
  modeLabel: src_web.verify.modeLabel,
  modeNumber: src_verification.copy_1ddd4c9b39,
  modeFile: src_verification.copy_3eb9b187ef,
  numberLabel: src_verification.copy_1ddd4c9b39,
  numberPlaceholder: src_verification.copy_93eb240494,
  numberRequired: src_verification.copy_93eb240494,
  fileLabel: src_web.verify.fileLabel,
  filePlaceholder: src_fileIO.choose,
  fileTooLarge: src_web.verify.fileTooLarge,
  fileReadFailed: src_submissionDetail.copy_e4882ec81b,
  fileRequired: src_verification.copy_cbf65b3559,
  verifyAction: src_web.verify.verifyAction,
  verifying: src_web.verify.verifying,
  resultTitle: src_web.verify.resultTitle,
  verifyFailed: src_web.verify.verifyFailed,
  forbidden: src_verification.copy_d1cbed9945,
});
