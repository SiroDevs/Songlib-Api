const EMAIL_LOCAL_ATOM_PATTERN = /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+$/i;
const EMAIL_DOMAIN_LABEL_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;
const EMAIL_TOP_LEVEL_DOMAIN_PATTERN = /^(?:[a-z]{2,63}|xn--[a-z0-9-]{2,59})$/i;

export class ValidationUtils {
  static isValidEmail(email: string): boolean {
    if (!email || email.length > 254) return false;

    const atIndex = email.indexOf('@');
    if (atIndex <= 0 || atIndex !== email.lastIndexOf('@')) return false;

    const localPart = email.slice(0, atIndex);
    const domainLabels = email.slice(atIndex + 1).split('.');
    const topLevelDomain = domainLabels[domainLabels.length - 1] ?? '';
    const localAtoms = localPart.split('.');

    return localPart.length <= 64 &&
      localAtoms.every((atom) => EMAIL_LOCAL_ATOM_PATTERN.test(atom)) &&
      domainLabels.length >= 2 &&
      domainLabels.every((label) => label.length <= 63 && EMAIL_DOMAIN_LABEL_PATTERN.test(label)) &&
      EMAIL_TOP_LEVEL_DOMAIN_PATTERN.test(topLevelDomain);
  }

  static parseIds(ids: string): number[] {
    return ids
      .split(',')
      .map((id) => parseInt(id.trim()))
      .filter((id) => !isNaN(id) && id > 0);
  }

  static parseBookIds(ids: string): string[] {
    return ids
      .split(',')
      .map((id) => id.trim())
      .filter((id) => id.length > 0);
  }

  /**
   * Sanity bound on how many books a single request may name. Deliberately
   * generous: per-app limits (e.g. SongLib's 10-songbook cap) belong in the
   * apps, since ChurchLib shares this API. Override with MAX_BOOKS_PER_REQUEST.
   */
  static maxBooksPerRequest(): number {
    const n = parseInt(process.env.MAX_BOOKS_PER_REQUEST ?? '', 10);
    return Number.isFinite(n) && n > 0 ? n : 50;
  }

  static tooManyBooksMessage(): string {
    return `Too many books requested (max ${ValidationUtils.maxBooksPerRequest()})`;
  }

  static isValidId(id: any): boolean {
    const parsed = parseInt(id);
    return !isNaN(parsed) && parsed > 0;
  }

  static isBulkOperation(data: any): data is any[] {
    return Array.isArray(data);
  }

  static parsePagination(query: any): { page: number; limit: number } {
    const page = Math.max(1, parseInt(query.page) || 1);
    const limit = Math.min(1000, Math.max(1, parseInt(query.limit) || 500));
    return { page, limit };
  }

  static validateBookData(data: any): string | null {
    if (!data.title) return 'title is required';
    if (!data.subTitle) return 'subTitle is required';
    return null;
  }

  static validateSongData(data: any): string | null {
    if (!data.book) return 'book is required';
    if (!data.songNo) return 'songNo is required';
    if (!data.title) return 'title is required';
    return null;
  }

  static validateReportData(data: any): string | null {
    if (!data.songId) return 'songId is required';
    if (!data.bookId) return 'bookId is required';
    if (!data.songNo) return 'songNo is required';
    if (!data.songTitle) return 'songTitle is required';
    if (!data.reportType) return 'reportType is required';
    if (!data.description) return 'description is required';

    const validTypes = ['typo', 'missing_verse', 'wrong_song', 'wrong_number', 'other'];
    if (!validTypes.includes(data.reportType)) {
      return `reportType must be one of: ${validTypes.join(', ')}`;
    }

    return null;
  }
}
