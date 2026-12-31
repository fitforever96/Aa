/* One error for every reader: a number a server can answer with, and a sentence a person can read.
   It has a file of its own so that the readers also run in a browser, where engine.mjs can't. */
export class IntelError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'IntelError';
    this.status = status;
  }
}
