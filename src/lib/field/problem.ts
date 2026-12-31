/** A plain sentence about a field search that the rep may read word for word. Any other error becomes one general sentence. */
export class FieldProblem extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FieldProblem";
  }
}
