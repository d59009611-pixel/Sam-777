export function paged<T>(items: T[], total: number, page: number, limit: number) { return { items, total, page, limit }; }
/** Экранирование спецсимволов LIKE (%, _, \): Prisma `contains` их не экранирует. */
export function escapeLike(s: string): string { return s.replace(/[%_\\]/g, (c) => '\\' + c); }
export function skipTake(page: number, limit: number) { return { skip: (page - 1) * limit, take: limit }; }
