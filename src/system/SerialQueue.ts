// Runs work one piece at a time, in the order it was added. Work that fails is reported and does
// not stop what comes after it, so the promises it returns never reject.
export class SerialQueue {
  private last: Promise<void> = Promise.resolve()
  private readonly onError: (error: unknown) => void

  constructor(onError: (error: unknown) => void) {
    this.onError = onError
  }

  get idle(): Promise<void> {
    return this.last
  }

  add(work: () => Promise<void>): Promise<void> {
    this.last = this.last.then(work).catch(this.onError)
    return this.last
  }
}
