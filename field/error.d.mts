export class IntelError extends Error {
  constructor(status: number, message: string);
  status: number;
}
