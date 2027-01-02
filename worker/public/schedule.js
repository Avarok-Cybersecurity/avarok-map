// Draws the page one step per task, in page order, so that a phone can answer
// a touch between two steps however many buildings the city has. Pure: the
// wait between steps comes in, so it is tested without a browser.
export function stepper(pause) {
  const steps = [];
  const next = () => steps.shift()();
  return {
    add: (...more) => { steps.push(...more); },
    // Draws what is left now: for a jump, or a print, that needs all of it.
    flush() { while (steps.length) next(); },
    async run() {
      while (steps.length) {
        next();
        await pause();
      }
    },
  };
}

// A list in pieces of at most `size`, in order.
export const pieces = (list, size) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));
