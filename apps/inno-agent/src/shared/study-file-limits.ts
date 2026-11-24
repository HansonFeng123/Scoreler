const MIB = 1024 * 1024;
export const CHAT_DOCUMENT_LIMIT = 32;
export const PDF_LIMIT_MIB = 64;
export const STUDY_FILE_LIMIT_MIB = 20;
export const studyFileLimitMiB = (name:string) => /\.pdf$/i.test(name) ? PDF_LIMIT_MIB : STUDY_FILE_LIMIT_MIB;
export const studyFileLimit = (name:string) => studyFileLimitMiB(name) * MIB;
// Base64 expands every three bytes to four; reserve space for JSON and file metadata.
export const STUDY_UPLOAD_BODY_LIMIT = 4 * Math.ceil(PDF_LIMIT_MIB * MIB / 3) + 16 * 1024;
